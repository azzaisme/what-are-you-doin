/**
 * The ravine's designed rope bridge (Epic 11, #176; ADR 0016), laid as set-up for tests that cross
 * it, from the ravine's pile (four beams, thirteen planks): see ravineBridge. Built on props, which
 * are then taken away.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { expect } from 'vitest';

import { BEAM_HALF, PLANK_HALF } from '../../src/assets/props.ts';
import { RAVINE, ROUTE_YAW, routeT, routeToWorld, routeU, valleyHeight } from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { knotEnd } from '../../src/sim/joints/rope.ts';
import { EXTRA_BEAMS, SAWN_PLANK0 } from '../../src/sim/lab-entities.ts';
import type { LabSim } from '../../src/sim/lab-sim.ts';
import { PLAYER_ROPE } from '../../src/sim/rope-tool.ts';
import { pose, quatFromYawPitchRoll, quatMul, quatRotate } from '../../src/voxels/math.ts';
import type { Vec3 } from '../../src/voxels/math.ts';

import { FLAT_ALONG_Z, hammerAt } from './bridge-helpers.ts';
import { ALONG_U } from './crossing-helpers.ts';

/** Ground height at a route-frame point. */
const hAt = (u: number, t: number): number => {
    const w = routeToWorld(u, t);
    return valleyHeight(w.x, w.z);
};

/** A plank laid flat across the route (its long axis along t). */
const ACROSS_U = quatMul(quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, 0, 0), FLAT_ALONG_Z);

export const NEAR_RIM = RAVINE.u - RAVINE.hw;
export const FAR_RIM = RAVINE.u + RAVINE.hw;

/** How far each rim's cantilever reaches out over the gap (m), and the nails at its back end. */
export const CANTILEVER_OUT = 1.6;
const CANTILEVER_NAILS = 3;
/** The hung chain: segment kinds and lengths, lapped with both cantilevers' tips (LAP). */
const SEGMENTS = [
    { kind: 'beam', length: 3.2 },
    { kind: 'plank', length: 2.4 },
    { kind: 'plank', length: 2.4 },
    { kind: 'plank', length: 2.4 },
    { kind: 'beam', length: 3.2 }
] as const;
const CHAIN = SEGMENTS.reduce((l, sg) => l + sg.length, 0);
/**
 * The chain laps this far past each cantilever's tip: under the near one's (held up against it by
 * its hangers) and over the far one's, so walking the bucket over, each is a step down.
 */
const LAP = (CHAIN - (FAR_RIM - NEAR_RIM - 2 * CANTILEVER_OUT)) / 2;
const START = NEAR_RIM + CANTILEVER_OUT - LAP;
/** Where segment k starts, from START. */
const seg0 = (k: number) => SEGMENTS.slice(0, k).reduce((l, sg) => l + sg.length, 0);
/** A cross plank this far in from the end of its segment (its own half-width: flush). */
const CROSS_IN = PLANK_HALF.y;
/** How much higher the chain is built in its middle than it will settle (m). */
export const CAMBER = 0.75;
/** The main cables' design sag (m) between the rocks. */
export const CABLE_SAG = 1.8;

export interface RavineBridge {
    /** The cantilevers', the hung segments' and the cross planks' entity ids. */
    cantilevers: number[];
    segments: number[];
    cross: number[];
    /** Nails driven, ropes tied (player ropes), knots. */
    nails: number;
    ropes: number;
    knots: number;
    /** The main cables' ropes (every segment of both). */
    cables: number[];
    /** The deck's line (route t) and its ends (route u). */
    t: number;
    from: number;
    to: number;
}

/**
 * Lays the designed bridge (set-up):
 * - a nailed cantilever from each rim (a beam, 3 nails at its back end, CANTILEVER_OUT over the gap,
 *   as the crevasse's), so the deck meets each rim flat;
 * - the hung chain between them: five segments end to end, its ends lapped onto the cantilevers'
 *   tips on a cross plank, each internal joint over a pair of cross planks (one under each segment's
 *   end, nailed to it: outriggers, since a deck hung from a single 0.2 m piece rolls over under a
 *   standing beaver, and an end lying loose on a cantilever's 0.2 m tip rolls off it);
 * - two main cables slung between the rock pillars, CABLE_SAG of sag, knotted over each internal
 *   joint, the cross planks' tips tied to the knots over them.
 * `ropes: false` lays the same timber with no ropes (a control: timber alone). `nailChain` also
 * nails the chain's ends to the cantilevers' tips: a closed loop through the timber (the deck fixed
 * at both rims), for the stress meter's reading (Epic 5).
 */
