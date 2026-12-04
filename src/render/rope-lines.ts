/**
 * The players' ropes (Epic 11, #176; ADR 0016), drawn from their wire records (src/net/rope-wire.ts)
 * and the snapshot poses: the same on host and guests (the host draws what it would send). A taut
 * rope is straight; a slack one hangs (ropePoints: a parabola for a little slack). Knots are settled
 * here, from the ropes as drawn (settleKnots, warm from last frame), so guests need no knot positions.
 * A carried rope hangs from its tied end to the carrier's hands.
 *
 * One dynamic mesh: each piece of a rope is two crossed ribbons, coloured by the rope's strain (hemp,
 * amber creaking, red groaning; the nails' warning colours). A rope's strain rising creaks where it
 * is, as the nails do (render/nail-markers.ts); a snap is the rope event's sound.
 */

import {
    BoundingBox,
    CULLFACE_NONE,
    Color,
    Entity,
    Mesh,
    MeshInstance,
    PRIMITIVE_TRIANGLES,
    StandardMaterial,
    Vec3 as PcVec3
} from 'playcanvas';
import type { AppBase, Layer } from 'playcanvas';

import { sfx } from '../audio/sfx.ts';
import { ropeEndKind } from '../net/rope-wire.ts';
import type { RopeMark } from '../net/rope-wire.ts';
import { ROPE, ropePoints, settleKnots } from '../sim/joints/rope.ts';
import type { KnotSeg } from '../sim/joints/rope.ts';
import type { SnapshotRing } from '../sim/snapshots.ts';
import { ANIM_MAX } from '../sim/snapshots.ts';
import { pose, quatRotate, vec3 } from '../voxels/math.ts';
import type { Vec3 } from '../voxels/math.ts';

/** Pieces each rope is drawn in. */
export const ROPE_PIECES = 8;
/** The rope's thickness (m; 12 mm rope, drawn a little thicker to be seen). */
const THICK = 0.025;
/** A carried rope's end over the carrier's feet (m): about the hands. */
const HAND = 0.45;
/** Ropes drawn at most (the cap). */
const MAX_ROPES = ROPE.maxTotal;
const VERTS_PER_PIECE = 8;
const INDICES_PER_PIECE = 12;

/** Hemp; creaking amber; groaning red (as the nail heads). */
const COLOURS: [number, number, number][] = [
    [150, 118, 78],
    [230, 150, 40],
    [215, 50, 35]
];

const _pose = pose();
const _anim = new Float64Array(ANIM_MAX);
const _v = vec3();

export class RopeLines {
    private readonly mesh: Mesh;
    private readonly entity = new Entity('PlayerRopes');
    private readonly positions = new Float32Array(MAX_ROPES * ROPE_PIECES * VERTS_PER_PIECE * 3);
    private readonly normals = new Float32Array(MAX_ROPES * ROPE_PIECES * VERTS_PER_PIECE * 3);
    private readonly colours = new Uint8Array(MAX_ROPES * ROPE_PIECES * VERTS_PER_PIECE * 4);
    private readonly indices = new Uint16Array(MAX_ROPES * ROPE_PIECES * INDICES_PER_PIECE);
    /** Knots as drawn last frame (a warm start for this one). */
    readonly knots = new Map<number, Vec3>();
    /** Each rope's strain last frame, by key (sounds on rising strain). */
    private strains = new Map<string, number>();
    /** Ropes drawn by the last update, and their points (tests). */
    drawn = 0;
    readonly lines: Vec3[][] = [];

    constructor(app: AppBase, layer: Layer) {
        const m = new StandardMaterial();
        m.diffuse = new Color(1, 1, 1);
        m.diffuseVertexColor = true;
        m.diffuseVertexColorChannel = 'rgb';
        m.gloss = 0.15;
        m.cull = CULLFACE_NONE;
        m.update();
        // each piece's index pattern never changes: two quads (0 1 2, 2 1 3 and 4 5 6, 6 5 7)
        for (let p = 0; p < MAX_ROPES * ROPE_PIECES; p++) {
            const v = p * VERTS_PER_PIECE;
            this.indices.set(
                [v, v + 1, v + 2, v + 2, v + 1, v + 3, v + 4, v + 5, v + 6, v + 6, v + 5, v + 7],
                p * INDICES_PER_PIECE
            );
        }
        const mesh = new Mesh(app.graphicsDevice);
        mesh.clear(true, false);
        mesh.setPositions(this.positions, 3, VERTS_PER_PIECE);
        mesh.setNormals(this.normals, 3, VERTS_PER_PIECE);
        mesh.setColors32(this.colours, VERTS_PER_PIECE);
        mesh.setIndices(this.indices, INDICES_PER_PIECE);
        mesh.update(PRIMITIVE_TRIANGLES, false);
        this.mesh = mesh;
        const mi = new MeshInstance(mesh, m);
        mi.castShadow = false;
        this.entity.addComponent('render', { meshInstances: [mi], layers: [layer.id], castShadows: false });
        this.entity.enabled = false;
        app.root.addChild(this.entity);
    }

