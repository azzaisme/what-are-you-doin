/**
 * The celebration online (#105b): the host's goal tick and run summary (`vic`) reach every guest, who
 * plays the same timeline from it; bounded and checked on the way in.
 */

import { beforeAll, describe, expect, it } from 'vitest';

import { timberYardLevel, valleyLevel } from '../../src/levels/index.ts';
import { VirtualClock } from '../../src/net/netsim.ts';
import {
    GUEST_DELAY_TICKS,
    GuestSession,
    HostSession,
    NET_PROTOCOL,
    layoutHash,
    listGames
} from '../../src/net/session.ts';
import { MemoryHub } from '../../src/net/transport.ts';
import { VICTORY_LIMITS, decodeVictory, encodeVictory } from '../../src/net/victory-wire.ts';
import { RunStats, celebrationAt } from '../../src/sim/celebration.ts';
import type { RunSummary } from '../../src/sim/celebration.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { LabSim, MAX_PLAYERS } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';

beforeAll(() => initPhysics());

function summary(): RunSummary {
    const r = new RunStats(MAX_PLAYERS);
    r.playing(0);
    r.playing(2);
    r.nails(0, 31);
    r.piece(2);
    r.carrying(2, 0, 0, true);
    r.carrying(2, 0.75, 0, true);
    r.finish({ ticks: 50_700, poured: 7.61, carried: 0.04, falls: 1, recoveries: 2, stages: 7 });
    return r.summary!;
}

describe('the victory block on the wire', { timeout: 120_000 }, () => {
    it('round trip: the goal tick, the run and a credit line for each player who played', () => {
        const v = decodeVictory(encodeVictory(51_000, summary()), MAX_PLAYERS)!;
        expect(v.goalTick).toBe(51_000);
        expect(v.summary).toMatchObject({
            ticks: 50_700,
            poured: 7.61,
            carried: 0.04,
            falls: 1,
            recoveries: 2,
            stages: 7
        });
        expect(v.summary.credits[0]).toEqual({ bucketM: 0, pieces: 0, nails: 31, played: true });
        expect(v.summary.credits[2]).toEqual({ bucketM: 0.8, pieces: 1, nails: 0, played: true });
        expect(v.summary.credits.filter((c) => c.played)).toHaveLength(2);
    });

    it('nothing before the goal (the field is cleared)', () => {
        expect(encodeVictory(-1, null)).toBeNull();
        expect(encodeVictory(10, null)).toBeNull();
    });

    it('the host clamps every field to its limit, and a guest refuses anything over it or malformed', () => {
        const big = summary();
        Object.assign(big, { ticks: 1e12, poured: 1e9, falls: 1e9, stages: 500 });
        big.credits[0].nails = 1e9;
        const wire = encodeVictory(1e12, big)!;
        expect(wire[0]).toBe(VICTORY_LIMITS.ticks);
        expect(decodeVictory(wire, MAX_PLAYERS), 'clamped is still valid').not.toBeNull();
        const bad = (v: unknown) => expect(decodeVictory(v, MAX_PLAYERS), JSON.stringify(v)).toBeNull();
        const ok = encodeVictory(5, summary())!;
        bad(undefined);
        bad('x');
        bad(ok.slice(0, 6));
        bad([...ok, 1]);
        // below zero, in each field of the head (the goal tick, the run's time, the litres, ...) and of a credit
        for (let k = 0; k < ok.length; k++) bad(ok.map((x, j) => (j === k ? -1 : x)));
        bad(ok.map((x, k) => (k === 6 ? 100 : x)));
        bad(ok.map((x, k) => (k === 2 ? 0.5 : x)));
        bad(ok.map((x, k) => (k === 0 ? 2 ** 31 : x)));
        // a slot past the game's, or the same slot twice
        bad([...ok.slice(0, 7), MAX_PLAYERS, 0, 0, 0]);
        bad([...ok.slice(0, 7), 1, 0, 0, 0, 1, 0, 0, 0]);
    });
});

class Online {
    readonly hub = new MemoryHub();
    readonly clock = new VirtualClock();
    readonly s = new LabSim({ level: valleyLevel });
    hs!: HostSession;
    k = 0;

    async start(): Promise<this> {
        this.s.step(neutralCommand(0));
        this.s.fpActive = true;
        this.hs = await HostSession.start(this.hub.transport('host'), this.s, 'valley', 'vic', () => this.clock.now());
        return this;
    }

    async join(n = 0): Promise<GuestSession> {
        const ad = listGames(this.hub.channel('lobby', `watcher-${n}`))[0] ?? {
            code: 'vic',
            level: 'valley',
            host: 'host',
            players: 1,
            max: MAX_PLAYERS,
            v: NET_PROTOCOL
        };
        return GuestSession.join(this.hub.transport(`guest-${n}`), new LabSim({ level: valleyLevel }), ad, {
            now: () => this.clock.now()
        });
    }

