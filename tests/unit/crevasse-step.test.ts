/**
 * The step onto the crevasse's near cantilever, with the bucket (Epic 5, the step-up ruling): a
 * beaver alone builds the near cantilever by input, fetches the bucket and walks onto it slowly
 * (moveZ 0.5). The step it meets is the cantilever's back end over the rim: measured as the biggest
 * rise of its feet in one tick (0.175 or 0.204 m as Epic 10 measured it, by which lip row the beam
 * pivots on), under the bucket's 0.26 m.
 *
 * By input, all of it: from the stage-5 start (past the ravine, #176), beam-9 taken 1.0 m in from its road-side end,
 * turned up the road, carried along the crossing's line until its tip is 2.6 m past the near edge,
 * lowered to pitch -1.30 while held, nailed 3 times 0.5 to 0.68 m behind the edge (the first blow
 * lets go of it). Setup, and said so: the bucket set down full 1.1 m ahead of the beaver, once it
 * has walked back 4.1 m short of the beam's back end.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF } from '../../src/assets/props.ts';
import {
    CREVASSE,
    RAVINE,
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
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { CHARACTER, initPhysics } from '../../src/sim/physics/world.ts';
import { WATER } from '../../src/sim/water.ts';
import { pose, quatRotate } from '../../src/voxels/math.ts';

import { aim } from './bridge-helpers.ts';
import { Player } from './play.ts';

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
    // (past the ravine, #176: the stage now starts short of it, and its rope bridge is another
    // row's; the builder starts on the road 3 m past its far rim)
    const u0 = RAVINE.u + RAVINE.hw + 3 + du;
    const sw = routeToWorld(u0, roadT(u0));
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