export function ravineBridge(s: LabSim, opts: { ropes?: boolean; nailChain?: boolean } = {}): RavineBridge {
    const t = RAVINE.line;
    const id = (name: string) => s.entities.find((e) => e.name === name)!.id;
    const top0 = hAt(NEAR_RIM - 0.6, t);
    const top1 = hAt(FAR_RIM + 0.6, t);
    const nails0 = s.joints.graph.nailCount;
    // the cantilevers: the first and last of the pile's beams
    const cantilevers = [`beam-${EXTRA_BEAMS}`, `beam-${EXTRA_BEAMS + 3}`];
    // (nailed from 0.3 m back: the rim's edge is rounded off over its last 0.1 m)
    const tips = [
        rimCantilever(s, cantilevers[0], NEAR_RIM, 1, t, 0.3),
        rimCantilever(s, cantilevers[1], FAR_RIM, -1, t, 0.3)
    ];
    // the chain's underside: its ends lie on the cantilevers' tops (the far one slopes up the
    // mountain road's climb), straight between
    const e0 = START + 0.01;
    const e1 = START + CHAIN - 0.01;
    // (under the near cantilever's tip: its underside two beams' depths below the cantilever's top;
    // on the far one's)
    const c0 = tips[0](NEAR_RIM + CANTILEVER_OUT - 0.05) - 4 * BEAM_HALF.z - 0.005;
    const c1 = tips[1](FAR_RIM - CANTILEVER_OUT + 0.05) + 0.005;
    void top0;
    void top1;
    // built cambered (higher in the middle by about what the cables' stretch will let it down
    // once it is let go of: the ropes are tied tight to it there), so it settles near level with
    // the rims and its ends lie flat on the cantilevers
    const under = (u: number) => {
        const f = Math.max(0, Math.min(1, (u - e0) / (e1 - e0)));
        return c0 + (c1 - c0) * f + 4 * CAMBER * f * (1 - f);
    };
    const segIds: number[] = [];
    const crossIds: number[] = [];
    const crossU: number[] = [];
    const crossSeg: number[] = [];
    const joints: number[] = [];
    const props: RAPIER.Collider[] = [];
    let beams = 1;
    let planks = 0;
    let crossN = 3;
    SEGMENTS.forEach((sg, k) => {
        const a = START + seg0(k) + 0.01;
        const b = START + seg0(k) + sg.length - 0.01;
        // a cross plank under each end (at the chain's own ends, which lap the cantilevers' tips,
        // just past the tips instead: hung all the same, so they can't roll off the 0.2 m beams)
        const tipGap = 0.05 + PLANK_HALF.y;
        for (const cu of [
            k === 0 ? NEAR_RIM + CANTILEVER_OUT + tipGap : a + CROSS_IN,
            k === SEGMENTS.length - 1 ? FAR_RIM - CANTILEVER_OUT - tipGap : b - CROSS_IN
        ]) {
            const cid = id(`extra-plank-${SAWN_PLANK0 + crossN++}`);
            const w = routeToWorld(cu, t);
            s.physics.place(cid, pose(w.x, under(cu) - PLANK_HALF.z, w.z, ACROSS_U));
            crossIds.push(cid);
            crossU.push(cu);
            crossSeg.push(k);
            // (propped while it is built, except where a cantilever carries it: a prop there would
            // stand through the cantilever)
            if (cu > NEAR_RIM + CANTILEVER_OUT && cu < FAR_RIM - CANTILEVER_OUT)
                props.push(
                    s.physics.addStatic(
                        // (thin: its corners, square to the world, stay off the cantilever's tip)
                        RAPIER.ColliderDesc.cuboid(0.06, 1.5, 0.06).setTranslation(
                            w.x,
                            under(cu) - 2 * PLANK_HALF.z - 1.5 - 0.002,
                            w.z
                        )
                    )
                );
        }
        const half = sg.kind === 'beam' ? BEAM_HALF.z : PLANK_HALF.z;
        const name = sg.kind === 'beam' ? `beam-${EXTRA_BEAMS + beams++}` : `extra-plank-${SAWN_PLANK0 + planks++}`;
        const sid = id(name);
        const mid = (a + b) / 2;
        const w = routeToWorld(mid, t);
        s.physics.place(sid, pose(w.x, under(mid) + half + 0.005, w.z, ALONG_U));
        segIds.push(sid);
        if (k < SEGMENTS.length - 1) joints.push(START + seg0(k + 1));
        else joints.push(FAR_RIM - CANTILEVER_OUT - 0.05 - PLANK_HALF.y);
        if (k === 0) joints.unshift(NEAR_RIM + CANTILEVER_OUT + 0.05 + PLANK_HALF.y);
    });
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    // each segment nailed down into its cross planks, four to a joint (two by two in the 0.2 m
    // square where they cross: with two, a plank segment's joint gave way under a beaver)
    crossU.forEach((cu, i) => {
        const sg = SEGMENTS[crossSeg[i]];
        const top = sg.kind === 'beam' ? 2 * BEAM_HALF.z : 2 * PLANK_HALF.z;
        for (const du of [-0.04, 0.04])
            for (const dt of [-0.05, 0.05]) {
                const w = routeToWorld(cu + du, t + dt);
                hammerAt(s.joints, { x: w.x, y: under(cu) + top, z: w.z }, s.tick);
            }
    });
    if (opts.nailChain)
        for (const cu of [START + 0.12, START + 0.25, START + CHAIN - 0.12, START + CHAIN - 0.25]) {
            const w = routeToWorld(cu, t);
            hammerAt(s.joints, { x: w.x, y: under(cu) + 2 * BEAM_HALF.z, z: w.z }, s.tick);
        }
    const nails = s.joints.graph.nailCount - nails0;
    const ropes0 = [...s.ropes.ropes()].filter((r) => r.owner === PLAYER_ROPE).length;
    const cables: number[] = [];
    if (opts.ropes !== false) {
        const R = RAVINE.rocks;
        const a0 = NEAR_RIM - R.back + R.r;
        const a1 = FAR_RIM + R.back - R.r;
        for (const side of [-1, 1]) {
            const ct = t + side * R.half;
            const p0 = routeToWorld(a0, ct);
            const p1 = routeToWorld(a1, ct);
            const y0 = hAt(NEAR_RIM - R.back, ct) + R.top - 0.25;
            const y1 = hAt(FAR_RIM + R.back, ct) + R.top - 0.25;
            const L = a1 - a0;
            const at = (cu: number) => {
                const f = (cu - a0) / L;
                const w = routeToWorld(cu, ct);
                return { x: w.x, y: y0 + (y1 - y0) * f - 4 * CABLE_SAG * f * (1 - f), z: w.z };
            };
            const pts = [{ x: p0.x, y: y0, z: p0.z }, ...joints.map(at), { x: p1.x, y: y1, z: p1.z }];
            const seg = (i: number) =>
                Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y, pts[i + 1].z - pts[i].z);
            let len = 0;
            for (let i = 0; i + 1 < pts.length; i++) len += seg(i);
            let rest = s.ropes.tie(GROUND, pts[0], GROUND, pts[pts.length - 1], len, PLAYER_ROPE);
            cables.push(rest);
            for (let j = 0; j < joints.length; j++) {
                const k = s.ropes.tieOnto(rest, seg(j) / s.ropes.get(rest)!.length);
                if (k < 0) throw new Error('the ravine bridge: out of knots');
                s.ropes.knot(k)!.p = { ...pts[j + 1] };
                rest = [...s.ropes.ropes()].find((r) => r.a === knotEnd(k))!.id;
                cables.push(rest);
                // the cross planks either side of this joint hang from the knot, from their tips on
                // this side
                crossIds.forEach((cid, i) => {
                    if (Math.abs(crossU[i] - joints[j]) > 0.4) return;
                    s.ropes.tie(cid, tipOn(s, cid, ct), knotEnd(k), { x: 0, y: 0, z: 0 }, undefined, PLAYER_ROPE);
                });
            }
        }
    }
    for (const p of props) s.physics.world.removeCollider(p, true);
    for (let k = 0; k < 240; k++) s.step(neutralCommand(s.tick + 1));
    return {
        cantilevers: cantilevers.map(id),
        segments: segIds,
        cross: crossIds,
        nails,
        ropes: [...s.ropes.ropes()].filter((r) => r.owner === PLAYER_ROPE).length - ropes0,
        knots: s.ropes.knotCount,
        cables,
        t,
        from: NEAR_RIM - (2 * BEAM_HALF.x - CANTILEVER_OUT),
        to: FAR_RIM + (2 * BEAM_HALF.x - CANTILEVER_OUT)
    };
}

