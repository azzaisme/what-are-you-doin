/**
 * The step onto the crevasse's near cantilever, with the bucket (Epic 5, the step-up ruling): a
 * beaver alone builds the near cantilever by input, fetches the bucket and walks onto it slowly
 * (moveZ 0.5). The step it meets is the cantilever's back end over the rim: measured as the biggest
 * rise of its feet in one tick (0.175 or 0.204 m as Epic 10 measured it, by which lip row the beam
 * pivots on), under the bucket's 0.26 m.
 *
 * By input, all of it: from the stage-5 start, beam-9 taken 1.0 m in from its road-side end,
 * turned up the road, carried along the crossing's line until its tip is 2.6 m past the near edge,
 * lowered to pitch -1.30 while held, nailed 3 times 0.5 to 0.68 m behind the edge (the first blow
 * lets go of it). Setup, and said so: the bucket set down full 1.1 m ahead of the beaver, once it
 * has walked back 4.1 m short of the beam's back end.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF } from '../../src/assets/props.ts';
import {
    CREVASSE,
    ROUTE_YAW,
    VALLEY_STAGES,
    roadT,
    routeT,
    routeToWorld,
    routeU,
    valleyHeight,
    valleyLevel
} from '../../src/levels/valley.ts';
import { ACTION_NAIL, neutralCommand } from '../../src/sim/commands.ts';
import { BREAK } from '../../src/sim/joints/breaking.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { CHARACTER, initPhysics } from '../../src/sim/physics/world.ts';
import { WATER } from '../../src/sim/water.ts';
import { pose, quatRotate } from '../../src/voxels/math.ts';

import { aim } from './bridge-helpers.ts';
import { Player } from './play.ts';
import { CREVASSE_AT, crevasseTwoCantilevers, ut } from './valley-play.ts';

beforeAll(() => initPhysics());

const T = roadT(CREVASSE.u);
const NEAR = CREVASSE.u + 0.8 * Math.sin(0.07 * T) - CREVASSE.hw;

interface Row {
    nails: number;
    out: number;
    /** The biggest rise of the walker's feet in one tick on the way onto it (m): the step met. */
    step: number;
    on: boolean;
    held: boolean;
    lost: number;
}

