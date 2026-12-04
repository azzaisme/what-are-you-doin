/**
 * The ravine's designed rope bridge (Epic 11, #176; ADR 0016), laid as set-up for tests that cross
 * it, from the ravine's pile (RAVINE_PILE): see ravineBridge. Built on props, which
 * are then taken away.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { expect } from 'vitest';

import { BEAM_HALF, PLANK_HALF } from '../../src/assets/props.ts';
import { RAVINE, ROUTE_YAW, ravinePlank, routeT, routeToWorld, routeU, valleyHeight } from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { ROPE, knotEnd } from '../../src/sim/joints/rope.ts';
import { EXTRA_BEAMS } from '../../src/sim/lab-entities.ts';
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
export const CANTILEVER_OUT = 1.2;
const CANTILEVER_NAILS = 3;
/** The walkway: two lines of planks side by side (route t either side of the bridge's line). */
export const LINES = [-PLANK_HALF.y - 0.005, PLANK_HALF.y + 0.005];
/** Planks end to end in each line. */
const LINE_PLANKS = 6;
const CHAIN = LINE_PLANKS * 2 * PLANK_HALF.x;
/**
 * The chain laps this far past each cantilever's tip: under the near one's (held up against it by
 * its hangers) and over the far one's, so walking the bucket over, each is a step down.
 */
const LAP = (CHAIN - (FAR_RIM - NEAR_RIM - 2 * CANTILEVER_OUT)) / 2;
const START = NEAR_RIM + CANTILEVER_OUT - LAP;
/** How much higher the chain is built in its middle than it will settle (m). */
export const CAMBER = Number(process.env.CAMBER ?? 0);
/** The main cables' design sag (m) between the rocks. */
export const CABLE_SAG = 1.8;

