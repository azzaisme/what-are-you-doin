/**
 * Player ropes on the wire (Epic 11, #176; ADR 0016): what a guest draws for each rope. Guests run
 * no physics, so ropes are display data: a guest draws each from its record and the snapshot poses,
 * hanging from its length (src/sim/joints/rope.ts ropePoints), and settles its knots itself.
 *
 * Listed with the nails (src/net/nail-sync.ts), acknowledged one by one. Each record (21 bytes):
 *   u16 id, u16 end a, u16 end b, i16 x3 tie point at a, i16 x3 tie point at b, u16 length (mm;
 *   0: carried, paying out to a player's hand), u8 strain (0 calm, 1 creaking, 2 groaning).
 * An end is an entity index (0..0x7fff; its tie point in mm in that entity's frame, +-32 m), a knot
 * (0x8000 | k), a player's hand (0xfff0 | slot) or the ground (0xffff; its point in the world in
 * 4 mm units, +-131 m, as the entity snapshot's positions). Knot and hand ends have no tie point.
 */

import { GROUND } from '../sim/joints/graph.ts';
import type { RopeSystem } from '../sim/joints/rope.ts';
import { ROPE, knotOf, ropeStrain } from '../sim/joints/rope.ts';
import type { RopeTool } from '../sim/rope-tool.ts';
import { PLAYER_ROPE } from '../sim/rope-tool.ts';
import type { Vec3 } from '../voxels/math.ts';

export const ROPE_END_GROUND = 0xffff;
export const ROPE_END_HAND = 0xfff0;
export const ROPE_END_KNOT = 0x8000;
/** Hands: player slots below this (the session's 8). */
const HANDS = 8;
const MM = 0.001;
const GROUND_UNIT = 0.004;

const clampI16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));

/** A rope as the host lists it: wire values (ends as references, tie points as integers). */
export interface RopeWire {
    /** Its identity: the same rope keeps it; anything about it changing makes it another rope. */
    key: string;
    a: number;
    b: number;
    la: [number, number, number];
    lb: [number, number, number];
    /** mm; 0 carried. */
    length: number;
    strain: number;
}

/** A rope as a guest has it (metres, the world for ground ends). */
export interface RopeMark {
    /** Which rope (for a renderer's per-rope state): its wire id on a guest, its key on the host. */
    key?: string;
    a: number;
    b: number;
    la: Vec3;
    lb: Vec3;
    /** m; 0: carried (it pays out to the hand of slot `b & 0xf`). */
    length: number;
    strain: number;
}

/** The kind of a wire end. */
export function ropeEndKind(e: number): 'entity' | 'knot' | 'hand' | 'ground' {
    if (e === ROPE_END_GROUND) return 'ground';
    if (e >= ROPE_END_HAND) return 'hand';
    if (e >= ROPE_END_KNOT) return 'knot';
    return 'entity';
}

/**
 * The host's player ropes as wire records: tied ropes, and the ropes players carry (from their tied
 * end to their hand). `indexOf` maps entity ids to entity indices (-1: not on the wire, skipped).
 * `epoch` changes when the rope system does (a reset: every rope is another rope).
 */
export function ropeWires(
    ropes: RopeSystem,
    tool: RopeTool,
    indexOf: (id: number) => number,
    epoch: number
): RopeWire[] {
    const out: RopeWire[] = [];
    const end = (e: number, l: Vec3): [number, [number, number, number]] | null => {
        if (e === GROUND)
            return [
                ROPE_END_GROUND,
                [clampI16(l.x / GROUND_UNIT), clampI16(l.y / GROUND_UNIT), clampI16(l.z / GROUND_UNIT)]
            ];
        const k = knotOf(e);
        if (k >= 0) return k < ROPE.maxKnots ? [ROPE_END_KNOT | k, [0, 0, 0]] : null;
        const i = indexOf(e);
        if (i < 0 || i >= ROPE_END_KNOT) return null;
        return [i, [clampI16(l.x / MM), clampI16(l.y / MM), clampI16(l.z / MM)]];
    };
    for (const r of ropes.ropes()) {
        if (r.owner !== PLAYER_ROPE) continue;
        const a = end(r.a, r.la);
        const b = end(r.b, r.lb);
        if (!a || !b) continue;
        const length = Math.max(1, Math.min(0xffff, Math.round(r.length / MM)));
        out.push({
            key: `${epoch}:${r.id}:${a[0]},${a[1].join(',')}:${b[0]},${b[1].join(',')}:${length}`,
            a: a[0],
            b: b[0],
            la: a[1],
            lb: b[1],
            length,
            strain: ropeStrain(r.tension)
        });
    }
    tool.carried.forEach((c, slot) => {
        if (!c || slot >= HANDS) return;
        const a = end(c.end, c.local);
        if (!a) return;
        out.push({
            key: `${epoch}:c${slot}:${a[0]},${a[1].join(',')}`,
            a: a[0],
            b: ROPE_END_HAND | slot,
            la: a[1],
            lb: [0, 0, 0],
            length: 0,
            strain: 0
        });
    });
    return out;
}

/** Whether a wire end is one a guest can use (an entity it has, a knot, a hand, the ground). */
export function ropeEndOk(e: number, entityCount: number): boolean {
    const k = ropeEndKind(e);
    if (k === 'entity') return e < entityCount;
    if (k === 'knot') return (e & 0x7fff) < ROPE.maxKnots;
    if (k === 'hand') return (e & 0xf) < HANDS;
    return true;
}

/** A tie point from the wire, in metres: an entity's frame (mm), or the world for the ground (4 mm). */
export function ropePoint(e: number, v: [number, number, number]): Vec3 {
    const u = e === ROPE_END_GROUND ? GROUND_UNIT : ropeEndKind(e) === 'entity' ? MM : 0;
    return { x: v[0] * u, y: v[1] * u, z: v[2] * u };
}

/** The host's ropes as a guest would have them (the host draws what it would send). */
export function ropeMarks(wires: readonly RopeWire[]): RopeMark[] {
    return wires.map((w) => ({
        key: w.key,
        a: w.a,
        b: w.b,
        la: ropePoint(w.a, w.la),
        lb: ropePoint(w.b, w.lb),
        length: w.length * MM,
        strain: w.strain
    }));
}