/** The near cantilever built alone by input (the builder starting `du` m along the road from the stage start), then the bucket walked onto it. */
function buildAndWalk(du: number): Row {
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = 5;
    const st = VALLEY_STAGES[5].start;
    const sw = routeToWorld(routeU(st.x, st.z) + du, routeT(st.x, st.z));
    s.placePlayer(sw.x, sw.z, st.yaw);
    const pl = new Player(s);
    pl.yaw = st.yaw;
    pl.step({}, 20);
    const beam = s.entities.find((e) => e.name === 'beam-9')!;
    const body = s.physics.bodies.get(beam.id)!.body;
    const bp = body.translation();
    const bu = routeU(bp.x, bp.z);
    const end = routeT(bp.x, bp.z) - BEAM_HALF.x;
    const w0 = routeToWorld(bu, end - 0.7);
    expect(pl.walkTo(w0.x, w0.z, 0.12, 3000, 1), 'to the beam pile').toBe(true);
    pl.step({}, 20);
    const g = routeToWorld(bu, end + 1.0);
    pl.lookAt(g.x, bp.y, g.z, 20);
    pl.step({ grab: true });
    expect(s.physics.heldIdOf(0), 'took the beam').toBe(beam.id);
    for (let i = 0; i < 40; i++) {
        pl.pitch += (-0.25 - pl.pitch) / 10;
        pl.step();
    }
    const y0 = pl.yaw;
    const d = Math.atan2(Math.sin(ROUTE_YAW - y0), Math.cos(ROUTE_YAW - y0));
    for (let i = 1; i <= 120; i++) {
        pl.yaw = y0 + (d * i) / 120;
        pl.step();
    }
    const v = { x: 0, y: 0, z: 0 };
    const ends = () => {
        const p = body.translation();
        quatRotate(body.rotation(), BEAM_HALF.x, 0, 0, v);
        const a = { u: routeU(p.x + v.x, p.z + v.z), y: p.y + v.y };
        const b = { u: routeU(p.x - v.x, p.z - v.z), y: p.y - v.y };
        const [lo, hi] = a.u < b.u ? [a, b] : [b, a];
        return { lo, hi, t: routeT(p.x, p.z) };
    };
    const w1 = routeToWorld(NEAR - 4, T);
    pl.walkTo(w1.x, w1.z, 0.15, 3000, 0.6);
    pl.yaw = ROUTE_YAW;
    for (let k = 0; k < 1500 && ends().hi.u < NEAR + 2.6; k++)
        pl.step({ moveZ: 0.6, moveX: -Math.max(-0.2, Math.min(0.2, (ends().t - T) * 2)) });
    pl.step({}, 30);
    for (let k = 0; k < 80 && pl.pitch > -1.3; k++) {
        pl.pitch -= 0.03;
        pl.step({}, 3);
    }
    pl.step({}, 30);
    const nails = () => s.joints.graph.nailCount;
    for (let k = 0; k < 8 && nails() < 3; k++) {
        const p = routeToWorld(NEAR - 0.5 - 0.09 * (k >> 1), T + (k % 2 ? 0.05 : -0.05));
        const a = aim(
            { x: s.player.x, y: s.player.y + EYE_HEIGHT, z: s.player.z },
            { x: p.x, y: body.translation().y + BEAM_HALF.z, z: p.z }
        );
        pl.yaw = a.yaw;
        pl.pitch = a.pitch;
        pl.step({ action: ACTION_NAIL });
    }
    for (let k = 0; k < 180; k++) s.step(neutralCommand(s.tick + 1));
    const E = ends();
    // back 4.1 m short of the beam's back end (round the side, off its line), then the bucket
    const side = routeToWorld(E.lo.u - 4.1, E.t + 1.0);
    expect(pl.walkTo(side.x, side.z, 0.15, 3000, 1), 'walked back').toBe(true);
    const back = routeToWorld(E.lo.u - 4.1, E.t);
    expect(pl.walkTo(back.x, back.z, 0.1, 3000, 0.5), 'onto its line').toBe(true);
    pl.yaw = ROUTE_YAW;
    pl.pitch = 0;
    pl.step({}, 20);
    const bw = routeToWorld(E.lo.u - 3, E.t);
    s.physics.place(s.bucket.id, pose(bw.x, valleyHeight(bw.x, bw.z) + 0.05, bw.z));
    s.water.water.reset(WATER.capacity);
    pl.step({}, 30);
    expect(pl.grabBucket(), 'picked up the bucket').toBe(true);
    const ahead = routeToWorld(E.lo.u + 4, E.t);
    pl.lookAt(ahead.x, s.player.y + EYE_HEIGHT, ahead.z, 30);
    pl.step({}, 60);
    const v0 = s.water.volume;
    const top = E.lo.y + BEAM_HALF.z;
    let step = 0;
    let on = false;
    for (let k = 0; k < 900 && routeU(s.player.x, s.player.z) < E.lo.u + 1.6; k++) {
        const y = s.player.y;
        pl.yaw = ROUTE_YAW;
        pl.step({ moveZ: 0.5, moveX: -Math.max(-0.3, Math.min(0.3, (routeT(s.player.x, s.player.z) - E.t) * 3)) });
        step = Math.max(step, s.player.y - y);
        if (routeU(s.player.x, s.player.z) > E.lo.u + 0.4 && s.player.y > top - 0.05) on = true;
    }
    pl.step({}, 60);
    return {
        nails: nails(),
        out: E.hi.u - NEAR,
        step,
        on,
        held: s.physics.heldIdOf(0) === s.bucket.id,
        lost: v0 - s.water.volume
    };
}

describe('the step onto the crevasse cantilever, with the bucket (Epic 5)', () => {
    it(`a beaver alone builds it by input, then walks onto it slowly with the bucket (moveZ 0.5), from two builder starts`, () => {
        if (process.env.UE_CELL_CM !== '5') return; // (no voxels in it: the same at both cell sizes)
        const rows = [0, 0.5].map((du) => ({ du, r: buildAndWalk(du) }));
        console.log(
            'the crevasse cantilever, the bucket walked onto it:\n' +
                rows
                    .map(
                        ({ du, r }) =>
                            `  builder start +${du} m: ${r.nails} nails, ${r.out.toFixed(2)} m out; the step met ${r.step.toFixed(3)} m; ${r.on ? 'on it' : 'NOT on it'}, ${r.held ? 'holding the bucket' : 'without the bucket'}, ${r.lost.toFixed(2)} L lost`
                    )
                    .join('\n')
        );
        for (const { du, r } of rows) {
            expect(r.nails, `+${du}: nails`).toBe(3);
            expect(r.step, `+${du}: the step met is a step`).toBeGreaterThan(0.1);
            expect(r.step, `+${du}: under the bucket's limit`).toBeLessThanOrEqual(CHARACTER.stepHeightBucket);
            expect(r.on, `+${du}: on it`).toBe(true);
            expect(r.held, `+${du}: still holding the bucket`).toBe(true);
        }
    }, 900_000);
});

