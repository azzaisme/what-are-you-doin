/**
 * Washing up timber a hazard took into the water (the creek's flood, Epic 8; the gorge's surge,
 * Epic 9 #88): what came to rest down in it is left at the bank's spots, so a hazard costs time, never
 * the run. A nailed group goes together, shifted as it lies: `place()` unfastens what it moves
 * (recovery's way), which would quietly undo the players' nails.
 *
 * Each lot (a piece alone, lying as it was first laid out; or a nailed group, as it lies) takes the
 * first spot, in order, where its pieces (oriented boxes, from their shapes) clear every lot already
 * put down and anything else lying there; failing all, the first spot one layer up (0.25 m), and so on.
 * A lot sits with its lowest point where a piece alone, laid out, would have its own.
 */

import type { PhysBody, PhysicsWorld, ShapeSpec } from './physics/world.ts';

/** The pieces nailed together with an id (itself first), and whether any is nailed to the ground. */
export type NailedGroup = (id: number) => { ids: number[]; anchored: boolean };

interface Quat {
    x: number;
    y: number;
    z: number;
    w: number;
}
interface V3 {
    x: number;
    y: number;
    z: number;
}
/** An axis-aligned box: its min and max corners. */
export interface Box3 {
    min: V3;
    max: V3;
}

/** Clearance (m) kept between washed-up lots and what already lies there. */
const CLEAR = 0.03;
/** How many layers up a lot may go before it is left where it lies. */
const LAYERS = 4;

/** The box round a shape at a position and rotation. */
export function shapeBox(s: ShapeSpec, p: V3, q: Quat): Box3 {
    // the shape's own half extents (and its offset along its local y)
    let hx: number;
    let hy: number;
    let hz: number;
    let oy = 0;
    if (s.type === 'box') [hx, hy, hz] = [s.hx, s.hy, s.hz];
    else if (s.type === 'ball') hx = hy = hz = s.r;
    else if (s.type === 'cylinder') {
        oy = s.offsetY ?? 0;
        hx = hy = hz = s.r;
        if (s.axis === 'x') hx = s.half;
        else if (s.axis === 'y') hy = s.half;
        else hz = s.half;
    } else {
        oy = s.offsetY ?? 0;
        hx = hz = s.r;
        hy = s.half + s.r;
    }
    // the rotation's matrix, its entries' magnitudes times the half extents
    const { x, y, z, w } = q;
    const m = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
        [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
        [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]
    ];
    const e = m.map((r) => Math.abs(r[0]) * hx + Math.abs(r[1]) * hy + Math.abs(r[2]) * hz);
    const c = { x: p.x + m[0][1] * oy, y: p.y + m[1][1] * oy, z: p.z + m[2][1] * oy };
    return {
        min: { x: c.x - e[0], y: c.y - e[1], z: c.z - e[2] },
        max: { x: c.x + e[0], y: c.y + e[1], z: c.z + e[2] }
    };
}

/** An oriented box: its centre, its three unit axes, and its half extents along them. */
interface Obb {
    c: V3;
    a: [V3, V3, V3];
    h: [number, number, number];
}

/** The oriented box of a shape at a position and rotation (round shapes: the box round them). */
function shapeObb(s: ShapeSpec, p: V3, q: Quat): Obb {
    let h: [number, number, number];
    let oy = 0;
    if (s.type === 'box') h = [s.hx, s.hy, s.hz];
    else if (s.type === 'ball') h = [s.r, s.r, s.r];
    else if (s.type === 'cylinder') {
        oy = s.offsetY ?? 0;
        h = s.axis === 'x' ? [s.half, s.r, s.r] : s.axis === 'y' ? [s.r, s.half, s.r] : [s.r, s.r, s.half];
    } else {
        oy = s.offsetY ?? 0;
        h = [s.r, s.half + s.r, s.r];
    }
    const { x, y, z, w } = q;
    const a: [V3, V3, V3] = [
        { x: 1 - 2 * (y * y + z * z), y: 2 * (x * y + w * z), z: 2 * (x * z - w * y) },
        { x: 2 * (x * y - w * z), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + w * x) },
        { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) }
    ];
    return { c: { x: p.x + a[1].x * oy, y: p.y + a[1].y * oy, z: p.z + a[1].z * oy }, a, h };
}

const dot = (u: V3, v: V3) => u.x * v.x + u.y * v.y + u.z * v.z;
const cross = (u: V3, v: V3): V3 => ({ x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x });