    /**
     * Draws `ropes` as they are at `time` in the snapshot ring. `avatarIndex(slot)`: the entity index
     * of that player's avatar (a carried rope's hand end).
     */
    update(ropes: readonly RopeMark[], ring: SnapshotRing, time: number, avatarIndex: (slot: number) => number): void {
        this.lines.length = 0;
        // every end that is not a knot, where it is now (null: not known yet)
        const at = (e: number, l: Vec3): Vec3 | null => {
            const kind = ropeEndKind(e);
            if (kind === 'ground') return { ...l };
            if (kind === 'knot') return null;
            const index = kind === 'hand' ? avatarIndex(e & 0xf) : e;
            if (index < 0 || !ring.sample(index, time, _pose, _anim)) return null;
            if (kind === 'hand') return { x: _pose.p.x, y: _pose.p.y + HAND, z: _pose.p.z };
            quatRotate(_pose.q, l.x, l.y, l.z, _v);
            return { x: _pose.p.x + _v.x, y: _pose.p.y + _v.y, z: _pose.p.z + _v.z };
        };
        const ends = ropes.map((r) => [at(r.a, r.la), at(r.b, r.lb)] as const);
        // the knots: settled from the ropes as drawn (a new one starts between its ropes' other ends)
        const used = new Set<number>();
        for (const r of ropes) for (const e of [r.a, r.b]) if (ropeEndKind(e) === 'knot') used.add(e & 0x7fff);
        for (const k of [...this.knots.keys()]) if (!used.has(k)) this.knots.delete(k);
        for (const k of used) {
            if (this.knots.has(k)) continue;
            let x = 0;
            let y = 0;
            let z = 0;
            let n = 0;
            ropes.forEach((r, i) => {
                const [p, q] = ends[i];
                const o = r.a === (0x8000 | k) ? q : r.b === (0x8000 | k) ? p : null;
                if (!o) return;
                x += o.x;
                y += o.y;
                z += o.z;
                n++;
            });
            this.knots.set(k, n ? { x: x / n, y: y / n - 0.5, z: z / n } : { x: 0, y: 0, z: 0 });
        }
        if (this.knots.size) {
            const segs: KnotSeg[] = [];
            ropes.forEach((r, i) => {
                const ka = ropeEndKind(r.a) === 'knot' ? r.a & 0x7fff : -1;
                const kb = ropeEndKind(r.b) === 'knot' ? r.b & 0x7fff : -1;
                if ((ka < 0 && kb < 0) || r.length <= 0) return;
                const [p, q] = ends[i];
                if ((ka < 0 && !p) || (kb < 0 && !q)) return;
                segs.push({
                    ka,
                    kb,
                    pa: ka < 0 ? p : null,
                    pb: kb < 0 ? q : null,
                    length: r.length,
                    k: ROPE.EA / r.length
                });
            });
            settleKnots(this.knots, segs);
        }
        // the pieces
        let piece = 0;
        const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
        const strains = new Map<string, number>();
        ropes.forEach((r, i) => {
            const p = ends[i][0] ?? (ropeEndKind(r.a) === 'knot' ? this.knots.get(r.a & 0x7fff) : null);
            const q = ends[i][1] ?? (ropeEndKind(r.b) === 'knot' ? this.knots.get(r.b & 0x7fff) : null);
            if (!p || !q || piece + ROPE_PIECES > MAX_ROPES * ROPE_PIECES) return;
            const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
            // a carried rope hangs a little from the hand
            const length = r.length > 0 ? r.length : d * 1.04 + 0.15;
            const pts = ropePoints(p, q, length, ROPE_PIECES);
            this.lines.push(pts);
            const c = COLOURS[Math.max(0, Math.min(2, r.strain))];
            for (let k = 0; k < ROPE_PIECES; k++) this.writePiece(piece++, pts[k], pts[k + 1], c, box);
            // a creak where a rope's strain rises
            const key = r.key ?? `${i}`;
            strains.set(key, r.strain);
            if (r.strain > (this.strains.get(key) ?? 0)) sfx.creak(pts[ROPE_PIECES / 2], r.strain >= 2 ? 0.9 : 0.5);
        });
        this.strains = strains;
        this.drawn = this.lines.length;
        this.entity.enabled = piece > 0;
        if (piece === 0) return;
        const verts = piece * VERTS_PER_PIECE;
        this.mesh.setPositions(this.positions, 3, verts);
        this.mesh.setNormals(this.normals, 3, verts);
        this.mesh.setColors32(this.colours, verts);
        this.mesh.setIndices(this.indices, piece * INDICES_PER_PIECE);
        this.mesh.update(PRIMITIVE_TRIANGLES, false);
        const centre = new PcVec3(
            (box.min[0] + box.max[0]) / 2,
            (box.min[1] + box.max[1]) / 2,
            (box.min[2] + box.max[2]) / 2
        );
        const half = new PcVec3(
            (box.max[0] - box.min[0]) / 2 + THICK,
            (box.max[1] - box.min[1]) / 2 + THICK,
            (box.max[2] - box.min[2]) / 2 + THICK
        );
        this.mesh.aabb = new BoundingBox(centre, half);
    }