/**
 * D2 as built (the Conductor's ruling): two cantilevers meeting in the middle, built alone by input
 * (crevasseTwoCantilevers, Epic 10's route: beam-9 off the near rim, beam-10 carried round over the
 * crevasse's boulders and laid off the far rim, 4 nails spread in each), then the bucket carried over
 * at a walk. The strict guard: the joints read directly (creak events are rate-limited sim-wide), the
 * tips measured, each beam's nails into its own rim's stone, the litres lost on the crossing alone.
 * Setup, and said so: the bucket set down full on the beams' line 3 m short of the near rim.
 */
/** The tips meet within this (m; measured 0.056 to 0.059, a 5-6 cm gap, no overlap). */
const TIPS_APART = 0.1;
/** The step between their tops (m; measured 0.014 to 0.020). */
const TIPS_STEP = 0.05;
/** The most either tip sinks while the bucket goes over (m; measured 3.1 to 3.2 mm). */
const TIPS_SAG = 0.015;

interface TwoRow {
    nails: { near: number; far: number };
    /** Each beam's connections: [what it is nailed to, nails]. */
    joints: { near: [string, number][]; far: [string, number][] };
    /** The tips' u, their tops' heights before the crossing, and the most either sank during it (m). */
    tips: { near: number; far: number; nearY: number; farY: number; sag: number };
    over: boolean;
    held: boolean;
    lost: number;
    /** The highest raw utilization of either beam's joints on the crossing, and creaks or breaks there. */
    peak: number;
    creaked: boolean;
    breaks: number;
    carryTicks: number;
}

function twoCantilevers(du: number, speed: number): TwoRow {
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = 5;
    const st = VALLEY_STAGES[5].start;
    const sw = routeToWorld(routeU(st.x, st.z) + du, routeT(st.x, st.z));
    s.placePlayer(sw.x, sw.z, st.yaw);
    const pl = new Player(s);
    pl.yaw = st.yaw;
    pl.step({}, 20);
    const cv = crevasseTwoCantilevers(pl);
    const id = (n: string) => s.entities.find((e) => e.name === n)!.id;
    const b9 = id('beam-9');
    const b10 = id('beam-10');
    const name = (e: number) => (e === GROUND ? 'stone' : (s.entities.find((x) => x.id === e)?.name ?? String(e)));
    const joints = (b: number): [string, number][] =>
        [...s.joints.graph.connections()]
            .filter((c) => c.a === b || c.b === b)
            .map((c) => [name(c.a === b ? c.b : c.a), c.nails.length]);
    const conns = () =>
        [...s.joints.graph.connections()].filter((c) => [b9, b10].includes(c.a) || [b9, b10].includes(c.b));
    // a tip's top: the end of the beam nearer the crevasse's middle
    const mid = (CREVASSE_AT.near + CREVASSE_AT.far) / 2;
    const v = { x: 0, y: 0, z: 0 };
    const tipY = (b: number) => {
        const body = s.physics.bodies.get(b)!.body;
        const p = body.translation();
        quatRotate(body.rotation(), BEAM_HALF.x, 0, 0, v);
        const ends = [1, -1].map((k) => ({ u: routeU(p.x + k * v.x, p.z + k * v.z), y: p.y + k * v.y }));
        const e = Math.abs(ends[0].u - mid) < Math.abs(ends[1].u - mid) ? ends[0] : ends[1];
        return e.y + BEAM_HALF.z;
    };
    for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
    const y9 = tipY(b9);
    const y10 = tipY(b10);
    // onto the beams' line, 4 m short of the near rim, facing over; the bucket set down 1 m ahead
    const side = routeToWorld(CREVASSE_AT.near - 4, cv.t - 1.0);
    expect(pl.walkTo(side.x, side.z, 0.15, 3000, 1), 'to the near side').toBe(true);
    const back = routeToWorld(CREVASSE_AT.near - 4, cv.t);
    expect(pl.walkTo(back.x, back.z, 0.1, 3000, 0.5), 'onto the line').toBe(true);
    pl.yaw = ROUTE_YAW;
    pl.pitch = 0;
    pl.step({}, 20);
    const bw = routeToWorld(CREVASSE_AT.near - 3, cv.t);
    s.physics.place(s.bucket.id, pose(bw.x, valleyHeight(bw.x, bw.z) + 0.05, bw.z));
    s.water.water.reset(WATER.capacity);
    pl.step({}, 30);
    expect(pl.grabBucket(), 'picked up the bucket').toBe(true);
    const ahead = routeToWorld(CREVASSE_AT.far + 4, cv.t);
    pl.lookAt(ahead.x, s.player.y + EYE_HEIGHT, ahead.z, 30);
    pl.step({}, 60);
    // the crossing: from the near rim's edge less a step to the far rim and a stride on
    const v0 = s.water.volume;
    const breaks0 = s.events.filter((e) => e.kind === 'break').length;
    let peak = 0;
    let creaked = false;
    let sag = 0;
    for (let k = 0; k < 1500 && ut(s.player).u < CREVASSE_AT.far + 0.8; k++) {
        pl.yaw = ROUTE_YAW;
        pl.step({ moveZ: speed, moveX: -Math.max(-0.3, Math.min(0.3, (ut(s.player).t - cv.t) * 3)) });
        for (const c of conns()) {
            const h = s.joints.health.states.get(c.id);
            if (!h) continue;
            peak = Math.max(peak, h.raw);
            if (h.creaked >= 0) creaked = true;
        }
        sag = Math.max(sag, y9 - tipY(b9), y10 - tipY(b10));
    }
    const over = ut(s.player).u >= CREVASSE_AT.far + 0.8;
    const lost = v0 - s.water.volume;
    const breaks = s.events.filter((e) => e.kind === 'break').length - breaks0;
    return {
        nails: cv.nails,
        joints: { near: joints(b9), far: joints(b10) },
        tips: { near: cv.tips.near, far: cv.tips.far, nearY: y9, farY: y10, sag },
        over,
        held: s.physics.heldIdOf(0) === s.bucket.id,
        lost,
        peak,
        creaked,
        breaks,
        carryTicks: cv.carryTicks
    };
}