/**
 * A nailed cantilever from a rim (as crossing-helpers' `cantilever`, laid along the rim's slope:
 * past the far rim the mountain road climbs): `name`'s beam along the route at t from the rim whose
 * edge is at u `edge` (dir +1 reaching towards +u), CANTILEVER_OUT over the gap, its back end on the
 * rock; propped at its tip while CANTILEVER_NAILS go through its back end (pairs 10 cm across, 9 cm
 * along, from `nailFrom` behind the edge). Returns its top's height along it (as it settled).
 */
function rimCantilever(
    s: LabSim,
    name: string,
    edge: number,
    dir: 1 | -1,
    t: number,
    nailFrom: number
): (u: number) => number {
    const e = s.entities.find((x) => x.name === name)!;
    const back = edge - dir * (2 * BEAM_HALF.x - CANTILEVER_OUT);
    const tip = edge + dir * CANTILEVER_OUT;
    const gEdge = hAt(edge - dir * 0.15, t);
    const gBack = hAt(back + dir * 0.1, t);
    const slope = (gBack - gEdge) / (back + dir * 0.1 - (edge - dir * 0.15));
    const under = (u: number) => gEdge + slope * (u - (edge - dir * 0.15));
    const pitch = Math.atan(slope);
    const mid = (back + tip) / 2;
    const w = routeToWorld(mid, t);
    s.physics.place(
        e.id,
        pose(
            w.x,
            under(mid) + BEAM_HALF.z / Math.cos(pitch) + 0.02,
            w.z,
            quatMul(quatFromYawPitchRoll(ROUTE_YAW, pitch, 0), FLAT_ALONG_Z)
        )
    );
    const pu = tip - dir * 0.3;
    const pw = routeToWorld(pu, t);
    const prop = s.physics.addStatic(
        RAPIER.ColliderDesc.cuboid(0.15, 0.5, 0.15).setTranslation(pw.x, under(pu) - 0.5 + 0.005, pw.z)
    );
    for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
    // its top where it settled (it lies on the ground's collision cells, a little off the plan)
    const bp = s.physics.bodies.get(e.id)!.body.translation();
    const bu = routeU(bp.x, bp.z);
    const top = (u: number) => bp.y + slope * (u - bu) + BEAM_HALF.z / Math.cos(pitch);
    let got = 0;
    // pairs along its back end from `nailFrom` behind the edge, where it bears on the rock (a
    // blow where it does not is refused: the gap)
    for (let k = 0; k < 28 && got < CANTILEVER_NAILS; k++) {
        const u = edge - dir * (nailFrom + 0.09 * (k >> 1));
        const p = routeToWorld(u, t + (k % 2 ? 0.05 : -0.05));
        const before = s.joints.graph.nailCount;
        hammerAt(s.joints, { x: p.x, y: top(u), z: p.z }, s.tick);
        if (s.joints.graph.nailCount > before) got++;
    }
    expect(got, `${name}: nails into the rim`).toBe(CANTILEVER_NAILS);
    s.physics.world.removeCollider(prop, true);
    return top;
}