    /** One piece p-q: two ribbons crossing along it, THICK wide. */
    private writePiece(
        piece: number,
        p: Vec3,
        q: Vec3,
        c: [number, number, number],
        box: { min: number[]; max: number[] }
    ): void {
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const dz = q.z - p.z;
        const dl = Math.hypot(dx, dy, dz) || 1;
        // u: across the rope and level (or along x for a vertical piece); v: across both
        let ux = -dz;
        const uy = 0;
        let uz = dx;
        let ul = Math.hypot(ux, uz);
        if (ul < 1e-6) {
            ux = 1;
            uz = 0;
            ul = 1;
        }
        ux /= ul;
        uz /= ul;
        const vx = (dy * uz - dz * uy) / dl;
        const vy = (dz * ux - dx * uz) / dl;
        const vz = (dx * uy - dy * ux) / dl;
        const h = THICK / 2;
        const v0 = piece * VERTS_PER_PIECE;
        const put = (k: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
            const o = (v0 + k) * 3;
            this.positions[o] = x;
            this.positions[o + 1] = y;
            this.positions[o + 2] = z;
            this.normals[o] = nx;
            this.normals[o + 1] = ny;
            this.normals[o + 2] = nz;
            const co = (v0 + k) * 4;
            this.colours[co] = c[0];
            this.colours[co + 1] = c[1];
            this.colours[co + 2] = c[2];
            this.colours[co + 3] = 255;
            box.min[0] = Math.min(box.min[0], x);
            box.min[1] = Math.min(box.min[1], y);
            box.min[2] = Math.min(box.min[2], z);
            box.max[0] = Math.max(box.max[0], x);
            box.max[1] = Math.max(box.max[1], y);
            box.max[2] = Math.max(box.max[2], z);
        };
        // ribbon across u (facing v), then across v (facing u)
        put(0, p.x - ux * h, p.y - uy * h, p.z - uz * h, vx, vy, vz);
        put(1, p.x + ux * h, p.y + uy * h, p.z + uz * h, vx, vy, vz);
        put(2, q.x - ux * h, q.y - uy * h, q.z - uz * h, vx, vy, vz);
        put(3, q.x + ux * h, q.y + uy * h, q.z + uz * h, vx, vy, vz);
        put(4, p.x - vx * h, p.y - vy * h, p.z - vz * h, ux, uy, uz);
        put(5, p.x + vx * h, p.y + vy * h, p.z + vz * h, ux, uy, uz);
        put(6, q.x - vx * h, q.y - vy * h, q.z - vz * h, ux, uy, uz);
        put(7, q.x + vx * h, q.y + vy * h, q.z + vz * h, ux, uy, uz);
    }
}