/** Do two oriented boxes come within `gap` of each other (the separating-axis test)? */
function obbsMeet(A: Obb, B: Obb, gap = CLEAR): boolean {
    const d = { x: B.c.x - A.c.x, y: B.c.y - A.c.y, z: B.c.z - A.c.z };
    const axes: V3[] = [...A.a, ...B.a];
    for (const u of A.a)
        for (const v of B.a) {
            const c = cross(u, v);
            if (dot(c, c) > 1e-9) axes.push(c);
        }
    for (const ax of axes) {
        const len = Math.sqrt(dot(ax, ax));
        const ra = A.h.reduce((s, h, i) => s + h * Math.abs(dot(A.a[i], ax)), 0) / len;
        const rb = B.h.reduce((s, h, i) => s + h * Math.abs(dot(B.a[i], ax)), 0) / len;
        if (Math.abs(dot(d, ax)) / len > ra + rb + gap) return false;
    }
    return true;
}

function join(a: Box3, b: Box3): Box3 {
    return {
        min: { x: Math.min(a.min.x, b.min.x), y: Math.min(a.min.y, b.min.y), z: Math.min(a.min.z, b.min.z) },
        max: { x: Math.max(a.max.x, b.max.x), y: Math.max(a.max.y, b.max.y), z: Math.max(a.max.z, b.max.z) }
    };
}

/**
 * Washes up the pieces among `ids` (in id order) that are down (`isDown` of each piece's height): each
 * lot (a piece alone, or a nailed group: all of it down, none held, none anchored) at the first spot,
 * in order, where it clears what lies there (see the module's note). Returns the lots moved, in order.
 */
export function washUpLots(
    pw: PhysicsWorld,
    ids: Iterable<number>,
    spots: readonly V3[],
    isDown: (y: number) => boolean,
    group?: NailedGroup
): number[][] {
    // the lots, in order
    const lots: PhysBody[][] = [];
    const done = new Set<number>();
    for (const id of [...ids].sort((x, y) => x - y)) {
        if (done.has(id)) continue;
        const g = group?.(id) ?? { ids: [id], anchored: false };
        for (const m of g.ids) done.add(m);
        const bodies = g.ids.map((m) => pw.bodies.get(m)).filter((b) => b !== undefined);
        if (g.anchored || bodies.length === 0 || bodies.some((b) => pw.holders(b.id) > 0)) continue;
        if (!bodies.every((b) => isDown(b.body.translation().y))) continue;
        lots.push(bodies);
    }
    if (lots.length === 0) return [];
    const moving = new Set(lots.flat().map((b) => b.id));
    // what already lies by the spots (not moving now)
    const reach = 8;
    const taken: Obb[] = [];
    for (const b of pw.bodies.values()) {
        if (!b.enabled || moving.has(b.id) || !b.shape) continue;
        const t = b.body.translation();
        if (!spots.some((s) => Math.hypot(t.x - s.x, t.z - s.z) < reach)) continue;
        taken.push(shapeObb(b.shape, t, b.body.rotation()));
    }
    const out: number[][] = [];
    for (const bodies of lots) {
        const lead = bodies[0];
        const alone = bodies.length === 1;
        // its pieces as they would lie (a piece alone: as laid out, round the origin; a group: where
        // it lies), the box round them, and the box of the lead piece laid out (a piece alone, laid
        // out on a spot, has its centre on the spot: its lowest point is where a lot's goes)
        const poses = bodies.map((b) =>
            alone
                ? { b, p: { x: 0, y: 0, z: 0 }, q: b.spawn.q }
                : { b, p: { ...b.body.translation() }, q: { ...b.body.rotation() } }
        );
        if (poses.some(({ b }) => !b.shape)) continue;
        const here = poses.map(({ b, p, q }) => shapeBox(b.shape!, p, q)).reduce((a, b) => join(a, b));
        const laid = shapeBox(lead.shape!, { x: 0, y: 0, z: 0 }, lead.spawn.q);
        const anchor = alone ? { x: 0, y: 0, z: 0 } : lead.body.translation();
        let put: { d: V3; obbs: Obb[] } | null = null;
        for (let layer = 0; layer < LAYERS && !put; layer++)
            for (const spot of spots) {
                const floor = spot.y + laid.min.y + 0.25 * layer;
                const d = { x: spot.x - anchor.x, y: floor - here.min.y, z: spot.z - anchor.z };
                const obbs = poses.map(({ b, p, q }) =>
                    shapeObb(b.shape!, { x: p.x + d.x, y: p.y + d.y, z: p.z + d.z }, q)
                );
                if (!obbs.some((o) => taken.some((t) => obbsMeet(o, t)))) {
                    put = { d, obbs };
                    break;
                }
            }
        if (!put) continue;
        const { d } = put;
        if (alone) pw.place(lead.id, { p: { x: d.x, y: d.y, z: d.z }, q: { ...lead.spawn.q } });
        else
            // a nailed group: shifted as it lies (place() unfastens what it moves; these stay nailed)
            for (const b of bodies) {
                const p = b.body.translation();
                b.body.setTranslation({ x: p.x + d.x, y: p.y + d.y, z: p.z + d.z }, true);
                b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
                b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            }
        taken.push(...put.obbs);
        out.push(bodies.map((b) => b.id));
    }
    return out;
}
