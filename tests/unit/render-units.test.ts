import { describe, expect, it, vi } from 'vitest';

import { roadT, routeToWorld, valleyLevel } from '../../src/levels/valley.ts';
import { createLabEntities } from '../../src/sim/lab-entities.ts';
import type { SimEntity } from '../../src/sim/lab-entities.ts';
import { DYNAMIC_REGION, SLAB, STATIC_REGION, isColumnKey, regionKey, unpackRegion } from '../../src/voxels/dirty.ts';
import { GRID_SIZE } from '../../src/voxels/grid.ts';
import { MeshOutput, meshRegionBlocked } from '../../src/voxels/mesher.ts';
import { STATE_STRIDE } from '../../src/workers/protocol.ts';
import type { ClassMesh, FromWorker, ToWorker, UnitMesh } from '../../src/workers/protocol.ts';
import { VoxelService } from '../../src/workers/voxel-service.ts';

// #109: the near world draws one static unit per tile column (at most one mesh per surface class)
// instead of one per 3.2 m slab, with exactly the same faces; a slab where a moving object sinks
// into the ground is split out so later re-meshes stay slab-sized.

const entities = createLabEntities().entities.filter((e) => e.asset.parts.length > 0);
const plank = entities.find((e) => e.name === 'plank')!;
const stream = valleyLevel.stream!;

/** The renderer's view of static units: key -> last mesh (a mesh with no quads drops the unit). */
function keeper() {
    const units = new Map<number, UnitMesh>();
    return {
        units,
        keep(list: UnitMesh[]) {
            for (const m of list) {
                if (m.mode !== 'static') continue;
                if (m.quads === 0) units.delete(m.key);
                else units.set(m.key, m);
            }
        }
    };
}

/** Order-independent fingerprint of triangles: position, normal and colour of every corner. */
function fingerprint(classes: ClassMesh[][]): { tris: number; hash: number } {
    let tris = 0;
    let hash = 0;
    for (const unit of classes)
        unit.forEach((c, cls) => {
            tris += c.indexCount / 3;
            for (let n = 0; n < c.indexCount; n += 3) {
                let h = 2166136261 ^ cls;
                for (let k = 0; k < 3; k++) {
                    const v = c.indices[n + k];
                    for (let a = 0; a < 3; a++) {
                        h = Math.imul(h ^ Math.round(c.positions[v * 3 + a] / GRID_SIZE), 16777619);
                        h = Math.imul(h ^ Math.round(c.normals[v * 3 + a] * 4), 16777619);
                    }
                    for (let a = 0; a < 4; a++) h = Math.imul(h ^ c.colors[v * 4 + a], 16777619);
                }
                hash = (hash + (h >>> 0)) >>> 0;
            }
        });
    return { tris, hash };
}

/** One box meshed the old way: slab by slab (3.2 m), each on its own. */
function slabwise(svc: VoxelService, u: UnitMesh, skip: (j: number) => boolean): ClassMesh[][] {
    const out = new MeshOutput();
    const classes: ClassMesh[][] = [];
    for (let j = u.minJ; j < u.minJ + u.sy; j += SLAB) {
        if (skip(j)) continue;
        out.reset();
        meshRegionBlocked(svc.world, 'static', u.minI, j, u.minK, u.sx, SLAB, u.sz, DYNAMIC_REGION, out);
        classes.push(
            out.classes.map((b) => ({
                positions: b.positions.slice(0, b.vertexCount * 3),
                normals: b.normals.slice(0, b.vertexCount * 3),
                colors: b.colors.slice(0, b.vertexCount * 4),
                indices: b.indices.slice(0, b.indexCount),
                vertexCount: b.vertexCount,
                indexCount: b.indexCount
            }))
        );
    }
    return classes;
}

/**
 * Checks every static unit of a voxel frame, right after it is meshed, against meshing its box slab
 * by slab (leaving out split slabs for a column), and counts the meshes the old 3.2 m units would
 * have drawn for it.
 */
