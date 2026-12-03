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
import { NAIL_RECORD_BYTES, NailSyncDecoder, NailSyncEncoder } from '../../src/net/nail-sync.ts';
import {
    GuestSession,
    HostSession,
    NET_PROTOCOL,
    PRESENCE_LIMIT,
    listGames,
    utf8Bytes
} from '../../src/net/session.ts';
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

/** The Valley hosted, with guests that acknowledge (real guest sessions). */
class Online {
    readonly hub = new MemoryHub();
    readonly s = new LabSim({ level: valleyLevel });
    hs!: HostSession;
    readonly guests: GuestSession[] = [];
    moving = false;
    private k = 0;

    async start(): Promise<this> {
        this.s.step(neutralCommand(0));
        this.s.fpActive = true;
        this.hs = await HostSession.start(this.hub.transport('host'), this.s, 'valley', 'nail');
        return this;
    }

    async join(): Promise<GuestSession> {
        const ad = listGames(this.hub.channel('lobby', `watcher-${this.guests.length}`))[0];
        const g = await GuestSession.join(
            this.hub.transport(`guest-${this.guests.length}`),
            new LabSim({ level: valleyLevel }),
            ad
        );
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

describe('nails on the wire (NET_PROTOCOL 4)', () => {
    it('is protocol 4', () => {
        expect(NET_PROTOCOL).toBe(4);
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
    });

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
    });

    it('a break and a strain change reach every guest the next update, while a late joiner still catches up', async () => {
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
    });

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
    });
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
    });

    it('its host went missing and came back: it drops its nails, says so (nr), and the host sends them all again', async () => {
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
        expect(a.nails.length, 'dropped on the way back').toBeLessThan(80);
        let k = 0;
        for (; k < 10 && a.nails.length < 80; k++) o.snapshot();
        expect(canon(a.nails)).toEqual(hostMarks(o.s));
        expect(k).toBeLessThanOrEqual(3);
    });
});

describe('the nail encoder alone', () => {
    /** Entity indices are entity ids here. */
    const idx = (id: number) => id;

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
        expect(enc.encode(3, ['g'], 4000).length).toBe(7 + 4 * NAIL_RECORD_BYTES);
        enc.ack('g', 3);
        expect(enc.encode(6, ['g'], 4000).length).toBe(7);
        // a new guest is owed everything
        expect(enc.encode(9, ['g', 'h'], 4000).length).toBe(7 + 4 * NAIL_RECORD_BYTES);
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
