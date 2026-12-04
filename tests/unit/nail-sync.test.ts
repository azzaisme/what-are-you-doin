/**
 * Nails ack-listed on the wire (NET_PROTOCOL 4, src/net/nail-sync.ts). Settled nails cost nothing;
 * a late joiner gets them all within a few snapshots, nearest first; a break or a strain change
 * reaches every guest the next update, a whole structure collapsing at once included; acks that
 * arrive late or never still leave every guest right; ids are reused, never wrapped; and a nail
 * that arrives before its piece is simply not drawn until the piece is.
 *
 * Nails here are put into the host's graph by setup (as net-headroom.test.ts does): what is tested
 * is the wire, not the hammer (tests/unit/bridge-online.test.ts nails by input over the wire).
 */

import RAPIER from '@dimforge/rapier3d-compat';
import { AppBase, AppOptions, Layer, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { valleyLevel } from '../../src/levels/valley.ts';
import {
    NAIL_HEADER_BYTES,
    NAIL_RECORD_BYTES,
    NAIL_STALE_TICKS,
    NAIL_TOMBSTONES_MAX,
    NailSyncDecoder,
    NailSyncEncoder
} from '../../src/net/nail-sync.ts';
import { VirtualClock, degradedTransport } from '../../src/net/netsim.ts';
import type { NetConditions } from '../../src/net/netsim.ts';
import {
    GuestSession,
    HostSession,
    NET_PROTOCOL,
    PRESENCE_LIMIT,
    listGames,
    utf8Bytes
} from '../../src/net/session.ts';
import type { NetChannel, NetTransport } from '../../src/net/transport.ts';
import { MemoryHub } from '../../src/net/transport.ts';
import { NailMarkers } from '../../src/render/nail-markers.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { GROUND, JointGraph, NAIL } from '../../src/sim/joints/graph.ts';
import type { Connection } from '../../src/sim/joints/graph.ts';
import { JointSystem } from '../../src/sim/joints/joints.ts';
import type { NailMark } from '../../src/sim/joints/wire.ts';
import { nailMarks } from '../../src/sim/joints/wire.ts';
import { LabSim, MAX_PLAYERS } from '../../src/sim/lab-sim.ts';
import { PhysicsWorld, initPhysics } from '../../src/sim/physics/world.ts';
import { STRIDE, SnapshotRing } from '../../src/sim/snapshots.ts';
import { pose } from '../../src/voxels/math.ts';

beforeAll(() => initPhysics());

const ident = { x: 0, y: 0, z: 0, w: 1 };
const v = (x: number) => ({ x, y: 0.03, z: -0.05 });

/** A connection of four nails between two entity ids (or to the ground). */
function four(g: JointGraph, a: number, b: number): Connection | null {
    return g.add({
        a,
        b,
        type: 'nail',
        anchorA: v(0),
        anchorB: v(0),
        rel: ident,
        nails: [v(-0.31), v(-0.11), v(0.11), v(0.31)],
        stiffness: 1,
        tick: 0
    });
}

/** `n` nails, four to a joint, between pairs of the sim's entities (none animated). */
function nailUp(sim: LabSim, n: number): number[] {
    const ids = sim.entities.filter((e) => e.asset.animChannels === 0).map((e) => e.id);
    const conns: number[] = [];
    for (let k = 0; k + 1 < ids.length && sim.joints.graph.nailCount + 4 <= n; k += 2) {
        const c = four(sim.joints.graph, ids[k], ids[k + 1]);
        if (c) conns.push(c.id);
    }
    return conns;
}

/** The host's nails as the wire carries them (mm, entity indices), in a canonical order. */
function hostMarks(sim: LabSim): string[] {
    const index = new Map(sim.entities.map((e, i) => [e.id, i]));
    return canon(
        nailMarks(
            sim.joints.graph,
            (id) => index.get(id) ?? -1,
            (c) => sim.joints.strainLevel(c)
        )
    );
}
const mm = (x: number) => Math.round(x * 1000);
const canon = (marks: readonly NailMark[]) =>
    marks.map((m) => `${m.a}/${m.b}/${mm(m.x)},${mm(m.y)},${mm(m.z)}/${m.strain}`).sort();

/** Every entity visible and moving a few mm each tick (the snapshot at its fullest). */
function allMoving(sim: LabSim, k: number): void {
    for (const e of sim.entities) {
        e.visible = true;
        e.pose.p.x += k % 2 ? 0.01 : -0.01;
    }
}

/** The Valley hosted, with guests that acknowledge (real guest sessions), on a game clock, over a degraded network if given. */
class Online {
    readonly hub = new MemoryHub();
    readonly clock = new VirtualClock();
    readonly s = new LabSim({ level: valleyLevel });
    hs!: HostSession;
    readonly guests: GuestSession[] = [];
    moving = false;
    k = 0;

    constructor(readonly cond: NetConditions | null = null) {}

    private net(id: string, seed: number): NetTransport {
        const t = this.hub.transport(id);
        return this.cond ? degradedTransport(t, { ...this.cond, seed }, this.clock) : t;
    }

    async start(): Promise<this> {
        this.s.step(neutralCommand(0));
        this.s.fpActive = true;
        this.hs = await HostSession.start(this.net('host', 1), this.s, 'valley', 'nail', () => this.clock.now());
        return this;
    }

    async join(): Promise<GuestSession> {
        const n = this.guests.length;
        const ad = listGames(this.hub.channel('lobby', `watcher-${n}`))[0] ?? {
            code: 'nail',
            level: 'valley',
            host: 'host',
            players: 1,
            max: MAX_PLAYERS,
            v: NET_PROTOCOL
        };
        const g = await GuestSession.join(this.net(`guest-${n}`, 5 + n), new LabSim({ level: valleyLevel }), ad, {
            now: () => this.clock.now()
        });
        this.guests.push(g);
        return g;
    }

    /** One tick; true when it published a snapshot. */
    tick(): boolean {
        this.s.step(neutralCommand(++this.k));
        if (this.moving) allMoving(this.s, this.k);
        this.hs.afterStep(() => ({
            held: -1,
            target: -1,
            shared: false,
            driving: false,
            seat: -1,
            nail: 0,
            nailAt: null
        }));
        this.clock.advance(1000 / 60);
        return this.s.tick % 3 === 0;
    }

    /** Runs to the next snapshot. */
    snapshot(): void {
        while (!this.tick());
    }

    get state(): Record<string, unknown> {
        return this.hub
            .channel('room-ue-nail', 'probe')
            .peers()
            .find((p) => p.id === 'host')!.state;
    }
}

describe('nails on the wire (NET_PROTOCOL 4, and on: 5 adds the winch rope list, #86)', () => {
    it('is protocol 4 or later', () => {
        expect(NET_PROTOCOL).toBeGreaterThanOrEqual(4);
        expect(NAIL.maxTotal).toBe(160);
    });

    it('settled nails cost nothing: once every guest has acknowledged them, the update has no nail field', async () => {
        const o = await new Online().start();
        const a = await o.join();
        const b = await o.join();
        nailUp(o.s, NAIL.maxTotal);
        expect(o.s.joints.graph.nailCount).toBe(NAIL.maxTotal);
        const sent: number[] = [];
        for (let k = 0; k < 20; k++) {
            o.snapshot();
            sent.push(o.hs.lastNailBytes);
        }
        console.info(`nail bytes per update, 160 nails, two guests: ${sent.join(' ')}`);
        for (const g of [a, b]) expect(canon(g.nails)).toEqual(hostMarks(o.s));
        // settled: no nail field in the host's state, and none sent
        expect(o.state.nl).toBeUndefined();
        expect(sent.slice(-5)).toEqual([0, 0, 0, 0, 0]);
        // the update a settled structure costs, against the whole graph v3 kept in it (14.5 a nail)
        console.info(`settled host state: ${utf8Bytes(JSON.stringify(o.state))} bytes`);
    }, 60_000);

    it('a late joiner gets 150 nails within 5 snapshots, nearest structures first, with every entity moving', async () => {
        const o = await new Online().start();
        await o.join();
        nailUp(o.s, 152);
        for (let k = 0; k < 20; k++) o.snapshot();
        o.moving = true;
        const late = await o.join();
        const counts: number[] = [];
        let k = 0;
        for (; k < 20 && canon(late.nails).join() !== hostMarks(o.s).join(); k++) {
            o.snapshot();
            counts.push(late.nails.length);
        }
        console.info(`late joiner, 152 nails, every entity moving: nails held after each snapshot ${counts.join(' ')}`);
        expect(canon(late.nails)).toEqual(hostMarks(o.s));
        expect(k).toBeLessThanOrEqual(5);
    }, 60_000);

    it('a break and a strain change reach every guest that has the nail the next update, while a late joiner still catches up', async () => {
        const o = await new Online().start();
        const a = await o.join();
        const b = await o.join();
        const conns = nailUp(o.s, 120);
        for (let k = 0; k < 20; k++) o.snapshot();
        o.moving = true;
        // a third guest joins: its 120 nails compete for the same updates
        const c = await o.join();
        o.snapshot();
        // a joint breaks and another starts to groan, between two snapshots
        const groan = conns[5];
        (o.s.joints as unknown as { strainLevel: (id: number) => number }).strainLevel = (id) => (id === groan ? 2 : 0);
        o.s.joints.graph.remove(conns[0]);
        o.snapshot();
        for (const g of [a, b]) {
            expect(canon(g.nails), 'the next update').toEqual(hostMarks(o.s));
        }
        // the joiner, still catching up, has nothing of the broken joint and the groan of what it has
        expect(c.nails.length).toBeLessThan(120);
        const want = new Set(hostMarks(o.s));
        for (const m of canon(c.nails)) expect(want.has(m), m).toBe(true);
    }, 60_000);

    it('a whole structure collapsing at once (34 nails gone, strain on the 120 around it, one tick) fits in one update with every entity moving', async () => {
        const o = await new Online().start();
        const a = await o.join();
        const b = await o.join();
        const conns = nailUp(o.s, 156);
        for (let k = 0; k < 20; k++) o.snapshot();
        o.moving = true;
        for (let k = 0; k < 3; k++) o.snapshot();
        // the culvert deck's 34 nails: nine joints (the last with two)
        const deck = conns.slice(0, 9);
        o.s.joints.graph.get(deck[8])!.nails.length = 2;
        o.s.joints.graph.version++;
        o.snapshot();
        const around = new Set(conns.slice(9));
        (o.s.joints as unknown as { strainLevel: (id: number) => number }).strainLevel = (id) =>
            around.has(id) ? 2 : 0;
        for (const id of deck) o.s.joints.graph.remove(id);
        o.snapshot();
        const st = JSON.stringify(o.state);
        console.info(
            `collapse: ${o.hs.nailSync.last.gone} gone and ${o.hs.nailSync.last.strains} strain changes in one update, ` +
                `${o.hs.lastNailBytes} nail bytes, ${o.hs.lastSnapshotBytes} entity bytes, ${utf8Bytes(st)} UTF-8 bytes in all`
        );
        for (const g of [a, b]) expect(canon(g.nails), 'the next update').toEqual(hostMarks(o.s));
        expect(o.hs.nailSync.last.gone).toBe(34);
        expect(utf8Bytes(st)).toBeLessThanOrEqual(PRESENCE_LIMIT);
    }, 60_000);
});

describe('strain and breaks under a late joiner', () => {
    it('a groan on a joint the late joiner does not have yet reaches the settled guests the next update', async () => {
        const o = await new Online().start();
        const a = await o.join();
        const b = await o.join();
        const conns = nailUp(o.s, 152);
        for (let k = 0; k < 20; k++) o.snapshot();
        o.moving = true;
        const late = await o.join();
        o.snapshot();
        // the joint the joiner gets last (records go nearest a player first): the furthest one it lacks
        const index = new Map(o.s.entities.map((e, i) => [e.id, i]));
        const away = (id: number) => {
            const p = o.s.entities[index.get(o.s.joints.graph.get(id)!.a)!].pose.p;
            return Math.min(...o.s.players.map((pl) => Math.hypot(p.x - pl.x, p.z - pl.z)));
        };
        const lacking = conns.filter((id) => {
            const a0 = index.get(o.s.joints.graph.get(id)!.a)!;
            return !late.nails.some((m) => m.a === a0);
        });
        const lacks = lacking.sort((p, q) => away(q) - away(p))[0];
        expect(lacks, 'a joint the joiner lacks').toBeDefined();
        (o.s.joints as unknown as { strainLevel: (id: number) => number }).strainLevel = (id) => (id === lacks ? 2 : 0);
        o.snapshot();
        for (const g of [a, b]) expect(canon(g.nails), 'the next update').toEqual(hostMarks(o.s));
    }, 60_000);
});

describe('a guest that comes back starts from nothing, and is sent every nail again', () => {
    it('leaves and joins again under the same id: all 160 nails within 5 snapshots', async () => {
        const o = await new Online().start();
        const a = await o.join();
        nailUp(o.s, NAIL.maxTotal);
        for (let k = 0; k < 10; k++) o.snapshot();
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
        a.leave();
        o.snapshot();
        // the same page id back (a reload), a fresh guest that holds nothing
        const ad = listGames(o.hub.channel('lobby', 'watcher-back'))[0];
        const back = await GuestSession.join(o.hub.transport('guest-0'), new LabSim({ level: valleyLevel }), ad);
        let k = 0;
        for (; k < 10 && canon(back.nails).join() !== hostMarks(o.s).join(); k++) o.snapshot();
        expect(canon(back.nails)).toEqual(hostMarks(o.s));
        expect(k).toBeLessThanOrEqual(5);
    }, 60_000);

    it('its host went missing and came back: it asks (nrq), the host answers with a new generation (ng), it resets and gets them all again', async () => {
        const o = await new Online().start();
        const a = await o.join();
        nailUp(o.s, 80);
        for (let k = 0; k < 10; k++) o.snapshot();
        expect(a.nails.length).toBe(80);
        expect(o.state.nl).toBeUndefined();
        // the guest saw the host go (its presence lost) while the host kept seeing the guest
        const g = a as unknown as { lostAt: number | null; receive(): void };
        g.lostAt = 0;
        g.receive();
        let least = 80;
        let k = 0;
        for (; k < 10 && (least === 80 || a.nails.length < 80); k++) {
            o.snapshot();
            least = Math.min(least, a.nails.length);
        }
        expect((o.state.ng as Record<string, number>)['guest-0'], 'a new generation for it').toBe(1);
        expect(least, 'it started again from nothing').toBe(0);
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
        expect(k).toBeLessThanOrEqual(6);
    }, 60_000);
});

describe('guests that stall, vanish or restart (the #164 audit)', () => {
    it('the host restarts the level while online: guests keep receiving, and their nails follow', async () => {
        const o = await new Online().start();
        const a = await o.join();
        nailUp(o.s, 40);
        for (let k = 0; k < 60; k++) o.snapshot();
        const before = a.received;
        o.s.reset();
        o.k = 0;
        nailUp(o.s, 20);
        for (let k = 0; k < 20; k++) o.snapshot();
        // (the tick went back to 0: the guest starts its snapshots again instead of waiting for it)
        expect(a.received).toBeGreaterThan(before + 15);
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
    }, 60_000);

    it('the host stops seeing a guest for a while (the guest keeps seeing the host) and a joint breaks then: no ghost nails', async () => {
        const o = await new Online().start();
        const a = await o.join();
        const conns = nailUp(o.s, 40);
        for (let k = 0; k < 10; k++) o.snapshot();
        expect(a.nails.length).toBe(40);
        const ch = (o.hs as unknown as { ch: NetChannel }).ch;
        const peers = ch.peers.bind(ch);
        ch.peers = () => peers().filter((p) => p.id !== 'guest-0');
        for (let k = 0; k < 3; k++) o.snapshot();
        o.s.joints.graph.remove(conns[0]);
        for (let k = 0; k < 5; k++) o.snapshot();
        ch.peers = peers;
        for (let k = 0; k < 20; k++) o.snapshot();
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
    }, 60_000);

    it('...and gone longer than NAIL_STALE_TICKS: it is made to start again, and ends right', async () => {
        const o = await new Online().start();
        const a = await o.join();
        const conns = nailUp(o.s, 40);
        for (let k = 0; k < 10; k++) o.snapshot();
        const ch = (o.hs as unknown as { ch: NetChannel }).ch;
        const peers = ch.peers.bind(ch);
        ch.peers = () => peers().filter((p) => p.id !== 'guest-0');
        o.s.joints.graph.remove(conns[0]);
        for (let k = 0; k < NAIL_STALE_TICKS / 3 + 10; k++) o.snapshot();
        ch.peers = peers;
        for (let k = 0; k < 20; k++) o.snapshot();
        expect((o.state.ng as Record<string, number>)['guest-0']).toBe(1);
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
    }, 60_000);

    it("a guest present but never acknowledging, nails made and broken 4 at a time: tombstones, ids and the entities' share stay bounded", async () => {
        const o = await new Online().start();
        const a = await o.join();
        const stuck = await o.hub.transport('stuck').join('ue-nail');
        stuck.setState({ role: 'guest', v: NET_PROTOCOL });
        const ids = o.s.entities.filter((e) => e.asset.animChannels === 0).map((e) => e.id);
        for (let k = 0; k < 5; k++) o.snapshot();
        o.moving = true;
        for (let k = 0; k < 5; k++) o.snapshot();
        let worstTomb = 0;
        let leastEntity = Infinity;
        for (let n = 0; n < 400; n++) {
            const c = four(o.s.joints.graph, ids[0], ids[1])!;
            o.snapshot();
            o.s.joints.graph.remove(c.id);
            o.snapshot();
            worstTomb = Math.max(worstTomb, o.hs.nailSync.tombstones);
            if (n > 100) leastEntity = Math.min(leastEntity, o.hs.lastSnapshotBytes);
        }
        console.info(
            `a guest that never acks, 1600 nails broken: at most ${worstTomb} tombstones, ${o.hs.nailSync.idsInUse} ids in use ` +
                `at the end (highest ${o.hs.nailSync.highestId}); entity bytes after the first 100 at least ${leastEntity}`
        );
        // (ids in use are live nails, at most 160, and tombstones: past 256 the oldest goes and
        // whoever lacks it, this peer, is dropped, so the cap bounds them whenever the peer is)
        expect(o.hs.nailSync.idsInUse).toBeLessThanOrEqual(NAIL.maxTotal + NAIL_TOMBSTONES_MAX);
        expect(worstTomb).toBeLessThanOrEqual(NAIL_TOMBSTONES_MAX);
        expect(o.hs.nailSync.highestId).toBeLessThan(NAIL.maxTotal + NAIL_TOMBSTONES_MAX);
        // the healthy guest keeps its world: the entities keep their share
        expect(leastEntity).toBeGreaterThan(1500);
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
    }, 300_000);
});

describe('guest generations, resets and high latency (the #164 re-audit)', () => {
    /** Makes the guest act as if its host went missing and came back (it asks for every nail again). */
    const hostCameBack = (g: GuestSession) => {
        const x = g as unknown as { lostAt: number | null; receive(): void };
        x.lostAt = 0;
        x.receive();
    };
    const hide = (o: Online, id: string) => {
        const ch = (o.hs as unknown as { ch: NetChannel }).ch;
        const peers = ch.peers.bind(ch);
        ch.peers = () => peers().filter((p) => p.id !== id);
        return () => {
            ch.peers = peers;
        };
    };

    it('A: a guest at generation 1 that the host stops seeing for a moment keeps its nails (a missing generation is no news)', async () => {
        const o = await new Online().start();
        const a = await o.join();
        nailUp(o.s, 80);
        for (let k = 0; k < 10; k++) o.snapshot();
        hostCameBack(a);
        for (let k = 0; k < 20; k++) o.snapshot();
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
        expect((o.state.ng as Record<string, number>)['guest-0']).toBe(1);
        const show = hide(o, 'guest-0');
        for (let k = 0; k < 3; k++) o.snapshot();
        // (the host's update now lists no generation for this guest)
        expect(o.state.ng).toBeUndefined();
        show();
        let fewest = Infinity;
        for (let k = 0; k < 40; k++) {
            o.snapshot();
            fewest = Math.min(fewest, a.nails.length);
        }
        expect(fewest).toBe(80);
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
    }, 60_000);

    it('C: a guest between its reset and its confirmation reaching the host applies records meant for another, then misses a tombstone: no ghost nails', async () => {
        const o = await new Online().start();
        const a = await o.join();
        const conns = nailUp(o.s, 40);
        for (let k = 0; k < 10; k++) o.snapshot();
        // the guest's confirmation (nrs) is held back
        const ga = a as unknown as { receive(): void; ch: NetChannel };
        const setState = ga.ch.setState.bind(ga.ch);
        let held: Record<string, unknown> | null = null;
        ga.ch.setState = (patch) => {
            if (!('nrs' in patch)) return setState(patch);
            held = patch;
            const rest = { ...patch };
            delete rest.nrs;
            return setState(rest);
        };
        hostCameBack(a);
        o.snapshot();
        o.snapshot();
        expect(held).not.toBeNull();
        // another guest joins and is sent every nail: the first one applies them too
        const b = await o.join();
        for (let k = 0; k < 3; k++) o.snapshot();
        expect(b.nails.length).toBe(40);
        expect(a.nails.length).toBe(40);
        // the first misses the updates with the break in them; the second acknowledges them
        const receive = ga.receive;
        ga.receive = () => undefined;
        o.s.joints.graph.remove(conns[0]);
        for (let k = 0; k < 3; k++) o.snapshot();
        expect(canon(b.nails)).toEqual(hostMarks(o.s));
        ga.receive = receive;
        ga.ch.setState = setState;
        setState(held!);
        for (let k = 0; k < 20; k++) o.snapshot();
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
    }, 60_000);

    it('an acknowledgement from before a restart does not count: a guest that acknowledges nothing after it is still made to start again', async () => {
        const o = await new Online().start();
        const a = await o.join();
        nailUp(o.s, 40);
        // far enough that the old run's last ack would hold off the stale check for the whole new run
        for (let k = 0; k < (2 * NAIL_STALE_TICKS) / 3; k++) o.snapshot();
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
        // from here on the guest acknowledges nothing (its last ak, of the old run, stays in its state)
        const ga = a as unknown as { ch: NetChannel };
        const setState = ga.ch.setState.bind(ga.ch);
        ga.ch.setState = (patch) => {
            const rest = { ...patch };
            delete rest.ak;
            delete rest.akr;
            return setState(rest);
        };
        o.s.reset();
        o.k = 0;
        nailUp(o.s, 20);
        for (let k = 0; k < NAIL_STALE_TICKS / 3 + 20; k++) o.snapshot();
        expect(((o.state.ng as Record<string, number> | null) ?? {})['guest-0'] ?? 0).toBeGreaterThanOrEqual(1);
    }, 120_000);

    it('two restarts 3 ticks apart are both new runs (the tick alone would not show the second)', async () => {
        const o = await new Online().start();
        const a = await o.join();
        nailUp(o.s, 20);
        for (let k = 0; k < 20; k++) o.snapshot();
        o.s.reset();
        o.k = 0;
        o.snapshot();
        o.s.reset();
        o.k = 0;
        nailUp(o.s, 12);
        o.snapshot();
        expect(o.state.run).toBe(2);
        for (let k = 0; k < 20; k++) o.snapshot();
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
    }, 60_000);

    it('1500+300 ms one way and 10 % loss both ways, 160 nails settled, 60 s: no reset, and no update without every nail', async () => {
        const o = await new Online({ latencyMs: 1500, jitterMs: 300, loss: 0.1 }).start();
        const a = await o.join();
        nailUp(o.s, 160);
        for (let k = 0; k < 200; k++) o.snapshot();
        const full = hostMarks(o.s);
        expect(full.length).toBe(160);
        expect(canon(a.nails)).toEqual(full);
        let missing = 0;
        const before = a.received;
        for (let k = 0; k < 20 * 60; k++) {
            o.snapshot();
            if (a.nails.length < full.length) missing++;
        }
        const gen = ((o.state.ng as Record<string, number> | null) ?? {})['guest-0'] ?? 0;
        console.info(
            `1500+300 ms, 10 % loss: generation ${gen}, ${missing} of 1200 snapshots missing nails, ${a.received - before} received`
        );
        // (the guest kept receiving: the test is not passing on a frozen guest)
        expect(a.received - before).toBeGreaterThan(600);
        expect(gen).toBe(0);
        expect(missing).toBe(0);
        expect(canon(a.nails)).toEqual(full);
    }, 300_000);

    it('3500+300 ms one way and 10 % loss, 156 nails, one joint replaced every 2 s for 3 min: acks still match (no reset, no endless re-listing)', async () => {
        const o = await new Online({ latencyMs: 3500, jitterMs: 300, loss: 0.1 }).start();
        const a = await o.join();
        const g = o.s.joints.graph;
        const ids = o.s.entities.filter((e) => e.asset.animChannels === 0).map((e) => e.id);
        const pairs: [number, number][] = [];
        const conns: number[] = [];
        for (let k = 0; k + 1 < ids.length && g.nailCount + 4 <= 156; k += 2) {
            const c = four(g, ids[k], ids[k + 1]);
            if (c) {
                pairs.push([ids[k], ids[k + 1]]);
                conns.push(c.id);
            }
        }
        for (let k = 0; k < 400; k++) o.snapshot();
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
        expect(a.nails.length).toBe(156);
        let fewest = Infinity;
        let worstTomb = 0;
        for (let n = 0; n < 90; n++) {
            const j = n % conns.length;
            g.remove(conns[j]);
            conns[j] = four(g, pairs[j][0], pairs[j][1])!.id;
            for (let k = 0; k < 40; k++) {
                o.snapshot();
                fewest = Math.min(fewest, a.nails.length);
                worstTomb = Math.max(worstTomb, o.hs.nailSync.tombstones);
            }
        }
        const gen = ((o.state.ng as Record<string, number> | null) ?? {})['guest-0'] ?? 0;
        // settled again: the guest ends exact, and nothing is listed any more
        for (let k = 0; k < 400; k++) o.snapshot();
        console.info(
            `3500+300 ms, 10 % loss, 90 joints replaced: generation ${gen}, fewest nails ${fewest}, ` +
                `at most ${worstTomb} tombstones, nail bytes settled ${o.hs.lastNailBytes}`
        );
        expect(gen).toBe(0);
        expect(worstTomb).toBeLessThan(NAIL_TOMBSTONES_MAX);
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
        expect(o.hs.lastNailBytes).toBe(0);
    }, 600_000);
});

describe('the nail encoder alone', () => {
    /** Entity indices are entity ids here. */
    const idx = (id: number) => id;

    it('a guest that left the list for a moment (no reset on its side) gets the tombstones it missed', () => {
        const g = new JointGraph();
        const enc = new NailSyncEncoder();
        const dec = new NailSyncDecoder();
        const c1 = four(g, 1, 2)!;
        four(g, 3, GROUND);
        let t = 0;
        const send = (guests: string[], arrives: boolean) => {
            t += 3;
            enc.sync(
                g,
                (id) => id,
                () => 0
            );
            const b = enc.encode(t, guests, 4000);
            if (arrives) {
                dec.apply(b, 100);
                if (guests.includes('g')) enc.ack('g', t);
            }
        };
        send(['g'], true);
        send(['g'], true);
        expect(dec.size).toBe(8);
        send([], false);
        g.remove(c1.id);
        send([], false);
        send([], false);
        for (let k = 0; k < 5; k++) send(['g'], true);
        expect(canon(dec.marks())).toEqual(canon(nailMarks(g, (id) => id)));
    });

    it('a guest that acks, but late, while joints break fast: tombstones never pass NAIL_TOMBSTONES_MAX, and the guest is made to start again and ends right', () => {
        const g = new JointGraph();
        const enc = new NailSyncEncoder();
        const dec = new NailSyncDecoder();
        const conns: number[] = [];
        for (let k = 0; k < 30; k++) conns.push(four(g, 1 + k, GROUND)!.id);
        let worst = 0;
        let resets = 0;
        const acks: number[] = [];
        for (let t = 3, n = 0; t < 3 * 400; t += 3, n++) {
            // three joints (12 nails) break and three are made each update
            for (let k = 0; k < 3; k++) {
                g.remove(conns.shift()!);
                conns.push(four(g, 40 + ((n * 3 + k) % 50), GROUND)!.id);
            }
            enc.sync(g, idx, () => 0);
            dec.apply(enc.encode(t, ['g'], 4000), 200);
            worst = Math.max(worst, enc.tombstones);
            // dropped: the session tells it to start again, and it does
            if (enc.takeDropped().includes('g')) {
                resets++;
                dec.reset();
                acks.length = 0;
            }
            // its acks arrive 150 ticks late (under NAIL_STALE_TICKS: it never goes quiet)
            acks.push(t);
            while (acks.length && acks[0] <= t - 150) enc.ack('g', acks.shift()!);
        }
        for (let t = 3 * 400; t < 3 * 500; t += 3) {
            enc.sync(g, idx, () => 0);
            dec.apply(enc.encode(t, ['g'], 4000), 200);
            if (enc.takeDropped().includes('g')) dec.reset();
            enc.ack('g', t);
        }
        console.info(`joints breaking fast, acks 150 ticks late: at most ${worst} tombstones, ${resets} resets`);
        expect(worst).toBeLessThanOrEqual(NAIL_TOMBSTONES_MAX);
        expect(resets).toBeGreaterThan(0);
        expect(canon(dec.marks())).toEqual(canon(nailMarks(g, idx)));
    });

    it('a guest told to reset that never confirms holds gone nails for NAIL_STALE_TICKS once, then is dropped, and nothing more is held for it', () => {
        const g = new JointGraph();
        const enc = new NailSyncEncoder();
        const dh = new NailSyncDecoder();
        const conns: Connection[] = [];
        for (let k = 0; k < 20; k++) conns.push(four(g, 2 * k + 1, 2 * k + 2)!);
        const dropped: string[] = [];
        let t = 0;
        // a healthy guest that acknowledges every update; 'z' was told to reset and never says so
        const update = () => {
            t += 3;
            enc.sync(g, idx, () => 0);
            dh.apply(
                enc.encode(t, ['h'], 4000, () => 0, ['z']),
                100
            );
            enc.ack('h', t);
            dropped.push(...enc.takeDropped());
        };
        for (let k = 0; k < 10; k++) update();
        let heldDuring = 0;
        let lingeringAfter = 0;
        // a joint breaks every 10 s for 3 min
        for (let n = 0; n < 18; n++) {
            g.remove(conns[n].id);
            for (let k = 0; k < 200; k++) {
                update();
                // (more than 3 updates after a break the healthy guest has acknowledged it)
                if (k > 3 && enc.tombstones > 0) {
                    if (t < NAIL_STALE_TICKS) heldDuring++;
                    else if (t > NAIL_STALE_TICKS + 30) lingeringAfter++;
                }
            }
        }
        // held while the reset was fresh; then the guest was dropped, once, and the hold was over
        expect(heldDuring).toBeGreaterThan(0);
        expect(dropped).toEqual(['z']);
        expect(lingeringAfter).toBe(0);
        expect(enc.tombstones).toBe(0);
        expect(canon(dh.marks())).toEqual(canon(nailMarks(g, idx)));
    });

    it('a tombstone stays until the lagging guest acks it too', () => {
        const g = new JointGraph();
        const c = four(g, 1, 2)!;
        four(g, 3, GROUND);
        const enc = new NailSyncEncoder();
        const dg = new NailSyncDecoder();
        const dh = new NailSyncDecoder();
        let t = 0;
        const send = (toG: boolean, toH: boolean) => {
            t += 3;
            enc.sync(g, idx, () => 0);
            const b = enc.encode(t, ['g', 'h'], 4000);
            if (toG) {
                dg.apply(b, 10);
                enc.ack('g', t);
            }
            if (toH) {
                dh.apply(b, 10);
                enc.ack('h', t);
            }
        };
        send(true, true);
        g.remove(c.id);
        send(true, false);
        send(true, false);
        for (let k = 0; k < 4; k++) send(true, true);
        const want = nailMarks(g, idx);
        expect(dh.size).toBe(want.length);
        expect(dg.size).toBe(want.length);
    });

    it('a strain must-send changed again before its ack: the guest ends with the newest strain', () => {
        const g = new JointGraph();
        four(g, 1, 2);
        const enc = new NailSyncEncoder();
        const dec = new NailSyncDecoder();
        let s = 0;
        const send = (t: number, arrives: boolean) => {
            enc.sync(g, idx, () => s);
            const b = enc.encode(t, ['g'], 4000);
            if (arrives) dec.apply(b, 10);
        };
        send(3, true);
        enc.ack('g', 3);
        s = 1;
        send(6, true);
        s = 2;
        send(9, false);
        enc.ack('g', 6);
        send(12, true);
        send(15, true);
        expect(dec.marks().map((m) => m.strain)).toEqual([2, 2, 2, 2]);
    });

    it('the guest drops a record whose entity index is out of range', () => {
        const g = new JointGraph();
        four(g, 1, 20);
        four(g, 2, GROUND);
        const enc = new NailSyncEncoder();
        enc.sync(g, idx, () => 0);
        const dec = new NailSyncDecoder();
        expect(dec.apply(enc.encode(3, ['g'], 4000), 10)).toBe(true);
        expect(dec.size).toBe(4);
        expect(dec.marks().every((m) => m.a < 10 && m.b < 10)).toBe(true);
    });

    it('acks that arrive late (up to 8 snapshots) or not at all (a third lost): the guest ends exactly right, strain included', () => {
        for (const late of [0, 1, 3, 8])
            for (const seed of [1, 2, 3]) {
                const g = new JointGraph();
                const enc = new NailSyncEncoder();
                const dec = new NailSyncDecoder();
                let rnd = seed * 9301;
                const rand = () => (rnd = (rnd * 9301 + 49297) % 233280) / 233280;
                const strain = new Map<number, number>();
                const acks: number[] = [];
                const conns: number[] = [];
                for (let t = 3; t < 3 * 400; t += 3) {
                    // the graph changes: joints made, broken, strained
                    const r = rand();
                    if (r < 0.3 && g.nailCount + 4 <= 160) {
                        const c = four(g, 1 + Math.floor(rand() * 60), 61 + Math.floor(rand() * 60));
                        if (c) conns.push(c.id);
                    } else if (r < 0.45 && conns.length)
                        g.remove(conns.splice(Math.floor(rand() * conns.length), 1)[0]);
                    else if (r < 0.7 && conns.length)
                        strain.set(conns[Math.floor(rand() * conns.length)], Math.floor(rand() * 3));
                    enc.sync(g, idx, (c) => strain.get(c) ?? 0);
                    const bytes = enc.encode(t, ['g'], 600);
                    // a third of the updates never arrive
                    if (rand() < 0.33) continue;
                    expect(dec.apply(bytes, 200)).toBe(true);
                    acks.push(t);
                    while (acks.length && acks[0] <= t - 3 * late) enc.ack('g', acks.shift()!);
                }
                // then quiet: every update arrives, acks still late
                for (let t = 3 * 400; t < 3 * 460; t += 3) {
                    enc.sync(g, idx, (c) => strain.get(c) ?? 0);
                    dec.apply(enc.encode(t, ['g'], 600), 200);
                    acks.push(t);
                    while (acks.length && acks[0] <= t - 3 * late) enc.ack('g', acks.shift()!);
                }
                const want = canon(nailMarks(g, idx, (c) => strain.get(c) ?? 0));
                expect(canon(dec.marks()), `late ${late}, seed ${seed}`).toEqual(want);
            }
    });

    it("an ack of a listing older than the nail's strain does not count for the new strain", () => {
        const g = new JointGraph();
        const c = four(g, 1, 2)!;
        const enc = new NailSyncEncoder();
        const dec = new NailSyncDecoder();
        let strain = 0;
        const send = (t: number, arrives: boolean) => {
            enc.sync(
                g,
                (id) => id,
                () => strain
            );
            const bytes = enc.encode(t, ['g'], 4000);
            if (arrives) dec.apply(bytes, 10);
        };
        send(3, true); // listed at strain 0; the guest has it
        strain = 2;
        send(6, false); // re-listed at strain 2: lost
        enc.ack('g', 3); // the guest's (late) ack of the first listing
        send(9, true);
        send(12, true);
        expect(dec.marks().map((m) => m.strain)).toEqual([2, 2, 2, 2]);
        void c;
    });

    it('ids are reused, never wrapped: 70,000 joints made and broken, the highest id stays small and the guest right', () => {
        const g = new JointGraph();
        const enc = new NailSyncEncoder();
        const dec = new NailSyncDecoder();
        const keep: number[] = [];
        for (let k = 0; k < 10; k++) keep.push(four(g, 200 + k, GROUND)!.id);
        let t = 0;
        let made = 0;
        let top = 0;
        const step = () => {
            t += 3;
            enc.sync(
                g,
                (id) => id,
                () => 0
            );
            expect(dec.apply(enc.encode(t, ['g'], 4000), 1000)).toBe(true);
            enc.ack('g', t);
            top = Math.max(top, enc.highestId);
        };
        step();
        for (let n = 0; n < 17_500; n++) {
            const c = four(g, 1 + (n % 100), 101 + (n % 97))!;
            made += 4;
            step();
            g.remove(c.id);
            step();
        }
        console.info(`${made} nails made and broken around 40 kept: highest id ${top}`);
        expect(made).toBeGreaterThan(65_536);
        expect(top).toBeLessThan(60);
        expect(canon(dec.marks())).toEqual(canon(nailMarks(g, (id) => id)));
    });

    it('the header and nothing else when every guest has everything', () => {
        const g = new JointGraph();
        four(g, 1, 2);
        const enc = new NailSyncEncoder();
        enc.sync(
            g,
            (id) => id,
            () => 0
        );
        expect(enc.encode(3, ['g'], 4000).length).toBe(NAIL_HEADER_BYTES + 4 * NAIL_RECORD_BYTES);
        enc.ack('g', 3);
        expect(enc.encode(6, ['g'], 4000).length).toBe(NAIL_HEADER_BYTES);
        // a new guest is owed everything
        expect(enc.encode(9, ['g', 'h'], 4000).length).toBe(NAIL_HEADER_BYTES + 4 * NAIL_RECORD_BYTES);
    });
});

describe('a nail that arrives before its piece', () => {
    it('is held but not drawn until its piece has a pose; then it is drawn', () => {
        const canvas = {
            width: 64,
            height: 64,
            style: {},
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 64, height: 64 })
        } as unknown as HTMLCanvasElement;
        const app = new AppBase(canvas);
        const o = new AppOptions();
        o.graphicsDevice = new NullGraphicsDevice(canvas);
        o.componentSystems = [RenderComponentSystem];
        app.init(o);
        const markers = new NailMarkers(app, new Layer({ name: 'w' }), []);
        const ring = new SnapshotRing(10);
        /** A tick of the ring with piece 3 at (1, 2, 3), shown or not (not yet arrived). */
        const write = (tick: number, shown: boolean) => {
            const d = ring.beginWrite(tick);
            d.fill(0);
            const o = 3 * STRIDE;
            d.set([1, 2, 3, 0, 0, 0, 1, shown ? 1 : 0], o);
        };
        write(0, false);
        const g = new JointGraph();
        four(g, 3, GROUND);
        const enc = new NailSyncEncoder();
        enc.sync(
            g,
            (id) => id,
            () => 0
        );
        const dec = new NailSyncDecoder();
        dec.apply(enc.encode(3, ['g'], 4000), 10);
        expect(dec.size).toBe(4);
        markers.update(dec.marks(), ring, 0.05, 0.1, []);
        expect(markers.drawn, 'no pose for piece 3 yet').toBe(0);
        // its pose arrives in a later snapshot
        write(6, true);
        markers.update(dec.marks(), ring, 0.2, 0.1, []);
        expect(markers.drawn).toBe(4);
    });
});

