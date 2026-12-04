/**
 * A free cantilever sleeps, and a real load wakes it (#54 D2). The crevasse's bridge is two beams
 * nailed at their back ends and reaching out over the gap with nothing under their tips. Each time one fell asleep, Rapier zeroed its velocity
 * (a few mm/s), and the stress meter read that change as a load past its steadiness margin, woke it,
 * and so on for ever (valley-awake-guard: 3.94 awake on average). It takes no reading in a step a
 * connection's pieces fell asleep in now (stress.ts).
 *
 * Setup (placed, and said so): the beam laid from the crevasse's near rim, 2.2 m out over it, 3 nails
 * through its back end into the rock by aimed hammer blows (`cantilever`, as `bridge()` builds it).
 * Then each wake is a real body meeting it: a beaver walking onto it by input, the bucket dropped
 * onto it, a plank sliding into its side.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF, BUCKET_HEIGHT, PLANK_HALF } from '../../src/assets/props.ts';
import { CREVASSE, ROUTE_YAW, roadT, routeT, routeToWorld, routeU, valleyLevel } from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { CULVERT_PLANK0 } from '../../src/sim/lab-entities.ts';
import { LabSim } from '../../src/sim/lab-sim.ts';
import { CHARACTER, initPhysics } from '../../src/sim/physics/world.ts';
import { pose } from '../../src/voxels/math.ts';

import { ALONG_U, cantilever } from './crossing-helpers.ts';
import { Player } from './play.ts';
import { hAt } from './valley-play.ts';

beforeAll(() => initPhysics());

/** Seconds a lone free cantilever takes to fall asleep at most (measured: see the log line). */
const SLEEPS_WITHIN = 4;
/** Ticks from the first touch to the beam awake. */
const WAKES_WITHIN = 2;

const T = roadT(CREVASSE.u);
const C = CREVASSE.u + 0.8 * Math.sin(0.07 * T);
const EDGE = C - CREVASSE.hw;
const OUT = CREVASSE.hw;

/** The Valley with the lone cantilever nailed and settled until it sleeps; the tick it fell asleep. */
function asleep(): { s: LabSim; id: number; top: number; slept: number } {
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    const rim = hAt(EDGE - 0.6, T);
    expect(cantilever(s, 'beam-6', EDGE, 1, OUT, T, rim, 3), 'nails through its back end').toBe(3);
    const id = s.entities.find((e) => e.name === 'beam-6')!.id;
    const body = s.physics.bodies.get(id)!.body;
    const t0 = s.tick;
    let slept = -1;
    for (let k = 0; k < 60 * 20 && slept < 0; k++) {
        s.step(neutralCommand(s.tick + 1));
        if (body.isSleeping()) slept = s.tick - t0;
    }
    const top = body.translation().y + BEAM_HALF.z;
    return { s, id, top, slept };
}

