/**
 * The celebration at a journey's goal (#105b): its timeline, the beavers' cheer, and the run's stats
 * and co-op credits the card shows.
 */

import { beforeAll, describe, expect, it } from 'vitest';

import { BEAVER_ARM_RAISE } from '../../src/assets/beaver.ts';
import { UTE_TRACK_HALF } from '../../src/assets/ute.ts';
import { ParticleFX } from '../../src/fx/particles.ts';
import { BRIDGE, BRIDGE_X, BUCKET_STUMP, YARD_Y, timberYardLevel } from '../../src/levels/timber-yard.ts';
import { CELEBRATION, RunStats, celebrationAt, cheerAt } from '../../src/sim/celebration.ts';
import { SIM_HZ } from '../../src/sim/clock.ts';
import { ACTION_NAIL, neutralCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { pose } from '../../src/voxels/math.ts';

import { FLAT_ALONG_Z, aim } from './bridge-helpers.ts';
import { Player } from './play.ts';

beforeAll(() => initPhysics());

const S = (s: number) => Math.round(s * SIM_HZ);

describe('the celebration timeline: a pure function of game time since the goal', { timeout: 120_000 }, () => {
    it('nothing before the goal; burst, orbit, shower and card in order after it', () => {
        expect(celebrationAt(-1)).toMatchObject({ orbit: false, particles: 0, card: false });
        const at0 = celebrationAt(0);
        expect(at0.particles, 'the burst at the goal').toBe(CELEBRATION.burst);
        expect(at0.orbit).toBe(false);
        expect(celebrationAt(S(CELEBRATION.orbitS) + 1).orbit).toBe(true);
        expect(celebrationAt(S(CELEBRATION.orbitS + CELEBRATION.orbitForS) + 1).orbit).toBe(false);
        expect(celebrationAt(S(CELEBRATION.cardS) - 1).card).toBe(false);
        expect(celebrationAt(S(CELEBRATION.cardS)).card).toBe(true);
        expect(celebrationAt(S(CELEBRATION.skipAfterS) - 1).skippable).toBe(false);
        expect(celebrationAt(S(CELEBRATION.skipAfterS)).skippable).toBe(true);
        // the orbit turns at its speed
        const a = celebrationAt(S(2)).orbitYaw;
        const b = celebrationAt(S(3)).orbitYaw;
        expect(((b - a) * 180) / Math.PI).toBeCloseTo(CELEBRATION.orbitDegPerS, 5);
    });

    it('particles never more than 200 in all, and the shower is all out by its end', () => {
        expect(CELEBRATION.burst + CELEBRATION.shower).toBeLessThanOrEqual(200);
        let most = 0;
        for (let t = 0; t < S(12); t++) most = Math.max(most, celebrationAt(t).particles);
        expect(most).toBe(CELEBRATION.burst + CELEBRATION.shower);
        expect(celebrationAt(S(CELEBRATION.showerToS)).particles).toBe(most);
    });

    it('a skip goes straight to the card: no orbit, no more particles', () => {
        const p = celebrationAt(S(1.5), true);
        expect(p).toMatchObject({ orbit: false, particles: 0, card: true });
    });

    it('reduced motion: no orbit and no particles at any moment; the card still comes', () => {
        for (let t = 0; t < S(12); t++) {
            const p = celebrationAt(t, false, true);
            expect(p.orbit).toBe(false);
            expect(p.particles).toBe(0);
        }
        expect(celebrationAt(S(CELEBRATION.cardS), false, true).card).toBe(true);
    });
});

describe('the beavers cheer', { timeout: 120_000 }, () => {
    it('arms up and a hop between its start and end, each slot a little out of step, nothing outside', () => {
        expect(cheerAt(S(CELEBRATION.cheerS) - 1, 0)).toEqual({ raise: 0, hop: 0 });
        expect(cheerAt(S(CELEBRATION.cheerEndS), 0)).toEqual({ raise: 0, hop: 0 });
        expect(cheerAt(S(2), 0).raise).toBe(1);
        let high = 0;
        for (let t = S(1); t < S(3); t++) high = Math.max(high, cheerAt(t, 0).hop);
        expect(high).toBeCloseTo(CELEBRATION.hop, 2);
        expect(cheerAt(S(2.1), 0).hop).not.toBeCloseTo(cheerAt(S(2.1), 1).hop, 3);
    });

    it('in the simulation: after the goal every active beaver raises its arms and hops; before it, not', () => {
        const s = new LabSim({ level: timberYardLevel });
        s.step(neutralCommand(0));
        s.fpActive = true;
        s.setSlotActive(1, true);
        for (let n = 1; n < 60; n++) s.step(neutralCommand(n));
        const beaver = (i: number) => s.avatars[i];
        const before = [0, 1].map((i) => beaver(i).anim[BEAVER_ARM_RAISE]);
        expect(Math.max(...before), 'arms down before the goal').toBeLessThan(1.5);
        // the goal, as the rules set it
        s.progress.goalReached = true;
        s.progress.goalTick = s.tick;
        let hopped = 0;
        for (let n = 0; n < S(2); n++) {
            s.step(neutralCommand(s.tick));
            for (const i of [0, 1]) hopped = Math.max(hopped, beaver(i).pose.p.y - s.players[i].y);
        }
        for (const i of [0, 1]) expect(beaver(i).anim[BEAVER_ARM_RAISE], `beaver ${i} arms up`).toBeGreaterThan(2.4);
        expect(hopped, 'a hop').toBeGreaterThan(0.1);
        // the cheer ends; play goes on as before
        for (let n = 0; n < S(9); n++) s.step(neutralCommand(s.tick));
        for (const i of [0, 1]) {
            expect(beaver(i).anim[BEAVER_ARM_RAISE]).toBeLessThan(1.5);
            expect(beaver(i).pose.p.y).toBeCloseTo(s.players[i].y, 5);
        }
    });
});

describe('the cheer is drawn only', { timeout: 120_000 }, () => {
    it('the players, every piece and the water go exactly as they would without the goal, all through the cheer', () => {
        // two runs alike to the tick; one reaches the goal (as the rules set it), the other never does
        const run = () => {
            const s = new LabSim({ level: timberYardLevel });
            s.step(neutralCommand(0));
            s.fpActive = true;
            s.setSlotActive(1, true);
            for (let n = 1; n < 60; n++) s.step(neutralCommand(n));
            return s;
        };
        const [a, b] = [run(), run()];
        a.progress.goalReached = true;
        a.progress.goalTick = a.tick;
        // (the drawn bodies are the cheer's: everything else is the world's)
        const drawn = new Set([...a.avatars, a.fpBody].map((e) => e.name));
        const world = (s: LabSim) => ({
            players: s.players.slice(0, 2).map((p) => [p.x, p.y, p.z, p.vy, p.grounded]),
            pieces: s.entities.filter((e) => !drawn.has(e.name)).map((e) => [e.name, e.pose.p, e.pose.q]),
            water: [s.water.volume, s.water.poured]
        });
        let hopped = 0;
        for (let n = 0; n < S(CELEBRATION.cheerEndS + 1); n++) {
            a.step(neutralCommand(a.tick));
            b.step(neutralCommand(b.tick));
            hopped = Math.max(hopped, a.avatars[0].pose.p.y - a.players[0].y);
            expect(world(a), `tick ${n} after the goal`).toEqual(world(b));
        }
        // (and the cheer did play)
        expect(hopped).toBeGreaterThan(0.1);
    }, 120_000);
});

describe('the run stats and co-op credits', { timeout: 120_000 }, () => {
    it('frozen at the goal: what happens after does not change the card', () => {
        const r = new RunStats(2);
        r.nails(0, 2);
        r.carrying(1, 0, 0, true);
        r.carrying(1, 0.5, 0, true);
        r.finish({ ticks: 600, poured: 7, carried: 3, falls: 0, recoveries: 0, stages: 7 });
        r.nails(0, 5);
        r.piece(1);
        r.carrying(1, 1, 0, true);
        expect(r.credits[0].nails, 'the live count goes on').toBe(7);
        expect(r.summary!.credits[0]).toMatchObject({ nails: 2, bucketM: 0 });
        expect(r.summary!.credits[1]).toMatchObject({ pieces: 0, bucketM: 0.5 });
        // a second finish keeps the first
        r.finish({ ticks: 900, poured: 9, carried: 1, falls: 1, recoveries: 1, stages: 7 });
        expect(r.summary!.ticks).toBe(600);
    });

    it('a jump back to a stage start is not carrying', () => {
        const r = new RunStats(1);
        r.carrying(0, 0, 0, true);
        r.carrying(0, 30, 0, true);
        // and putting it down and taking it up again elsewhere counts no ground between
        r.carrying(0, 30, 0, false);
        r.carrying(0, 40, 0, true);
        expect(r.credits[0].bucketM).toBe(0);
    });

    it('two players by input: player 2’s nail and piece and player 1’s bucket metres each go to who did them', () => {
        const s = new LabSim({ level: timberYardLevel });
        s.step(neutralCommand(0));
        s.fpActive = true;
        // (set-up: beam-0 across the creek to nail, as joints.test.ts lays it)
        const beam = s.entities.find((e) => e.name === 'beam-0')!;
        const x = BRIDGE_X - UTE_TRACK_HALF;
        s.physics.place(beam.id, pose(x, YARD_Y + 0.3, BRIDGE.zc, FLAT_ALONG_Z));
        s.setSlotActive(1, true);
        for (let n = 1; n < 60; n++) s.step(neutralCommand(n));
        // player 1 takes the bucket from its stump and carries it 3 m
        const p1 = new Player(s, 0);
        expect(p1.walkTo(BUCKET_STUMP.x, BUCKET_STUMP.z + 1)).toBe(true);
        expect(p1.grabBucket()).toBe(true);
        p1.pitch = -0.3;
        const from = { x: s.players[0].x, z: s.players[0].z };
        expect(p1.walkTo(BUCKET_STUMP.x, BUCKET_STUMP.z + 4, 0.3, 3000, 0.5)).toBe(true);
        const moved = Math.hypot(s.players[0].x - from.x, s.players[0].z - from.z);
        // player 2 drives a nail through the beam's end into the abutment (joints.test.ts' blow)
        const p2 = new Player(s, 1);
        expect(p2.walkTo(x + 0.1, BRIDGE.nearEdge + 0.05, 0.1)).toBe(true);
        const at = { x, y: beam.pose.p.y + 0.1, z: BRIDGE.nearFace + 0.22 };
        const q = s.players[1];
        const look = aim({ x: q.x, y: q.y + EYE_HEIGHT, z: q.z }, at);
        p2.yaw = look.yaw;
        p2.pitch = look.pitch;
        p2.step({}, 2);
        p2.step({ action: ACTION_NAIL });
        expect(s.joints.graph.nailCount).toBe(1);
        // player 2 takes beam-1 in hand
        const b1 = s.entities.find((e) => e.name === 'beam-1')!;
        expect(p2.walkTo(b1.pose.p.x + 2.4, b1.pose.p.z, 0.1, 3000, 0.5)).toBe(true);
        p2.lookAt(b1.pose.p.x + 1.45, b1.pose.p.y, b1.pose.p.z, 30);
        p2.step({ grab: true });
        expect(s.physics.heldIdOf(1)).toBe(b1.id);
        const [c1, c2] = s.stats.credits;
        expect(c2, 'player 2').toMatchObject({ nails: 1, pieces: 1, played: true });
        expect(c2.bucketM).toBe(0);
        expect(c1, 'player 1').toMatchObject({ nails: 0, pieces: 0, played: true });
        expect(c1.bucketM).toBeGreaterThan(moved - 0.05);
        expect(c1.bucketM).toBeLessThan(moved + 0.3);
        expect(s.stats.credits[2].played, 'player 3 never played').toBe(false);
    });

    it('the summary at the goal is the run as it stood: time, litres, falls, stages', () => {
        const s = new LabSim({ level: timberYardLevel });
        s.step(neutralCommand(0));
        for (let n = 1; n < 120; n++) s.step(neutralCommand(n));
        s.progress.falls = 2;
        s.progress.goalReached = true;
        s.progress.goalTick = s.tick;
        s.step(neutralCommand(s.tick));
        const sum = s.stats.summary!;
        expect(sum).toMatchObject({ ticks: s.progress.goalTick, falls: 2, stages: s.progress.step });
        expect(sum.carried).toBeCloseTo(s.water.volume, 5);
        s.progress.falls = 3;
        s.step(neutralCommand(s.tick));
        expect(s.stats.summary!.falls).toBe(2);
        // a restart starts the count again
        s.reset();
        expect(s.stats.summary).toBeNull();
        expect(s.stats.credits.every((c) => c.nails === 0 && c.pieces === 0 && c.bucketM === 0)).toBe(true);
    });
});

describe('the celebration’s particles', { timeout: 120_000 }, () => {
    it('the burst and the shower: up to the timeline’s count, never more than 200, and gone after a skip', () => {
        const s = new LabSim({ level: timberYardLevel });
        s.step(neutralCommand(0));
        const fx = new ParticleFX(timberYardLevel, []);
        fx.enabled = true;
        const goal = { x: BUCKET_STUMP.x, y: YARD_Y + 0.6, z: BUCKET_STUMP.z };
        fx.celebrate(10, goal.x, goal.y, goal.z);
        let most = 0;
        let atShowerEnd = 0;
        for (let t = 10; t < 18; t += 0.05) {
            fx.update(t, s.ring);
            most = Math.max(most, fx.celebrationDrawn);
            if (Math.abs(t - 10 - CELEBRATION.showerToS) < 0.03) atShowerEnd = fx.celebrationDrawn;
        }
        expect(most, 'never more than 200').toBeLessThanOrEqual(CELEBRATION.burst + CELEBRATION.shower);
        expect(most).toBeGreaterThan(CELEBRATION.burst);
        expect(atShowerEnd, 'the shower is out by its end').toBeGreaterThan(CELEBRATION.shower / 2);
        fx.update(19, s.ring);
        expect(fx.celebrationDrawn, 'all gone afterwards').toBe(0);
        // a skip ends it at once
        fx.celebrate(30, goal.x, goal.y, goal.z);
        fx.update(32, s.ring);
        expect(fx.celebrationDrawn).toBeGreaterThan(0);
        fx.endCelebration();
        fx.update(32.05, s.ring);
        expect(fx.celebrationDrawn).toBe(0);
        // a restart (time back to the start): bursts from before it never come back (fx.update
        // clears them when time goes back)
        fx.celebrate(40, goal.x, goal.y, goal.z);
        fx.update(40.5, s.ring);
        expect(fx.celebrationDrawn).toBeGreaterThan(0);
        for (let t = 0; t < 45; t += 0.25) {
            fx.update(t, s.ring);
            expect(fx.celebrationDrawn, `nothing from before the restart at ${t} s`).toBe(0);
        }
    });
});