describe('D2 as built: two cantilevers meeting in the middle, by input, and the bucket over (Epic 5)', () => {
    it('built alone from two builder starts; the bucket carried over at moveZ 0.5 and 0.6: nails into each rim, the tips meet level, no creak or break, nothing spilt on the crossing', () => {
        const rows = [0, 0.5].flatMap((du) => [0.5, 0.6].map((speed) => ({ du, speed, r: twoCantilevers(du, speed) })));
        console.log(
            'D2, two cantilevers by input, the bucket over:\n' +
                rows
                    .map(
                        ({ du, speed, r }) =>
                            `  start +${du} m, moveZ ${speed}: nails ${r.nails.near}+${r.nails.far} (beam-9 ${JSON.stringify(r.joints.near)}, beam-10 ${JSON.stringify(r.joints.far)}); tips at u ${r.tips.near.toFixed(2)}/${r.tips.far.toFixed(2)} (${(r.tips.far - r.tips.near).toFixed(3)} m apart), tops ${r.tips.nearY.toFixed(3)}/${r.tips.farY.toFixed(3)} (${(r.tips.farY - r.tips.nearY).toFixed(3)} m step), sank ${(r.tips.sag * 1000).toFixed(1)} mm; ${r.over ? 'over' : 'NOT over'}, ${r.held ? 'holding the bucket' : 'without it'}, ${r.lost.toFixed(2)} L lost on the crossing; peak ${r.peak.toFixed(3)}, ${r.creaked ? 'CREAKED' : 'no creak'}, breaks ${r.breaks}; beam-10 round and laid in ${r.carryTicks} ticks`
                    )
                    .join('\n')
        );
        for (const { du, speed, r } of rows) {
            const at = `start +${du}, moveZ ${speed}`;
            expect(r.nails, `${at}: nails`).toEqual({ near: 4, far: 4 });
            // each beam nailed into its own rim's stone, 4 nails, and not to the other beam
            expect(r.joints.near, `${at}: beam-9's joints`).toEqual([['stone', 4]]);
            expect(r.joints.far, `${at}: beam-10's joints`).toEqual([['stone', 4]]);
            expect(Math.abs(r.tips.far - r.tips.near), `${at}: the tips meet`).toBeLessThan(TIPS_APART);
            expect(Math.abs(r.tips.farY - r.tips.nearY), `${at}: level where they meet`).toBeLessThan(TIPS_STEP);
            expect(r.tips.sag, `${at}: the tips barely sink under the bucket`).toBeLessThan(TIPS_SAG);
            expect(r.over, `${at}: over`).toBe(true);
            expect(r.held, `${at}: still holding the bucket`).toBe(true);
            expect(r.lost, `${at}: nothing spilt on the crossing`).toBeLessThan(0.1);
            expect(r.breaks, `${at}: nothing broke`).toBe(0);
            expect(r.creaked, `${at}: no joint creaked`).toBe(false);
            expect(r.peak, `${at}: under the creak threshold`).toBeLessThan(BREAK.creak);
        }
    }, 1_800_000);
});