describe('the step cost of 160 nails', () => {
    it('40 planks, each nailed down by the hammer with four nails: physics and joints per tick, against the same planks loose', () => {
        const TIMBER = { density: 500, friction: 0.7, nailable: true };
        const measure = (nailed: boolean) => {
            const pw = new PhysicsWorld();
            pw.addTerrain(() => 0, -40, 40, -40, 40, 80);
            pw.createCharacter(0, 0, 30, 0);
            for (let k = 0; k < 40; k++) {
                const x = -30 + (k % 8) * 7.5;
                const z = -20 + Math.floor(k / 8) * 8;
                pw.addStatic(RAPIER.ColliderDesc.cuboid(1, 0.25, 1).setTranslation(x, 0.25, z));
                pw.addDynamic(k + 1, { type: 'box', hx: 1.2, hy: 0.05, hz: 0.1 }, pose(x, 0.551, z), TIMBER);
            }
            for (let i = 0; i < 5; i++) pw.step();
            const js = new JointSystem(pw);
            if (nailed)
                for (let k = 0; k < 40; k++) {
                    const x = -30 + (k % 8) * 7.5;
                    const z = -20 + Math.floor(k / 8) * 8;
                    for (const dx of [-0.3, -0.1, 0.1, 0.3]) {
                        const at = { x: x + dx, y: 0.6, z };
                        const eye = { x: at.x, y: at.y + 0.9, z: at.z + 0.3 };
                        const yaw = Math.atan2(-(at.x - eye.x), -(at.z - eye.z));
                        const pitch = Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z));
                        js.nail(eye, yaw, pitch, 0, 0);
                    }
                }
            const t0 = performance.now();
            for (let t = 1; t <= 600; t++) {
                pw.step();
                js.update(t);
            }
            return { ms: (performance.now() - t0) / 600, nails: js.graph.nailCount };
        };
        measure(false); // warm up
        const loose = measure(false);
        const nailed = measure(true);
        console.info(
            `per tick, 40 planks: loose ${loose.ms.toFixed(3)} ms, nailed with ${nailed.nails} nails ${nailed.ms.toFixed(3)} ms ` +
                `(+${(nailed.ms - loose.ms).toFixed(3)} ms)`
        );
        expect(nailed.nails).toBe(NAIL.maxTotal);
    });
});