export interface RavineBridge {
    /** The cantilevers', the walkway planks' (line by line) and the cross planks' entity ids. */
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
 * Lays the designed bridge (set-up), from the ravine's pile:
 * - a nailed cantilever from each rim (a beam, 3 nails at its back end, CANTILEVER_OUT over the gap,
 *   as the crevasse's), so the deck meets each rim flat;
 * - the hung walkway between them, two planks wide (one line alone rolled and slid a few cm under a
 *   beaver walking it, and it walked off its 0.2 m: ADR 0016), its ends lapped with the
 *   cantilevers' tips: six planks end to end in each line, on seven cross planks (one under each
 *   joint, one just past each cantilever's tip); each plank nailed to its own cross plank, its far
 *   end bearing on the next (so the walkway's joints turn freely as it settles), each cross plank
 *   with its two planks 0.4 m wide, hung from its tips: it neither rolls nor slides off the line;
 * - two main cables slung between the rock pillars, CABLE_SAG of sag, knotted over each cross
 *   plank, its tips tied to the knots over them;
 * - built cambered (CAMBER higher in its middle), so it settles near level with the rims.
 * `lines: 1` lays the single-line walkway instead (the reported row). `ropes: false` lays the timber
 * with no ropes (a control: timber alone).
 */
export function ravineBridge(s: LabSim, opts: { ropes?: boolean; lines?: 1 | 2 } = {}): RavineBridge {
    const t = RAVINE.line;
    const lines = opts.lines === 1 ? [t] : LINES.map((d) => t + d);
    const id = (name: string) => s.entities.find((e) => e.name === name)!.id;
    const nails0 = s.joints.graph.nailCount;
    const cantilevers = [`beam-${EXTRA_BEAMS}`, `beam-${EXTRA_BEAMS + 3}`];
    // (nailed from 0.3 m back: the rim's edge is rounded off over its last 0.1 m)
    const tops = [
        rimCantilever(s, cantilevers[0], NEAR_RIM, 1, t, 0.3),
        rimCantilever(s, cantilevers[1], FAR_RIM, -1, t, 0.3)
    ];
    // the walkway's underside: under the near cantilever's tip (a plank's and a beam's depth below
    // its top), on the far one's (which slopes up the mountain road's climb), cambered between
    const e0 = START;
    const e1 = START + CHAIN;
    const c0 = tops[0](NEAR_RIM + CANTILEVER_OUT - 0.05) - 2 * BEAM_HALF.z - 2 * PLANK_HALF.z - 0.005;
    const c1 = tops[1](FAR_RIM - CANTILEVER_OUT + 0.05) + 0.005;
    // (cambered between the tips only: where it laps under the near one's, it must not rise into it)
    const tip0 = NEAR_RIM + CANTILEVER_OUT;
    const tip1 = FAR_RIM - CANTILEVER_OUT;
    const under = (u: number) => {
        const f = Math.max(0, Math.min(1, (u - e0) / (e1 - e0)));
        const g = Math.max(0, Math.min(1, (u - tip0) / (tip1 - tip0)));
        return c0 + (c1 - c0) * f + 4 * CAMBER * g * (1 - g);
    };
    // the bays: one plank per line in each, end to end; joints at bayU[k]
    const bayU = Array.from({ length: LINE_PLANKS + 1 }, (_, k) => START + k * 2 * PLANK_HALF.x);
    let pileN = 0;
    const nextPlank = () => id(ravinePlank(pileN++));
    const props: RAPIER.Collider[] = [];
    const prop = (u: number, t2: number, top: number) => {
        const w = routeToWorld(u, t2);
        props.push(
            s.physics.addStatic(RAPIER.ColliderDesc.cuboid(0.05, 1.5, 0.05).setTranslation(w.x, top - 1.5 - 0.002, w.z))
        );
    };
    const segIds: number[] = [];
    const crossIds: number[] = [];
    const bays: { segs: number[]; cross?: number; crossU?: number; mid: number; at: (u: number) => number }[] = [];
    for (let k = 0; k < LINE_PLANKS; k++) {
        const a = bayU[k] + 0.005;
        const b = bayU[k + 1] - 0.005;
        const mid = (a + b) / 2;
        // the walkway planks' underside along the bay: straight from end to end
        let ua = under(a);
        let ub = under(b);
        // the end bays straight under the near tip (not rising into it over the lap) and over the
        // far one (not sinking into it)
        if (k === 0) ua = Math.min(ua, c0 - ((ub - c0) * (tip0 + 0.05 - a)) / (b - tip0 - 0.05));
        if (k === LINE_PLANKS - 1) {
            const top1 = tops[1];
            ub = Math.max(top1(b) + 0.005, ua + ((top1(tip1) + 0.005 - ua) * (b - a)) / (tip1 - a));
        }
        const at = (u: number) => ua + ((ub - ua) * (u - a)) / (b - a);
        const pitch = Math.atan((ub - ua) / (b - a));
        const bay: (typeof bays)[number] = { segs: [], mid, at };
        {
            // (under the bay's near end, wholly: none of the bay before's weight bears on it; the
            // first bay's just past the near cantilever's tip, so its nails go in clear of it)
            const cu = Math.max(a + 0.02, k === 0 ? tip0 + 0.05 : -Infinity) + PLANK_HALF.y;
            const cid = nextPlank();
            const w = routeToWorld(cu, t);
            s.physics.place(cid, pose(w.x, at(cu) - PLANK_HALF.z - 0.002, w.z, ACROSS_U));
            crossIds.push(cid);
            bay.cross = cid;
            bay.crossU = cu;
            for (const side of [-1, 1]) prop(cu, t + side * 0.8, at(cu) - 2 * PLANK_HALF.z - 0.002);
        }
        for (const lt of lines) {
            const sid = nextPlank();
            const w = routeToWorld(mid, lt);
            s.physics.place(
                sid,
                pose(w.x, at(mid) + PLANK_HALF.z / Math.cos(pitch), w.z, quatMul(quatFromYawPitchRoll(ROUTE_YAW, pitch, 0), FLAT_ALONG_Z))
            );
            segIds.push(sid);
            bay.segs.push(sid);
            for (const u of [a + 0.25, b - 0.25]) prop(u, lt, at(u));
        }
        bays.push(bay);
    }
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    // each bay's two planks nailed to its cross plank, four nails each (the most a joint takes) (a tree: no loop of
    // nailed joints, and no nailed joint between bays for the deck's sag to pry: each bay hangs
    // by itself)
    bays.forEach((bay) => {
            for (const sid of bay.segs) {
                const c = s.physics.bodies.get(sid)!.body.translation();
                const st = routeT(c.x, c.z);
                // (close in to the cross plank's middle: the hammer's blow slants, and one near its
                // edge comes out past it)
                // (where the cross plank lies now: it settles on its props)
                const cp = s.physics.bodies.get(bay.cross!)!.body.translation();
                const cu = routeU(cp.x, cp.z);
                for (const du of [-0.035, 0.035])
                    for (const dt of [-0.05, 0.05]) {
                        const u = cu + du;
                        const w = routeToWorld(u, st + dt);
                        const r = hammerAt(s.joints, { x: w.x, y: bay.at(u) + 2 * PLANK_HALF.z, z: w.z }, s.tick);
                        if (process.env.TAKEUP) console.log('blow', u.toFixed(2), (st + dt).toFixed(2), JSON.stringify(r).slice(0, 200));
                    }
            }
    });
    const nails = s.joints.graph.nailCount - nails0;
    const ropes0 = [...s.ropes.ropes()].filter((r) => r.owner === PLAYER_ROPE).length;
    const cables: number[] = [];
    const hangers: { id: number; body: number; la: Vec3; y: number }[] = [];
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
            // (a knot over each joint, between the ends that hang from it, so it pulls neither
            // bay along the road; the first over its cross plank, the only thing hanging from it)
            // (none past the last bay: its far end rests on the far cantilever)
            const knotU = bays.map((b, j) => (j === 0 ? b.crossU! : (bayU[j] - 0.105 + b.crossU!) / 2));
            const pts = [{ x: p0.x, y: y0, z: p0.z }, ...knotU.map(at), { x: p1.x, y: y1, z: p1.z }];
            const seg = (i: number) =>
                Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y, pts[i + 1].z - pts[i].z);
            // tied short by what the deck's weight will stretch it (T / EA of each length, its
            // pull from the deck's weight on this side over its sag), so it settles to the design
            let mass = 0;
            for (const id2 of [...segIds, ...crossIds]) mass += s.physics.bodies.get(id2)!.body.mass();
            const H = ((mass * 9.81) / 2) * (L / (8 * CABLE_SAG));
            const stretch = (i: number) => (H * seg(i)) / Math.abs(routeU(pts[i + 1].x, pts[i + 1].z) - routeU(pts[i].x, pts[i].z)) / ROPE.EA;
            let len = 0;
            for (let i = 0; i + 1 < pts.length; i++) len += seg(i) / (1 + stretch(i));
            let rest = s.ropes.tie(GROUND, pts[0], GROUND, pts[pts.length - 1], len, PLAYER_ROPE);
            cables.push(rest);
            for (let j = 0; j < knotU.length; j++) {
                const k = s.ropes.tieOnto(rest, seg(j) / (1 + stretch(j)) / s.ropes.get(rest)!.length);
                if (k < 0) throw new Error('the ravine bridge: out of knots');
                s.ropes.knot(k)!.p = { ...pts[j + 1] };
                rest = [...s.ropes.ropes()].find((r) => r.a === knotEnd(k))!.id;
                cables.push(rest);
                // the hangers from it: the next bay's cross plank's tip on this side, and the far
                // end of the bay before's plank on the other side (crossed over: the two pull each
                // other in, not apart, and meet over the deck, so it sits as in a cradle)
                const hang = (body: number, la: Vec3) => {
                    const hid = s.ropes.tie(body, la, knotEnd(k), { x: 0, y: 0, z: 0 }, undefined, PLAYER_ROPE);
                    hangers.push({ id: hid, body, la, y: worldOf(s, body, la).y });
                };
                const next = bays[j];
                if (next) hang(next.cross!, tipOn(s, next.cross!, ct));
                for (const sid of bays[j - 1]?.segs ?? []) {
                    const c = s.physics.bodies.get(sid)!.body.translation();
                    const pt = routeT(c.x, c.z);
                    if (lines.length > 1 && Math.sign(pt - t) === side) continue;
                    // (at its outer edge: the far side's)
                    hang(sid, endOn(s, sid, 1, 2 * pt - ct));
                }
            }
        }
    }
    for (const p of props) s.physics.world.removeCollider(p, true);
    for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
    // the hangers taken up: under the deck's weight the cables swing in towards it and stretch, and
    // it sinks (a metre in its middle); each hanger is shortened by what its end sank (along it),
    // as a builder takes up a rope that hangs low, until the deck is back where it was built
    // (a little at a time: a hanger shortened at once yanks its bay, and pries its nails)
    for (let pass = 0; pass < TAKE_UP_PASSES; pass++) {
        const by = hangers.map((h) => {
            const [p, q] = ropeEnds(s, h.id);
            const dist = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
            return (TAKE_UP_GAIN * (h.y - worldOf(s, h.body, h.la).y) * (q.y - p.y)) / dist;
        });
        for (let k = 0; k < 60; k++) {
            hangers.forEach((h, i) => {
                const r = s.ropes.get(h.id);
                if (r) r.length = Math.max(ROPE.minLength, r.length - by[i] / 60);
            });
            s.step(neutralCommand(s.tick + 1));
        }
        for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
        if (process.env.TAKEUP) console.log('take-up pass', pass, hangers.map((h) => (h.y - worldOf(s, h.body, h.la).y).toFixed(2)).join(' '));
    }
    // the storm guys: from each cross plank's tips down and out to the bed (GUY_OUT past the tip,
    // tied GUY_SHORT short so both sides pull)
    if (opts.ropes !== false && GUYS)
        for (const cid of crossIds)
            for (const side of [-1, 1]) {
                const ct = t + side * RAVINE.rocks.half;
                const la = tipOn(s, cid, ct);
                const tip = worldOf(s, cid, la);
                const gu = routeU(tip.x, tip.z);
                const gt = routeT(tip.x, tip.z) + side * GUY_OUT;
                const gw = routeToWorld(gu, gt);
                const g = { x: gw.x, y: hAt(gu, gt) + 0.02, z: gw.z };
                const d = Math.hypot(tip.x - g.x, tip.y - g.y, tip.z - g.z);
                s.ropes.tie(GROUND, g, cid, la, d - GUY_SHORT, PLAYER_ROPE);
            }
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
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

const GUYS = process.env.GUYS === '1';
const GUY_OUT = Number(process.env.GUY_OUT ?? 2.5);
const GUY_SHORT = Number(process.env.GUY_SHORT ?? 0.03);
/** Hanger take-up passes in the set-up (see ravineBridge). */
const TAKE_UP_PASSES = Number(process.env.PASSES ?? 8);
/** How much of what each hanger's end sank one pass takes up (the hangers share knots: all of it overshoots). */
const TAKE_UP_GAIN = Number(process.env.GAIN ?? 0.5);

/** A body's local point in the world. */
function worldOf(s: LabSim, id: number, l: Vec3): Vec3 {
    const b = s.physics.bodies.get(id)!.body;
    const c = b.translation();
    const out = { x: 0, y: 0, z: 0 };
    quatRotate(b.rotation(), l.x, l.y, l.z, out);
    return { x: c.x + out.x, y: c.y + out.y, z: c.z + out.z };
}

/** A rope's two ends in the world (a at the body, b at the knot, for the hangers). */
function ropeEnds(s: LabSim, id: number): [Vec3, Vec3] {
    const r = s.ropes.get(id)!;
    const knotP = (e: number) => s.ropes.knot(-2 - e)!.p;
    const end = (e: number, l: Vec3) => (e <= -2 ? knotP(e) : worldOf(s, e, l));
    return [end(r.a, r.la), end(r.b, r.lb)];
}

/**
 * A point on walkway plank `id`'s top face, 0.1 m in from its end towards route u's `end` (-1 the
 * near end, +1 the far), at its edge on the side of route t `ct`.
 */
function endOn(s: LabSim, id: number, end: -1 | 1, ct: number): Vec3 {
    const b = s.physics.bodies.get(id)!.body;
    const c = b.translation();
    const q = b.rotation();
    const ax = { x: 0, y: 0, z: 0 };
    const ay = { x: 0, y: 0, z: 0 };
    quatRotate(q, 1, 0, 0, ax);
    quatRotate(q, 0, 1, 0, ay);
    const sx = Math.sign(routeU(c.x + ax.x, c.z + ax.z) - routeU(c.x, c.z)) * end;
    const sy = Math.sign(routeT(c.x + ay.x, c.z + ay.z) - routeT(c.x, c.z)) * Math.sign(ct - routeT(c.x, c.z));
    return { x: sx * (PLANK_HALF.x - 0.1), y: sy * (PLANK_HALF.y - 0.02), z: 0 };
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
 * Where the bridge's walking line is at u (route t), as a player sees it: the middle of the deck
 * pieces there (a cantilever, or the walkway's planks, as they lie now: a hung deck gives a little
 * under a walker), or the bridge's line off it.
 */
export function deckLineAt(s: LabSim, br: RavineBridge, u: number): number {
    const ts: number[] = [];
    for (const id of [...br.cantilevers, ...br.segments]) {
        const b = s.physics.bodies.get(id)!.body;
        const c = b.translation();
        const out = { x: 0, y: 0, z: 0 };
        quatRotate(b.rotation(), 1, 0, 0, out);
        const du = routeU(c.x + out.x, c.z + out.z) - routeU(c.x, c.z);
        const dt = routeT(c.x + out.x, c.z + out.z) - routeT(c.x, c.z);
        const cu = routeU(c.x, c.z);
        const half = s.entities.find((e) => e.id === id)!.name.startsWith('beam') ? BEAM_HALF.x : PLANK_HALF.x;
        if (Math.abs(u - cu) <= half * Math.abs(du)) ts.push(routeT(c.x, c.z) + (dt * (u - cu)) / (du || 1e-9));
    }
    return ts.length ? ts.reduce((a2, b2) => a2 + b2, 0) / ts.length : br.t;
}