    tick(): void {
        this.s.step(neutralCommand(++this.k));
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
    }

    run(n: number): void {
        for (let i = 0; i < n; i++) this.tick();
    }

    /** The goal, as the rules set it (the summary follows on the next step). */
    goal(): void {
        this.s.progress.goalReached = true;
        this.s.progress.goalTick = this.s.tick;
        this.s.progress.falls = 1;
    }
}

describe('the celebration online', { timeout: 120_000 }, () => {
    it('the guest gets the host’s summary at the goal, and plays the same moment of the timeline as what it draws', async () => {
        const o = await new Online().start();
        const g = await o.join();
        o.run(120);
        expect(g.victory).toBeNull();
        expect(g.celebrationTicks()).toBeNull();
        o.goal();
        o.run(30);
        const host = o.s.stats.summary!;
        expect(g.victory, 'the summary arrived').not.toBeNull();
        expect(g.victory!.goalTick).toBe(o.s.progress.goalTick);
        expect(g.victory!.summary).toMatchObject({ ticks: host.ticks, falls: 1, stages: host.stages });
        expect(g.victory!.summary.carried).toBeCloseTo(host.carried, 2);
        // the guest's clock: game time since the goal at what it draws, which is the host's tick
        // less the interpolation delay; within one snapshot (3 ticks) of it, through the celebration
        let worst = 0;
        for (let n = 0; n < 600; n++) {
            o.tick();
            const hostSince = o.s.tick - o.s.progress.goalTick - GUEST_DELAY_TICKS;
            const guestSince = g.celebrationTicks()!;
            worst = Math.max(worst, Math.abs(guestSince - hostSince));
            // and so the same phase: card, orbit and particles agree but at the edges of a snapshot
            const h = celebrationAt(hostSince);
            const gp = celebrationAt(guestSince);
            if (Math.abs(guestSince - hostSince) <= 3 && Math.abs(hostSince - 180) > 3) expect(gp.card).toBe(h.card);
        }
        console.info(
            `the guest's celebration clock against the host's (less its delay): worst ${worst.toFixed(2)} ticks`
        );
        expect(worst).toBeLessThanOrEqual(3);
    });

    it('a guest who joins after the goal gets the card at once (well past its effects)', async () => {
        const o = await new Online().start();
        o.run(60);
        o.goal();
        o.run(60 * 20);
        const late = await o.join(1);
        o.run(30);
        const since = late.celebrationTicks()!;
        expect(since).toBeGreaterThan(60 * 19);
        const p = celebrationAt(since);
        expect(p).toMatchObject({ card: true, orbit: false });
    });

    it('a restart clears it on every guest', async () => {
        const o = await new Online().start();
        const g = await o.join();
        o.run(60);
        o.goal();
        o.run(30);
        expect(g.victory).not.toBeNull();
        o.s.reset();
        o.run(30);
        expect(g.victory).toBeNull();
    });
});

describe(`protocol version ${NET_PROTOCOL} against ${NET_PROTOCOL - 1}`, { timeout: 120_000 }, () => {
    it('this protocol is exactly version 7 (the winch’s ropes, the victory block, then the players’ ropes, #176)', () => {
        // pinned (as net-headroom pins it): a later wire change that merges cleanly must still move it on
        expect(NET_PROTOCOL).toBe(7);
    });

    it('a guest of this version facing an older host says it is another version, and applies nothing (no card from its state)', async () => {
        const hub = new MemoryHub();
        const sim = new LabSim({ level: timberYardLevel });
        const host = await hub.transport('host').join('ue-oldvic');
        host.setState({
            role: 'host',
            v: NET_PROTOCOL - 1,
            layout: layoutHash(sim.entities),
            level: 'yard',
            slots: {},
            goal: true,
            vic: encodeVictory(5, summary())
        });
        const g = await GuestSession.join(hub.transport('guest'), sim, {
            code: 'oldvic',
            level: 'yard',
            host: 'host',
            players: 1,
            max: MAX_PLAYERS,
            v: NET_PROTOCOL - 1
        });
        expect(g.incompatible).toBe(true);
        expect(g.victory).toBeNull();
    });

    it('the host sends nothing to a guest of the older version', async () => {
        const o = await new Online().start();
        const old = await o.hub.transport('old').join('ue-vic');
        old.setState({ role: 'guest', v: NET_PROTOCOL - 1, in: {} });
        o.run(30);
        expect(o.hs.guestCount).toBe(0);
    });
});
