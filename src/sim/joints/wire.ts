/**
 * Nail marks (Epic 5): what a device draws for each nail (`nailMarks`). Guests run no physics, so
 * nails are display data: they never build joints from them.
 *
 * Since NET_PROTOCOL 4 the session lists nails one by one, acknowledged like entities
 * (src/net/nail-sync.ts). `encodeNails`/`decodeNails` below are protocol 3's whole-graph format,
 * no longer sent: they stay as the reference for the wire's precision (mm, entity indices) that
 * tests/unit/bridge-online.test.ts compares every guest update against (and joints.test.ts checks).
 *
 * Layout (little endian): u8 version, u16 count, then per nail:
 *   u16 a: entity index (sim entity order, the same on every device running the same build)
 *   u16 b: entity index, or 0xffff for ground
 *   i16 x3 nail head in a's local frame, in millimetres (+-32 m)
 */

import type { JointGraph } from './graph.ts';
import { GROUND, NAIL } from './graph.ts';

export const NAILS_VERSION = 1;
const B_GROUND = 0xffff;
const MM = 0.001;

/** One nail head to draw: on entity index `a` (local frame), fastened to `b` (index, or -1 ground). */
export interface NailMark {
    a: number;
    b: number;
    x: number;
    y: number;
    z: number;
    /** How hard its connection is working: 0 calm, 1 creaking, 2 groaning (strainLevels). */
    strain: number;
}

/**
 * The marks of a graph, with entity ids turned into entity indices; `strainOf` gives each
 * connection's strain level (default calm).
 */
export function nailMarks(
    graph: JointGraph,
    indexOf: (id: number) => number,
    strainOf: (connectionId: number) => number = () => 0
): NailMark[] {
    const out: NailMark[] = [];
    for (const c of graph.connections()) {
        const a = indexOf(c.a);
        if (a < 0) continue;
        const b = c.b === GROUND ? -1 : indexOf(c.b);
        const strain = strainOf(c.id);
        for (const n of c.nails) out.push({ a, b, x: n.x, y: n.y, z: n.z, strain });
    }
    return out;
}

const clampI16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));

export function encodeNails(marks: readonly NailMark[]): Uint8Array {
    const n = Math.min(marks.length, NAIL.maxTotal);
    const bytes = new Uint8Array(3 + n * 10);
    const dv = new DataView(bytes.buffer);
    dv.setUint8(0, NAILS_VERSION);
    dv.setUint16(1, n, true);
    for (let i = 0; i < n; i++) {
        const m = marks[i];
        const o = 3 + i * 10;
        dv.setUint16(o, m.a, true);
        dv.setUint16(o + 2, m.b < 0 ? B_GROUND : m.b, true);
        dv.setInt16(o + 4, clampI16(m.x / MM), true);
        dv.setInt16(o + 6, clampI16(m.y / MM), true);
        dv.setInt16(o + 8, clampI16(m.z / MM), true);
    }
    return bytes;
}

/** Decodes untrusted bytes; null if malformed. Entity indices at or past `entityCount` are dropped. */
export function decodeNails(bytes: Uint8Array, entityCount: number): NailMark[] | null {
    if (bytes.length < 3) return null;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint8(0) !== NAILS_VERSION) return null;
    const n = dv.getUint16(1, true);
    if (n > NAIL.maxTotal || bytes.length < 3 + n * 10) return null;
    const out: NailMark[] = [];
    for (let i = 0; i < n; i++) {
        const o = 3 + i * 10;
        const a = dv.getUint16(o, true);
        const rb = dv.getUint16(o + 2, true);
        const b = rb === B_GROUND ? -1 : rb;
        if (a >= entityCount || b >= entityCount) continue;
        out.push({
            a,
            b,
            x: dv.getInt16(o + 4, true) * MM,
            y: dv.getInt16(o + 6, true) * MM,
            z: dv.getInt16(o + 8, true) * MM,
            strain: 0
        });
    }
    return out;
}