/** The tip of cross plank `id` on the side of route t `ct` (its local point, 0.1 m in from the end). */
function tipOn(s: LabSim, id: number, ct: number): Vec3 {
    const b = s.physics.bodies.get(id)!.body;
    const c = b.translation();
    const q = b.rotation();
    const out = { x: 0, y: 0, z: 0 };
    for (const x of [1.1, -1.1]) {
        quatRotate(q, x, 0, 0, out);
        const t = routeT(c.x + out.x, c.z + out.z);
        if (Math.sign(t - routeT(c.x, c.z)) === Math.sign(ct - RAVINE.line)) return { x, y: 0, z: 0 };
    }
    return { x: 1.1, y: 0, z: 0 };
}

/** The deck's height under route point u (its segments' tops), from the segment over it (or NaN). */
export function deckTopAt(s: LabSim, br: RavineBridge, u: number): number {
    let best = NaN;
    for (const id of br.segments) {
        const p = s.physics.bodies.get(id)!.body.translation();
        const du = routeU(p.x, p.z);
        if (Math.abs(du - u) < 1.6) best = Number.isNaN(best) ? p.y : Math.max(best, p.y);
    }
    return best;
}

/**
 * A walking lane (route t at u) that keeps to the ravine bridge's straight line over the ravine and
 * a metre and a half either side of it (the road starts to bend at u 140, the bridge does not).
 */
export function ravineLane(lane: (u: number) => number): (u: number) => number {
    return (u) => (u > NEAR_RIM - 1.5 && u < FAR_RIM + 1.5 ? RAVINE.line : lane(u));
}

/**
 * Where the bridge's walking line is at u (route t), as a player sees it: the line of the deck piece
 * there (a cantilever or a segment, as it lies now: a hung deck gives a little under a walker), or
 * the bridge's line off it.
 */
export function deckLineAt(s: LabSim, br: RavineBridge, u: number): number {
    for (const id of [...br.cantilevers, ...br.segments]) {
        const b = s.physics.bodies.get(id)!.body;
        const c = b.translation();
        const out = { x: 0, y: 0, z: 0 };
        quatRotate(b.rotation(), 1, 0, 0, out);
        const du = routeU(c.x + out.x, c.z + out.z) - routeU(c.x, c.z);
        const dt = routeT(c.x + out.x, c.z + out.z) - routeT(c.x, c.z);
        const cu = routeU(c.x, c.z);
        const half = s.entities.find((e) => e.id === id)!.name.startsWith('beam') ? BEAM_HALF.x : PLANK_HALF.x;
        const f = (u - cu) / (du || 1e-9);
        if (Math.abs(u - cu) <= half * Math.abs(du)) return routeT(c.x, c.z) + dt * f;
    }
    return br.t;
}