describe('a free cantilever sleeps, and a real load wakes it (#54 D2)', () => {
    it(`a beam nailed at one end, 2.2 m out over the crevasse, falls asleep within ${SLEEPS_WITHIN} s and stays asleep`, () => {
        const { s, id, slept } = asleep();
        console.log(`free cantilever: asleep ${(slept / 60).toFixed(2)} s after its prop came away`);
        expect(slept, 'fell asleep').toBeGreaterThan(0);
        expect(slept / 60).toBeLessThanOrEqual(SLEEPS_WITHIN);
        const body = s.physics.bodies.get(id)!.body;
        let woke = 0;
        for (let k = 0; k < 60 * 10; k++) {
            s.step(neutralCommand(s.tick + 1));
            if (!body.isSleeping()) woke++;
        }
        expect(woke, 'awake ticks in the next 10 s, nothing touching it').toBe(0);
    }, 120_000);

    it(`the crevasse's two cantilevers, meeting at their tips, both fall asleep within ${SLEEPS_WITHIN} s and stay asleep`, () => {
        const s = new LabSim({ level: valleyLevel, hazards: false });
        s.step(neutralCommand(0));
        const rim = hAt(EDGE - 0.6, T);
        expect(cantilever(s, 'beam-6', EDGE, 1, OUT, T, rim, 3), 'near: nails').toBe(3);
        expect(cantilever(s, 'beam-7', C + CREVASSE.hw, -1, OUT, T, rim, 3), 'far: nails').toBe(3);
        const bodies = ['beam-6', 'beam-7'].map(
            (n) => s.physics.bodies.get(s.entities.find((e) => e.name === n)!.id)!.body
        );
        const t0 = s.tick;
        let slept = -1;
        for (let k = 0; k < 60 * 20 && slept < 0; k++) {
            s.step(neutralCommand(s.tick + 1));
            if (bodies.every((b) => b.isSleeping())) slept = s.tick - t0;
        }
        console.log(
            `free cantilevers, meeting: both asleep ${(slept / 60).toFixed(2)} s after the second prop came away`
        );
        expect(slept, 'both fell asleep').toBeGreaterThan(0);
        expect(slept / 60).toBeLessThanOrEqual(SLEEPS_WITHIN);
        let woke = 0;
        for (let k = 0; k < 60 * 10; k++) {
            s.step(neutralCommand(s.tick + 1));
            for (const b of bodies) if (!b.isSleeping()) woke++;
        }
        // (before: woken every half second by Rapier zeroing their velocities as they fell asleep)
        expect(woke, 'awake ticks in the next 10 s, nothing touching them').toBe(0);
    }, 120_000);

    it(`a beaver walking onto it (by input) wakes it within ${WAKES_WITHIN} ticks of the first step`, () => {
        const { s, id, top } = asleep();
        const body = s.physics.bodies.get(id)!.body;
        const from = routeToWorld(EDGE - 2.6, T);
        s.placePlayer(from.x, from.z, ROUTE_YAW);
        const pl = new Player(s);
        pl.yaw = ROUTE_YAW;
        pl.step({}, 10);
        expect(body.isSleeping(), 'still asleep with the beaver standing behind it').toBe(true);
        const to = routeToWorld(EDGE + 0.5, T);
        let touched = -1;
        let woke = -1;
        for (let k = 0; k < 600 && woke < 0; k++) {
            const p = s.player;
            pl.yaw = Math.atan2(-(to.x - p.x), -(to.z - p.z));
            pl.step({ moveZ: 0.5 });
            // (the first touch: the beam stands 0.13 m off the rock, so the beaver's capsule meets its
            // back end's face before the step up onto it)
            const onIt =
                Math.abs(routeT(p.x, p.z) - T) < BEAM_HALF.y + CHARACTER.radius &&
                routeU(p.x, p.z) > EDGE + OUT - 2 * BEAM_HALF.x - CHARACTER.radius - 0.02 &&
                p.y > top - 0.3;
            if (onIt && touched < 0) touched = s.tick;
            if (!body.isSleeping()) woke = s.tick;
        }
        console.log(`free cantilever: the beaver's first step on it at tick ${touched}, awake at ${woke}`);
        expect(touched, 'stepped onto it').toBeGreaterThan(0);
        expect(woke, 'woken').toBeGreaterThan(0);
        expect(woke - touched).toBeLessThanOrEqual(WAKES_WITHIN);
        expect(woke - touched, 'not woken before the beaver got there').toBeGreaterThanOrEqual(0);
    }, 120_000);

    it(`the bucket dropped onto it wakes it within ${WAKES_WITHIN} ticks of landing`, () => {
        const { s, id, top } = asleep();
        const body = s.physics.bodies.get(id)!.body;
        const w = routeToWorld(EDGE + 1.0, T);
        s.physics.place(s.bucket.id, pose(w.x, top + 0.25, w.z));
        let touched = -1;
        let woke = -1;
        for (let k = 0; k < 120 && woke < 0; k++) {
            s.step(neutralCommand(s.tick + 1));
            // (the bucket's origin is its base)
            if (touched < 0 && s.bucket.pose.p.y < top + 0.01) touched = s.tick;
            if (!body.isSleeping()) woke = s.tick;
        }
        console.log(`free cantilever: the bucket (${BUCKET_HEIGHT} m) landed at tick ${touched}, awake at ${woke}`);
        expect(touched, 'landed on it').toBeGreaterThan(0);
        expect(woke, 'woken').toBeGreaterThan(0);
        expect(Math.abs(woke - touched)).toBeLessThanOrEqual(WAKES_WITHIN);
    }, 120_000);

    it(`a plank sliding into its side wakes it within ${WAKES_WITHIN} ticks of the knock`, () => {
        const { s, id } = asleep();
        const body = s.physics.bodies.get(id)!.body;
        // a plank along the beam beside its back end, 6 cm up off the rock (shoved along the rock,
        // a plank's edge catches on the terrain's 0.2 m cells and stops short), knocked sideways into it
        const plank = s.entities.find((e) => e.name === `extra-plank-${CULVERT_PLANK0}`)!.id;
        const u = EDGE - 0.6;
        const side = 0.32;
        const p0 = routeToWorld(u, T + side);
        s.physics.place(plank, pose(p0.x, hAt(u, T + side) + PLANK_HALF.z + 0.06, p0.z, ALONG_U));
        expect(body.isSleeping(), 'still asleep with the plank beside it').toBe(true);
        const a = routeToWorld(u, T);
        const pb = s.physics.bodies.get(plank)!.body;
        const d = Math.hypot(a.x - p0.x, a.z - p0.z);
        pb.setLinvel({ x: (2 * (a.x - p0.x)) / d, y: 0, z: (2 * (a.z - p0.z)) / d }, true);
        let touched = -1;
        let woke = -1;
        for (let k = 0; k < 120 && woke < 0; k++) {
            s.step(neutralCommand(s.tick + 1));
            const q = pb.translation();
            if (touched < 0 && Math.abs(routeT(q.x, q.z) - T) < BEAM_HALF.y + PLANK_HALF.y + 0.01) touched = s.tick;
            if (!body.isSleeping()) woke = s.tick;
        }
        console.log(`free cantilever: the plank knocked it at tick ${touched}, awake at ${woke}`);
        expect(touched, 'the plank reached it').toBeGreaterThan(0);
        expect(woke, 'woken').toBeGreaterThan(0);
        expect(Math.abs(woke - touched)).toBeLessThanOrEqual(WAKES_WITHIN);
    }, 120_000);
});
