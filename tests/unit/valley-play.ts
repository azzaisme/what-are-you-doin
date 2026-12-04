/**
 * Valley set-up shared by tests that play its crossings: where a crossing's gaps are along the road,
 * and the bridge (two beams side by side over each gap) placed over them.
 */

import { expect } from 'vitest';

import { BEAM_HALF } from '../../src/assets/props.ts';
import {
    CREVASSE,
    DITCH,
    GORGE,
    ROUTE_YAW,
    WALL,
    culvertSeats,
    ditchU,
    roadT,
    routeToWorld,
    routeU,
    valleyHeight,
    valleyLevel
} from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import type { LabSim } from '../../src/sim/lab-sim.ts';
import { pose, quatFromYawPitchRoll } from '../../src/voxels/math.ts';

import { ALONG_U, cantilever } from './crossing-helpers.ts';
import type { Player } from './play.ts';

/** Ground height at a route-frame point. */
export const hAt = (u: number, t: number): number => {
    const w = routeToWorld(u, t);
    return valleyHeight(w.x, w.z);
};

/**
 * The gaps along the road at a crossing: runs of ground well below its rims (the crevasse's bed is
 * at the fall line itself, so "below the fall line" would miss its edges).
 */
export function gapsAt(cu: number): [number, number][] {
    const t = roadT(cu);
    const rims = Math.min(hAt(cu - 6, t), hAt(cu + 6, t));
    const gaps: [number, number][] = [];
    let start = NaN;
    for (let u = cu - 6; u <= cu + 6; u += 0.02) {
        const low = hAt(u, t) < Math.min(rims, valleyLevel.rules!.fallY + 1) - 0.5;
        if (low && Number.isNaN(start)) start = u;
        if (!low && !Number.isNaN(start)) {
            gaps.push([start, u]);
            start = NaN;
        }
    }
    if (cu === GORGE.u) {
        const [a, b] = gaps.pop()!;
        gaps.push([a, GORGE.u - GORGE.pierHalfU], [GORGE.u + GORGE.pierHalfU, b]);
    }
    return gaps;
}

/**
 * The culvert's foot crossing (#54): on the road it is wider than a beam, so its beams go on the
 * old headwalls at the road's right-hand edge (DITCH.seat), along the line from the near seat to
 * the far one. `lane(u)` is that line's t at u, `gap` the ditch along it (its banks' edges), `top`
 * the higher seat's top.
 */
export const CULVERT = (() => {
    const near = culvertSeats().find((q) => q.bank === -1 && q.side === 1)!;
    const far = culvertSeats().find((q) => q.bank === 1 && q.side === 1)!;
    const slope = (far.t - near.t) / (far.u - near.u);
    const lane = (u: number) => near.t + (u - near.u) * slope;
    let c = DITCH.u;
    for (let i = 0; i < 8; i++) c = ditchU(lane(c));
    return {
        lane,
        slope,
        mid: c,
        gap: [c - DITCH.hw, c + DITCH.hw] as const,
        top: Math.max(near.top, far.top),
        /** The headwalls' inner faces (u) and tops. */
        seats: { near: c - DITCH.seat.reach, nearTop: near.top, far: c + DITCH.seat.reach, farTop: far.top }
    };
})();

/**
 * Two beams side by side over each gap of a crossing, along the road (the bridge, placed). The
 * crossings reworked by #54 are built their own way: the culvert's beams side by side on its
 * right-hand headwalls (CULVERT); the crevasse a nailed cantilever from each rim (3 nails each,
 * tips meeting; set up as foot-crossings.test builds it).
 */
export function bridge(s: LabSim, cu: number, names: string[]): void {
    if (cu === GORGE.u) {
        // the gorge (#54): a beam across the pier, loose, 1.0 m out over each span, and a cantilever
        // from each rim to meet it, nailed 3 each at its back end (as foot-crossings.test builds it)
        const t = 0;
        const gu = GORGE.u + 1.2 * Math.sin(0.06 * t);
        const out = GORGE.hw - GORGE.pierHalfU - (BEAM_HALF.x - GORGE.pierHalfU);
        const pb = s.entities.find((e) => e.name === names[0])!;
        const pc = routeToWorld(gu, t);
        s.physics.place(pb.id, pose(pc.x, WALL.low + 0.1 + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
        const capTop = WALL.low + 0.12;
        expect(cantilever(s, names[1], gu - GORGE.hw, 1, out, t, capTop, 3, 0.55)).toBe(3);
        expect(cantilever(s, names[2], gu + GORGE.hw, -1, out, t, capTop, 3, 0.55)).toBe(3);
        for (let i = 0; i < 120; i++) s.step(neutralCommand(s.tick));
        return;
    }
    if (cu === CREVASSE.u) {
        const t = roadT(cu);
        const c = CREVASSE.u + 0.8 * Math.sin(0.07 * t);
        const top = hAt(c - CREVASSE.hw - 0.6, t);
        expect(cantilever(s, names[0], c - CREVASSE.hw, 1, CREVASSE.hw, t, top, 3)).toBe(3);
        expect(cantilever(s, names[1], c + CREVASSE.hw, -1, CREVASSE.hw, t, top, 3)).toBe(3);
        for (let i = 0; i < 120; i++) s.step(neutralCommand(s.tick));
        return;
    }
    if (cu === DITCH.u) {
        names.slice(0, 2).forEach((name, i) => {
            const dt = (i ? 0.11 : -0.11) * Math.hypot(1, CULVERT.slope);
            const w = routeToWorld(CULVERT.mid, CULVERT.lane(CULVERT.mid) + dt);
            const e = s.entities.find((x) => x.name === name)!;
            s.physics.place(e.id, {
                p: { x: w.x, y: CULVERT.top + 0.2, z: w.z },
                q: quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2 - Math.atan(CULVERT.slope), Math.PI / 2, 0)
            });
        });
        for (let i = 0; i < 120; i++) s.step(neutralCommand(s.tick));
        return;
    }
    const t = roadT(cu);
    let n = 0;
    for (const [a, b] of gapsAt(cu)) {
        const rim = Math.max(hAt(a - 0.3, t), hAt(b + 0.3, t));
        for (const dt of [-0.11, 0.11]) {
            const w = routeToWorld((a + b) / 2, t + dt);
            const name = names[n++];
            const e = s.entities.find((x) => x.name === name)!;
            s.physics.place(e.id, {
                p: { x: w.x, y: rim + 0.2, z: w.z },
                q: quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, Math.PI / 2, 0)
            });
        }
    }
    for (let i = 0; i < 120; i++) s.step(neutralCommand(s.tick));
}

/**
 * Walks up the road by input without stopping, steering at a point 2 m ahead on `lane` (the road's
 * middle line unless given), until past `to`. Returns the ticks taken, or -1 if it never got there.
 * On the mountain road's ice (#86) a beaver can't stop and wait without sliding back, so a walk over
 * it is one walk, not a stop at every metre.
 */
export function walkUpRoad(
    pl: Player,
    to: number,
    lane: (u: number) => number = roadT,
    cmd: Partial<PlayerCommand> = {},
    max = 60 * 120
): number {
    for (let n = 0; n < max; n++) {
        const u = routeU(pl.p.x, pl.p.z);
        if (u >= to) return n;
        const a = routeToWorld(u + 2, lane(u + 2));
        pl.yaw = Math.atan2(-(a.x - pl.p.x), -(a.z - pl.p.z));
        pl.step({ moveZ: 1, ...cmd });
    }
    return -1;
}