function audit(
    svc: VoxelService,
    units: UnitMesh[],
    tally: { units: number; same: number; boxes: number; boxesRight: number }
) {
    for (const u of units) {
        if (u.mode !== 'static') continue;
        const [x, , z] = unpackRegion(u.key);
        const column = isColumnKey(u.key);
        const skip = (j: number) => column && svc.hotSlabs.has(regionKey(x, Math.floor(j / SLAB), z));
        const old = slabwise(svc, u, skip);
        const a = fingerprint([u.classes]);
        const b = fingerprint(old);
        tally.units++;
        if (a.tris === b.tris && a.hash === b.hash) tally.same++;
        // the unit's box (what shadow cascades fit their depth to): from its lowest to its highest
        // 3.2 m slab with faces, as the old units' boxes were together
        if (u.quads === 0) continue;
        let lo = Infinity;
        let hi = -Infinity;
        let n = 0;
        for (let j = u.minJ; j < u.minJ + u.sy; j += SLAB) {
            if (skip(j)) continue;
            if (old[n++].some((c) => c.indexCount > 0)) {
                lo = Math.min(lo, j);
                hi = Math.max(hi, j + SLAB);
            }
        }
        tally.boxes++;
        if (u.boundsMinJ === lo && u.boundsSy === Math.min(hi, u.minJ + u.sy) - lo) tally.boxesRight++;
    }
}

const meshesOf = (units: Iterable<UnitMesh>) => {
    let n = 0;
    for (const u of units) for (const c of u.classes) if (c.indexCount > 0) n++;
    return n;
};

function states(at: { e: SimEntity; x: number; y: number; z: number }[]): Float64Array {
    const s = new Float64Array(entities.length * STATE_STRIDE);
    for (const p of at) {
        const o = entities.indexOf(p.e) * STATE_STRIDE;
        s[o] = 1;
        s[o + 1] = p.x;
        s[o + 2] = p.y;
        s[o + 3] = p.z;
        s[o + 7] = 1;
    }
    return s;
}

function settledValley(u: number, radius = stream.lowRadius!) {
    const svc = new VoxelService(new Set([plank.id]));
    const k = keeper();
    const tally = { units: 0, same: 0, boxes: 0, boxesRight: 0 };
    const first = svc.build(1, 'valley').units;
    audit(svc, first, tally);
    k.keep(first);
    const w = routeToWorld(u, roadT(u));
    const focus = new Float32Array([w.x, w.z]);
    const none = states([]);
    for (let f = 0; f < 200; f++) {
        const r = svc.frame(f, 0, 'coverage50', false, none, undefined, 0, focus, undefined, 0, radius);
        audit(svc, r.units, tally);
        k.keep(r.units);
    }
    return { svc, k, w, focus, tally };
}

