/** Shared set-ups for the Valley's crossings on foot (Epic 5, #54): a nailed cantilever from a rim. */
import RAPIER from '@dimforge/rapier3d-compat';

import { BEAM_HALF, PLANK_HALF } from '../../src/assets/props.ts';
import { CULVERT_T, DITCH, ROUTE_YAW, culvertSeats, ditchU, routeToWorld, routeU } from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { CULVERT_PLANK0 } from '../../src/sim/lab-entities.ts';
import type { LabSim } from '../../src/sim/lab-sim.ts';
import { pose, quatFromYawPitchRoll, quatMul } from '../../src/voxels/math.ts';

import { FLAT_ALONG_Z, hammerAt } from './bridge-helpers.ts';

/** A beam laid flat along the route (its long axis along u). */
export const ALONG_U = quatMul(quatFromYawPitchRoll(ROUTE_YAW, 0, 0), FLAT_ALONG_Z);
/** A plank laid flat across the route (its long axis along t). */
const ACROSS_U = quatMul(quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, 0, 0), FLAT_ALONG_Z);

/**
 * Setup: the culvert's ute deck (D1) laid loose, as culvert.test lays it: `beams` on the headwall
 * seats either side of the road's line, then `planks` of the log dump's planks close boarded across
 * them from one end to the other. Returns the deck's top over the culvert's middle.
 */
export function culvertDeck(s: LabSim, planks = 15, beams = ['beam-2', 'beam-3']): number {
    const cu = ditchU(CULVERT_T);
    const top = Math.max(...culvertSeats().map((q) => q.top));
    const ids = beams.map((n) => s.entities.find((e) => e.name === n)!.id);
    [-1, 1].forEach((side, i) => {
        const w = routeToWorld(cu, CULVERT_T + side * (DITCH.seat.inner + BEAM_HALF.y));
        s.physics.place(ids[i], pose(w.x, top + BEAM_HALF.z + 0.03, w.z, ALONG_U));
    });
    for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
    const beamY = (along: number) =>
        Math.max(
            ...ids.map((id) => {
                const p = s.physics.bodies.get(id)!.body.translation();
                return p.y + (along - (routeU(p.x, p.z) - cu)) * 0.1;
            })
        );
    for (let i = 0; i < planks; i++) {
        const a = -BEAM_HALF.x + PLANK_HALF.y + (i * (2 * BEAM_HALF.x - 2 * PLANK_HALF.y)) / (planks - 1);
        const w = routeToWorld(cu + a, CULVERT_T);
        const id = s.entities.find((e) => e.name === `extra-plank-${CULVERT_PLANK0 + i}`)!.id;
        s.physics.place(id, pose(w.x, beamY(a) + BEAM_HALF.z + PLANK_HALF.z + 0.02, w.z, ACROSS_U));
    }
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    return beamY(0) + BEAM_HALF.z + 2 * PLANK_HALF.z;
}

const nailCount = (s: LabSim) => [...s.joints.graph.connections()].reduce((n, c) => n + c.nails.length, 0);

/**
 * Setup: a cantilever, `name`'s beam laid along the route at t, from the rim whose edge is at u
 * `edge` (dir +1: it reaches towards +u), `out` metres over the gap, resting on `top`; a prop under
 * its tip while it settles and `nails` nails go through its back end into the rock (pairs 10 cm
 * across, 9 cm along, from 10 cm behind the edge), then the prop is taken away. Returns the nails
 * that went in.
 */
export function cantilever(
    s: LabSim,
    name: string,
    edge: number,
    dir: number,
    out: number,
    t: number,
    top: number,
    nails: number,
    /** How far behind the edge the first nail goes (they go on back from there, 9 cm apart). */
    nailFrom = 0.1
): number {
    const e = s.entities.find((x) => x.name === name)!;
    const c = routeToWorld(edge + dir * (out - BEAM_HALF.x), t);
    s.physics.place(e.id, pose(c.x, top + BEAM_HALF.z + 0.02, c.z, ALONG_U));
    const tip = routeToWorld(edge + dir * (out - 0.3), t);
    const prop = s.physics.addStatic(
        RAPIER.ColliderDesc.cuboid(0.15, 0.5, 0.15).setTranslation(tip.x, top - 0.5 + 0.005, tip.z)
    );
    for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
    const y = s.physics.bodies.get(e.id)!.body.translation().y;
    let got = 0;
    for (let k = 0; k < 16 && got < nails; k++) {
        const p = routeToWorld(edge - dir * (nailFrom + 0.09 * (k >> 1)), t + (k % 2 ? 0.05 : -0.05));
        const before = nailCount(s);
        hammerAt(s.joints, { x: p.x, y: y + BEAM_HALF.z, z: p.z }, s.tick);
        if (nailCount(s) > before) got++;
    }
    s.physics.world.removeCollider(prop, true);
    return got;
}
