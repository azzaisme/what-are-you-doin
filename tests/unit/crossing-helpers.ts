/** Shared set-ups for the Valley's crossings on foot (Epic 5, #54): a nailed cantilever from a rim. */
import RAPIER from '@dimforge/rapier3d-compat';

import { BEAM_HALF } from '../../src/assets/props.ts';
import { ROUTE_YAW, routeToWorld } from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import type { LabSim } from '../../src/sim/lab-sim.ts';
import { pose, quatFromYawPitchRoll, quatMul } from '../../src/voxels/math.ts';

import { FLAT_ALONG_Z, hammerAt } from './bridge-helpers.ts';

/** A beam laid flat along the route (its long axis along u). */
export const ALONG_U = quatMul(quatFromYawPitchRoll(ROUTE_YAW, 0, 0), FLAT_ALONG_Z);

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