describe('near static units are whole tile columns (#109)', () => {
    it('the same faces as 3.2 m units, in under half the meshes (forest, Low radius)', () => {
        const { svc, k, tally } = settledValley(30);
        const tiles = svc.builtTiles.length;
        expect(tiles).toBeGreaterThan(40);
        // every unit, as it was meshed, has exactly the faces of its 3.2 m slabs meshed one by one
        expect(tally.units).toBeGreaterThan(tiles);
        expect(tally.same).toBe(tally.units);
        // and its box spans exactly its slabs with faces (the shadow casters' boxes)
        expect(tally.boxes).toBeGreaterThan(tiles);
        expect(tally.boxesRight).toBe(tally.boxes);
        // whole columns only (a tile whose hill rises past 38.4 m has a second one above)
        expect([...k.units.keys()].every(isColumnKey)).toBe(true);
        expect(k.units.size).toBeLessThanOrEqual(tiles * 1.25);
        const merged = meshesOf(k.units.values());
        // measured: 91 at 5 cm and 87 at 10 cm; the 3.2 m units drew 203 and 197 here (the view-distance
        // bench before #109). Two meshes of margin.
        expect(merged).toBeLessThanOrEqual(GRID_SIZE < 0.075 ? 93 : 89);
    }, 300_000);

    it('a slab where an object sinks into the ground is split out once; then only it re-meshes', () => {
        const { svc, k, w, focus, tally } = settledValley(30);
        // find the ground under the plank: the highest height where it overrides static cells
        let y = 30;
        for (; y > -10; y -= 0.05) {
            const r = svc.frame(
                1000,
                0,
                'coverage50',
                false,
                states([{ e: plank, x: w.x, y, z: w.z }]),
                undefined,
                0,
                focus
            );
            audit(svc, r.units, tally);
            k.keep(r.units);
            if (r.stats.dynStaticOverlaps > 0) break;
        }
        expect(svc.hotSlabs.size).toBe(1);
        const sizes: number[] = [];
        for (let f = 0; f < 30; f++) {
            const r = svc.frame(
                1001 + f,
                0,
                'coverage50',
                false,
                states([{ e: plank, x: w.x + f * 0.05, y: y - 0.05, z: w.z }]),
                undefined,
                0,
                focus
            );
            audit(svc, r.units, tally);
            k.keep(r.units);
            for (const u of r.units) if (u.mode === 'static') sizes.push(u.sy);
        }
        // slab-sized re-meshes only (a new slab may split out when the plank crosses into it)
        expect(sizes.length).toBeGreaterThan(5);
        const columns = sizes.filter((s) => s === STATIC_REGION.y).length;
        expect(columns).toBeLessThanOrEqual(svc.hotSlabs.size - 1);
        expect(sizes.filter((s) => s === SLAB).length).toBeGreaterThan(5);
        // and every unit, split or not, still has exactly the faces of its slabs meshed one by one,
        // in a box spanning exactly its slabs with faces
        expect(tally.same).toBe(tally.units);
        expect(tally.boxesRight).toBe(tally.boxes);
    }, 300_000);

    it('a split-out slab goes with its tile when the cameras leave', () => {
        const { svc, k, w, focus } = settledValley(30);
        let y = 30;
        for (; y > -10; y -= 0.05) {
            const r = svc.frame(
                1000,
                0,
                'coverage50',
                false,
                states([{ e: plank, x: w.x, y, z: w.z }]),
                undefined,
                0,
                focus
            );
            k.keep(r.units);
            if (r.stats.dynStaticOverlaps > 0) break;
        }
        const hot = [...svc.hotSlabs][0];
        expect(k.units.has(hot)).toBe(true);
        // walk 80 m away: the tile is let go, its slab unit dropped, and nothing split is left there
        const far = new Float32Array([focus[0] + 80, focus[1]]);
        const none = states([]);
        for (let f = 0; f < 300; f++)
            k.keep(
                svc.frame(2000 + f, 0, 'coverage50', false, none, undefined, 0, far, undefined, 0, stream.lowRadius!)
                    .units
            );
        const [hx, , hz] = unpackRegion(hot);
        expect(svc.builtTiles.some((t) => t.ti === hx && t.tk === hz)).toBe(false);
        expect(k.units.has(hot)).toBe(false);
        expect(svc.hotSlabs.has(hot)).toBe(false);
    }, 300_000);

    it('the far lattice: the whole Valley at 40 cm in 25.6 m columns, 156 meshes', async () => {
        // the real worker module at the far lattice's size, with a stand-in for its global scope
        const replies: FromWorker[] = [];
        const scope = {
            postMessage: (m: FromWorker) => replies.push(m),
            onmessage: null as null | ((e: { data: ToWorker }) => unknown)
        };
        vi.stubGlobal('self', scope);
        try {
            vi.resetModules();
            await import('../../src/workers/voxel-worker.ts');
            const init: ToWorker = {
                type: 'init',
                cellCm: stream.farCm,
                seed: 1,
                level: 'valley',
                objects: [],
                world: true,
                far: true
            };
            await scope.onmessage!({ data: init });
            const ready = replies.find((r) => r.type === 'ready');
            expect(ready?.type).toBe('ready');
            if (ready?.type !== 'ready') return;
            const units = ready.units.filter((u) => u.quads > 0);
            const meshes = meshesOf(units);
            // measured: 100 units, 156 meshes; the 12.8 m tall units drew 298 (234 units), the same
            // 756,348 triangles. Two meshes of margin.
            expect(meshes).toBeLessThanOrEqual(158);
            expect(units.length).toBeLessThanOrEqual(101);
            expect(units.every((u) => u.sy * stream.farCm === 5120)).toBe(true);
        } finally {
            vi.unstubAllGlobals();
            vi.resetModules();
            delete (globalThis as { __UE_CELL_CM__?: number }).__UE_CELL_CM__;
        }
    }, 300_000);
});