describe('the Valley simulation with 160 settled nails', () => {
    it('planks and beams laid by the spawn, nailed down by the hammer four nails a piece to 160: the whole step, against the same pieces loose', () => {
        // planks and beams: the level's own and (setup) spare planks brought into play, as the
        // sawmill does; 44 laid out, and nailed in turn until there are 160 nails (a piece that
        // came to rest on a stone or a root takes fewer)
        const pieces = (s: LabSim) =>
            s.entities.filter((e) => /^(extra-plank-\d+|beam-\d+|plank)$/.test(e.name)).slice(0, 44);
        let made = 0;
        const build = (nailed: boolean) => {
            const s = new LabSim({ level: valleyLevel });
            s.step(neutralCommand(0));
            // flat ground (level to a centimetre over a beam's length and width), clear of everything
            const sp = valleyLevel.spawn;
            const h = (x: number, z: number) => valleyLevel.terrainHeight(x, z);
            const spots: { x: number; z: number }[] = [];
            for (let r = 0; r < 60 && spots.length < 44; r += 2)
                for (let gx = -r; gx <= r && spots.length < 44; gx += 2)
                    for (let gz = -r; gz <= r && spots.length < 44; gz += 2) {
                        if (Math.max(Math.abs(gx), Math.abs(gz)) !== r) continue;
                        const x = sp.x + gx * 2;
                        const z = sp.z + gz * 2;
                        const hs = [
                            h(x - 1.7, z - 0.2),
                            h(x + 1.7, z - 0.2),
                            h(x - 1.7, z + 0.2),
                            h(x + 1.7, z + 0.2),
                            h(x, z)
                        ];
                        if (Math.max(...hs) - Math.min(...hs) > 0.01) continue;
                        if (spots.some((p) => Math.abs(p.x - x) < 4 && Math.abs(p.z - z) < 1.5)) continue;
                        if (s.entities.some((e) => Math.hypot(e.pose.p.x - x, e.pose.p.z - z) < 3)) continue;
                        spots.push({ x, z });
                    }
            expect(spots.length, 'flat spots').toBe(44);
            expect(pieces(s).length).toBe(44);
            for (const e of pieces(s)) s.physics.setEnabled(e.id, true);
            pieces(s).forEach((e, k) => {
                const { x, z } = spots[k];
                s.physics.place(e.id, pose(x, h(x, z) + 0.3, z, { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }));
            });
            for (let t = 0; t < 240; t++) s.step(neutralCommand(s.tick));
            if (nailed)
                for (const e of pieces(s)) {
                    const c = e.pose.p;
                    // four nails a piece; where one finds a gap under the piece, a spot further along
                    const held = () => s.joints.graph.of(e.id).reduce((n, c) => n + c.nails.length, 0);
                    for (const dx of [-0.3, -0.1, 0.1, 0.3, -0.5, 0.5, -0.7, 0.7, -0.9, 0.9]) {
                        if (held() >= 4 || s.joints.graph.nailCount >= NAIL.maxTotal) break;
                        const top = s.physics.groundY(c.x + dx, c.z, c.y + 1) ?? c.y;
                        const at = { x: c.x + dx, y: top, z: c.z };
                        // from straight above (a hair to one side: yaw needs a direction)
                        const eye = { x: at.x, y: at.y + 0.9, z: at.z + 0.02 };
                        const yaw = Math.atan2(-(at.x - eye.x), -(at.z - eye.z));
                        const pitch = Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z));
                        s.joints.nail(eye, yaw, pitch, 0, s.tick);
                    }
                }
            made = Math.max(made, s.joints.graph.nailCount);
            // settle
            for (let t = 0; t < 300; t++) s.step(neutralCommand(s.tick));
            return s;
        };
        const time = (s: LabSim) => {
            const t0 = performance.now();
            for (let t = 0; t < 600; t++) s.step(neutralCommand(s.tick));
            return (performance.now() - t0) / 600;
        };
        time(build(false)); // warm up
        const loose = build(false);
        const nailed = build(true);
        const nails = nailed.joints.graph.nailCount;
        const ms = { loose: time(loose), nailed: time(nailed) };
        console.info(
            `the Valley's whole step: ${ms.loose.toFixed(2)} ms with 44 pieces loose, ${ms.nailed.toFixed(2)} ms with ` +
                `${nails} nails settled (+${(ms.nailed - ms.loose).toFixed(2)} ms); ${made} nailed, ${nailed.joints.graph.nailCount} after 10 s more`
        );
        expect(nails).toBe(NAIL.maxTotal);
        // still all there (settled: nothing broke)
        expect(nailed.joints.graph.nailCount).toBe(NAIL.maxTotal);
    }, 120_000);
});

// (MAX_PLAYERS: the guests above stay well under it)
void MAX_PLAYERS;
