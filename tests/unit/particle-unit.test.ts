/**
 * Particles are drawn in a render unit of their own (#161 follow-up c). Leaves and splashes blow
 * through the air, and each 1.6 m dynamic region they passed through got a render unit made, then
 * freed two seconds after they left: in 30 s of an idle yard, 640 of the 654 dynamic units made were
 * for particle cells. Now the cells the particles win are left out of the regions' meshes (they stay
 * solid there, so the faces between a particle and its neighbour are culled as before) and one unit
 * with a fixed key draws them all, its box the regions they are in.
 *
 * This drives the worker's service on the yard and the renderer on PlayCanvas's null graphics device,
 * against the same service with the split turned off (everything in the regions, as before).
 */

import { AppBase, AppOptions, Layer, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { TREE_STATE, TREE_SWAY } from '../../src/assets/forestry.ts';
import { YARD_FORESTRY } from '../../src/levels/timber-yard.ts';
import { roadT, routeToWorld, valleyLevel } from '../../src/levels/valley.ts';
import { DYNAMIC_EMPTY_MS, VoxelRenderer } from '../../src/render/voxel-renderer.ts';
import { createLabEntities } from '../../src/sim/lab-entities.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { DYNAMIC_REGION, STATIC_REGION } from '../../src/voxels/dirty.ts';
import { GRID_SIZE } from '../../src/voxels/grid.ts';
import { M, voxel } from '../../src/voxels/palette.ts';
import { VoxelWorld } from '../../src/voxels/world.ts';
import { PARTICLE_UNIT_KEY, STATE_STRIDE } from '../../src/workers/protocol.ts';
import type { UnitMesh } from '../../src/workers/protocol.ts';
import { VoxelService } from '../../src/workers/voxel-service.ts';

beforeAll(() => initPhysics());

const entities = createLabEntities().entities.filter((e) => e.asset.parts.length > 0);
const bucket = entities.find((e) => e.name === 'bucket')!;
const BX = 0.5;
const BY = 2;
const BZ = 2;

/** Every object's state with only the bucket shown, at (bx, by, BZ). */
function states(bx = BX, by = BY): Float64Array {
    const s = new Float64Array(entities.length * STATE_STRIDE);
    const o = entities.indexOf(bucket) * STATE_STRIDE;
    s[o] = 1;
    s[o + 1] = bx;
    s[o + 2] = by;
    s[o + 3] = BZ;
    s[o + 7] = 1;
    return s;
}

/** Particle colours: two palette values no bucket face has, so a face's colour says a particle drew it. */
const LEAF = [voxel(M.Splash, 0), voxel(M.Snow, 1)];

/**
 * Particles for frame `f`: a cloud drifting along +x through many regions, some in the air, some
 * against the bucket, some packed together (shared faces), some on region borders.
 */
function particles(f: number): { pts: Float32Array; count: number } {
    const list: number[] = [];
    const push = (x: number, y: number, z: number, v: number) => list.push(x, y, z, v);
    const drift = f * 0.4;
    for (let n = 0; n < 60; n++) {
        const x = -6 + drift + (n % 10) * 0.37;
        const y = 1.2 + Math.floor(n / 10) * 0.29;
        const z = -3 + ((n * 7) % 11) * 0.31;
        push(x, y, z, LEAF[n & 1]);
    }
    // a packed clump (adjacent cells: their shared faces are culled)
    for (let n = 0; n < 8; n++)
        push(3 + (n & 1) * GRID_SIZE, 1 + ((n >> 1) & 1) * GRID_SIZE, (n >> 2) * GRID_SIZE, LEAF[0]);
    // on a region border (1.6 m blocks): either side of x = 1.6 m
    const border = DYNAMIC_REGION * GRID_SIZE;
    push(border - GRID_SIZE / 2, 1.5, 0.5, LEAF[1]);
    push(border + GRID_SIZE / 2, 1.5, 0.5, LEAF[0]);
    // against the bucket's side and resting in its mouth (cells the bucket shares a face with)
    for (let n = 0; n < 6; n++) push(BX + 0.16 + n * GRID_SIZE * 0.5, BY + 0.1, BZ, LEAF[1]);
    for (let n = 0; n < 4; n++) push(BX + (n - 2) * GRID_SIZE, BY + 0.28, BZ, LEAF[0]);
    return { pts: new Float32Array(list), count: list.length / 4 };
}

function renderer(now: () => number): VoxelRenderer {
    const canvas = {
        width: 64,
        height: 64,
        style: {},
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 64, height: 64 })
    } as unknown as HTMLCanvasElement;
    const app = new AppBase(canvas);
    const o = new AppOptions();
    o.graphicsDevice = new NullGraphicsDevice(canvas);
    o.componentSystems = [RenderComponentSystem];
    app.init(o);
    return new VoxelRenderer(app, new Layer({ name: 'world' }), undefined, false, now);
}

/**
 * Every dynamic face drawn, as one entry per cell face: axis, side, cell and colour. Quads are
 * broken into cells, so faces compare the same however greedy merging grouped them.
 */
function cellFaces(units: Iterable<UnitMesh>): Map<string, number> {
    const faces = new Map<string, number>();
    const g = (x: number) => Math.round(x / GRID_SIZE);
    for (const u of units)
        for (const c of u.classes) {
            for (let q = 0; q < c.vertexCount; q += 4) {
                const p = c.positions;
                const n = c.normals;
                const a = n[q * 3] !== 0 ? 0 : n[q * 3 + 1] !== 0 ? 1 : 2;
                const sign = n[q * 3 + a];
                const lo = [Infinity, Infinity, Infinity];
                const hi = [-Infinity, -Infinity, -Infinity];
                for (let v = q; v < q + 4; v++)
                    for (let k = 0; k < 3; k++) {
                        lo[k] = Math.min(lo[k], g(p[v * 3 + k]));
                        hi[k] = Math.max(hi[k], g(p[v * 3 + k]));
                    }
                const rgb = `${c.colors[q * 4]},${c.colors[q * 4 + 1]},${c.colors[q * 4 + 2]}`;
                const [u1, v1] = [0, 1, 2].filter((k) => k !== a);
                for (let i = lo[u1]; i < hi[u1]; i++)
                    for (let j = lo[v1]; j < hi[v1]; j++) {
                        const cell = [0, 0, 0];
                        cell[a] = lo[a];
                        cell[u1] = i;
                        cell[v1] = j;
                        const key = `${a}${sign > 0 ? '+' : '-'} ${cell.join(',')} ${rgb}`;
                        faces.set(key, (faces.get(key) ?? 0) + 1);
                    }
            }
        }
    return faces;
}

/** A service drawing the bucket and particles over the yard, with what it last sent per dynamic unit. */
function rig(split: boolean) {
    const svc = new VoxelService(new Set([bucket.id]));
    if (!split) svc.world.splitId = -1;
    let frame = 1;
    const r = renderer(() => (frame * 1000) / 30);
    r.apply(svc.build(1, 'yard').units);
    const live = new Map<number, UnitMesh>();
    const step = (f: number, withParticles = true, bx = BX, make = particles, by = BY) => {
        const p = withParticles ? make(f) : { pts: new Float32Array(0), count: 0 };
        const units = svc.frame(++frame, frame / 30, 'coverage50', false, states(bx, by), p.pts, p.count).units;
        for (const u of units)
            if (u.mode === 'dynamic') {
                if (u.quads > 0) live.set(u.key, u);
                else live.delete(u.key);
            }
        r.apply(units);
        return units;
    };
    return { svc, r, live, step };
}

describe('particles are drawn in a unit of their own (#161)', { timeout: 180_000 }, () => {
    it('draws the same dynamic faces as one mesh per region did, every frame, with the particles in one unit and no region drawing a particle cell', () => {
        const a = rig(true);
        const b = rig(false);
        let checked = 0;
        for (let f = 0; f < 24; f++) {
            a.step(f);
            b.step(f);
            const fa = cellFaces(a.live.values());
            const fb = cellFaces(b.live.values());
            expect(fa.size, `frame ${f}: faces`).toBe(fb.size);
            for (const [k, n] of fb) expect(fa.get(k), `frame ${f}: face ${k}`).toBe(n);
            // the particle unit draws only leaf colours, and no region draws one
            const pu = a.live.get(PARTICLE_UNIT_KEY);
            expect(pu, `frame ${f}: the particle unit is drawn`).toBeDefined();
            const particleFaces = cellFaces([pu!]);
            const otherFaces = cellFaces([...a.live.values()].filter((u) => u.key !== PARTICLE_UNIT_KEY));
            const colourOf = (k: string) => k.split(' ')[2];
            const leafColours = new Set([...particleFaces.keys()].map(colourOf));
            const bucketColours = new Set([...otherFaces.keys()].map(colourOf));
            expect(leafColours.size, `frame ${f}: leaf colours`).toBe(2);
            for (const c of leafColours)
                expect(bucketColours.has(c), `frame ${f}: a region draws leaf colour ${c}`).toBe(false);
            checked += particleFaces.size;
        }
        expect(checked, 'particle faces compared').toBeGreaterThan(24 * 200);
    });

    it('particles drifting through 25 regions make no region units: one particle unit, against one made and freed per region without the split', () => {
        const dt = 1000 / 30;
        const count = (split: boolean) => {
            const { r, step, svc } = rig(split);
            step(0, false);
            const start = { ...r.churn };
            for (let f = 0; f < 40; f++) step(f);
            // gone: emptied, and freed once they have stayed empty long enough
            for (let f = 0; f < Math.ceil(DYNAMIC_EMPTY_MS / dt) + 3; f++) step(0, false);
            return {
                created: r.churn.created - start.created,
                destroyed: r.churn.destroyed - start.destroyed,
                units: r.totals().dynamicUnits,
                stats: { ...svc.particleStats }
            };
        };
        const on = count(true);
        const off = count(false);
        // the bucket's own units are the same either way and were made before the count started
        expect(on.created, 'units made with the split').toBe(1);
        expect(on.destroyed, 'the particle unit is freed once the particles are gone').toBe(1);
        expect(off.created, 'units made without the split').toBeGreaterThan(25);
        expect(on.units, 'units left').toBe(off.units);
        expect(on.stats.cells, 'no particle cells left').toBe(0);
    });

    it("the particle unit's box is the regions its particles are in, and covers every vertex it draws", () => {
        const { svc, r, step, live } = rig(true);
        type U = {
            meshes: {
                aabb: { getMin(): { x: number; y: number; z: number }; getMax(): { x: number; y: number; z: number } };
            }[];
        };
        const units = (r as unknown as { dynUnits: Map<number, U> }).dynUnits;
        for (let f = 0; f < 20; f++) {
            step(f);
            const m = live.get(PARTICLE_UNIT_KEY)!;
            const st = svc.particleStats;
            expect(st.size, `frame ${f}: size`).toEqual([m.sx, m.sy, m.sz]);
            expect(st.cells, `frame ${f}: particle cells`).toBeGreaterThan(50);
            expect(st.quads, `frame ${f}: quads`).toBe(m.quads);
            const box = units.get(PARTICLE_UNIT_KEY)!.meshes[0].aabb;
            const lo = box.getMin();
            const hi = box.getMax();
            // the box is exactly the cells the worker sent (multiples of a region)
            const eps = 1e-6;
            const want = [m.minI, m.minJ, m.minK, m.minI + m.sx, m.minJ + m.sy, m.minK + m.sz].map(
                (c) => c * GRID_SIZE
            );
            const got = [lo.x, lo.y, lo.z, hi.x, hi.y, hi.z];
            for (let k = 0; k < 6; k++) expect(Math.abs(got[k] - want[k]), `frame ${f}: box ${k}`).toBeLessThan(eps);
            for (const n of [m.minI, m.minJ, m.minK, m.sx, m.sy, m.sz])
                expect(n % DYNAMIC_REGION === 0, `whole regions: ${n}`).toBe(true);
            for (const c of m.classes)
                for (let v = 0; v < c.vertexCount; v++) {
                    const x = c.positions[v * 3];
                    const y = c.positions[v * 3 + 1];
                    const z = c.positions[v * 3 + 2];
                    expect(
                        x >= lo.x - eps &&
                            x <= hi.x + eps &&
                            y >= lo.y - eps &&
                            y <= hi.y + eps &&
                            z >= lo.z - eps &&
                            z <= hi.z + eps,
                        `frame ${f}: vertex ${x},${y},${z} outside the box`
                    ).toBe(true);
                }
            // and it moves with them: the cloud drifts 0.4 m a frame along x
            if (f === 0) expect(m.minI * GRID_SIZE).toBeLessThan(-5);
            if (f === 19) expect(m.minI * GRID_SIZE).toBeGreaterThan(-1);
        }
    });

    it('particles resting on the bucket while it sinks away from them: their faces follow what is next to them, the same as one mesh per region', () => {
        // particles one cell above every top cell of the bucket, then the bucket sinks a cell a
        // frame: the particles never change and never share a cell with it, so only the bucket's
        // regions are dirty, and the particle unit has to be re-meshed with them
        const a = rig(true);
        const b = rig(false);
        a.step(0, false);
        const top = new Map<string, number[]>();
        const w = a.svc.world;
        for (const key of w.objectCells(bucket.id).keys()) {
            const c = w.chunks[Math.floor(key / 4096)];
            const li = key % 4096;
            const i = c.cx * 16 + (li & 15);
            const k = c.cz * 16 + ((li >> 4) & 15);
            const j = c.cy * 16 + (li >> 8);
            const col = `${i},${k}`;
            if (!top.has(col) || top.get(col)![1] < j) top.set(col, [i, j, k]);
        }
        const list: number[] = [];
        let n = 0;
        for (const [i, j, k] of top.values())
            list.push((i + 0.5) * GRID_SIZE, (j + 1.5) * GRID_SIZE, (k + 0.5) * GRID_SIZE, LEAF[n++ & 1]);
        const resting = () => ({ pts: new Float32Array(list), count: list.length / 4 });
        // 12 cells at 10 cm, more at 5 cm
        expect(list.length / 4, 'particles on the rim').toBeGreaterThan(8);
        b.step(0, false);
        for (let f = 0; f < 6; f++) {
            const by = BY - f * GRID_SIZE;
            a.step(f, true, BX, resting, by);
            b.step(f, true, BX, resting, by);
            const fa = cellFaces(a.live.values());
            const fb = cellFaces(b.live.values());
            expect(fa.size, `frame ${f}: faces`).toBe(fb.size);
            for (const [k, m] of fb) expect(fa.get(k), `frame ${f}: face ${k}`).toBe(m);
        }
    });

    it('a cell that stays the same value but passes between a particle and an object is re-meshed', () => {
        const w = new VoxelWorld();
        const P = 990;
        w.addObject(P, 0);
        w.addObject(7, 1); // wins over the particles
        w.splitId = P;
        const v = LEAF[0];
        const pt = new Float32Array([0.52, 0.52, 0.52, v]);
        w.rasterizePoints(P, pt, 1, 0);
        w.resolve();
        expect(w.splitCells.size, 'the particle holds the cell').toBe(1);
        for (const c of w.chunks) c.dynDirty = false;
        w.splitChanged = false;
        // the object takes the cell, with the same value: what is drawn stays, who draws it changes
        w.rasterizePoints(7, pt, 1, 1);
        w.resolve();
        expect(w.splitCells.size, 'the object holds the cell').toBe(0);
        expect(w.splitChanged).toBe(true);
        expect(
            w.chunks.some((c) => c.dynDirty),
            'its region is re-meshed (it draws the cell now)'
        ).toBe(true);
    });
});

describe('a particle inside the static world is dropped, the ground draws it (#161)', { timeout: 180_000 }, () => {
    it('a leaf in a ground cell takes nothing from the ground; one above it is drawn', () => {
        const w = new VoxelWorld();
        w.addObject(990, 0);
        w.splitId = 990;
        const ground = voxel(M.Grass);
        for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) w.setStatic(i, 0, k, ground);
        w.resolve();
        for (const c of w.chunks) c.staticDirty = false;
        const g = GRID_SIZE;
        // one in a ground cell, one in the cell above it
        const pts = new Float32Array([1.5 * g, 0.5 * g, 1.5 * g, LEAF[0], 2.5 * g, 1.5 * g, 1.5 * g, LEAF[1]]);
        w.rasterizePoints(990, pts, 2, 0);
        w.resolve();
        expect(w.objectCellCount(990), 'only the one above the ground').toBe(1);
        expect(w.valueAt(1, 0, 1), 'the ground draws its cell').toBe(ground);
        expect(w.valueAt(2, 1, 1), 'the leaf above it is drawn').toBe(LEAF[1]);
        expect(w.splitOverrideChanges, 'no particle took a static cell').toBe(0);
        expect(
            w.chunks.some((c) => c.staticDirty),
            'the ground is not re-meshed'
        ).toBe(false);
    });

    it('leaves blowing in and out of the yard ground re-mesh no static unit', () => {
        const svc = new VoxelService(new Set([bucket.id]));
        svc.build(1, 'yard');
        let rebuilt = 0;
        let drawn = 0;
        for (let f = 0; f < 20; f++) {
            // a row of leaves sweeping down through the ground surface and back up
            const list: number[] = [];
            const y = 0.3 - Math.abs(10 - f) * 0.05;
            for (let n = 0; n < 40; n++)
                list.push(-3 + n * 0.13, y + (n % 3) * GRID_SIZE, 1 + (n % 5) * 0.2, LEAF[n & 1]);
            const st = svc.frame(
                f + 2,
                f / 30,
                'coverage50',
                false,
                states(),
                new Float32Array(list),
                list.length / 4
            ).stats;
            rebuilt += st.staticRebuilt;
            drawn += svc.particleStats.cells;
        }
        expect(drawn, 'leaves were drawn').toBeGreaterThan(100);
        expect(svc.world.splitOverrideChanges, 'no leaf took a ground cell').toBe(0);
        expect(rebuilt, 'static units re-meshed').toBe(0);
    });
});

describe('regions holding only particles are not meshed (#161)', { timeout: 300_000 }, () => {
    it('particles drifting through the air past 25 regions mesh no region; the particle unit draws them', () => {
        const { svc, step, live } = rig(true);
        step(0, false);
        const cloud = (f: number) => {
            const list: number[] = [];
            for (let n = 0; n < 60; n++)
                list.push(
                    -6 + f * 0.4 + (n % 10) * 0.37,
                    1.2 + Math.floor(n / 10) * 0.29,
                    -3 + ((n * 7) % 11) * 0.31,
                    LEAF[n & 1]
                );
            return { pts: new Float32Array(list), count: list.length / 4 };
        };
        const before = svc.dynamicMeshed;
        const seen = new Set<number>();
        for (let f = 0; f < 30; f++) {
            step(f, true, BX, cloud);
            expect(live.get(PARTICLE_UNIT_KEY), `frame ${f}: the particle unit is drawn`).toBeDefined();
            for (const key of (svc as unknown as { particleRegions: Set<number> }).particleRegions) seen.add(key);
        }
        expect(seen.size, 'regions the particles passed through').toBeGreaterThan(25);
        expect(svc.dynamicMeshed - before, 'regions meshed').toBe(0);
    });
});

describe('the per-chunk particle counts stay right (#161)', { timeout: 600_000 }, () => {
    const drawable = createLabEntities().entities.filter((e) => e.asset.parts.length > 0);
    const at = (s: Float64Array, name: string, x: number, y: number, z: number, shown = 1) => {
        const o = drawable.findIndex((e) => e.name === name) * STATE_STRIDE;
        s[o] = shown;
        s[o + 1] = x;
        s[o + 2] = y;
        s[o + 3] = z;
        s[o + 7] = 1;
        return o;
    };
    /** A cloud of n particles round (x, y, z), spread `r` m, moved along by frame f. */
    const cloud = (x: number, y: number, z: number, r: number, f: number, n = 400) => {
        const list: number[] = [];
        for (let i = 0; i < n; i++) {
            const a = i * 2.399 + f * 0.13;
            const d = r * Math.sqrt((i + 0.5) / n);
            list.push(
                x + d * Math.cos(a),
                y + ((i * 37) % 100) / 100 - 0.5 + Math.sin(f * 0.3 + i) * 0.2,
                z + d * Math.sin(a),
                LEAF[i & 1]
            );
        }
        return new Float32Array(list);
    };

    it('the Timber Yard: leaves through a stand tree felled, regrown and leaning, the bucket through them, then gone', () => {
        const svc = new VoxelService();
        svc.build(1, 'yard');
        const w = svc.world;
        const s = new Float64Array(drawable.length * STATE_STRIDE);
        const t = YARD_FORESTRY.trees[2];
        const g = YARD_FORESTRY.ground(t.x, t.z);
        const tree = at(s, 'tree-2', t.x, g, t.z);
        const problems: string[] = [];
        let f = 0;
        let most = 0;
        const run = (frames: number, what: (f: number) => void, pts: (f: number) => Float32Array | null) => {
            for (let k = 0; k < frames; k++, f++) {
                what(f);
                const p = pts(f);
                svc.frame(f, f / 30, 'coverage50', false, s, p ?? undefined, p ? p.length / 4 : 0);
                most = Math.max(most, w.splitCells.size);
                for (const e of w.checkSplit()) problems.push(`frame ${f}: ${e}`);
            }
        };
        // leaves round the crown and down into the ground, the bucket swinging through them
        const leaves = (f: number) => cloud(t.x, g + 1 + (f % 20) * 0.2, t.z, 2.5, f);
        const swing = (f: number) => at(s, 'bucket', t.x - 2 + (f % 16) * 0.25, g + 1.5, t.z + 0.3);
        run(20, swing, leaves);
        // felled: the crown leaves the static world (leaves that were in it are drawn now)
        run(
            10,
            (f) => {
                swing(f);
                s[tree + 8 + TREE_STATE] = 1;
            },
            leaves
        );
        // regrown: the crown comes back under the leaves
        run(
            10,
            (f) => {
                swing(f);
                s[tree + 8 + TREE_STATE] = 0;
            },
            leaves
        );
        // leaning: the static tree goes, its marker draws it tilted
        run(
            10,
            (f) => {
                swing(f);
                s[tree + 8 + TREE_SWAY] = 0.6;
            },
            leaves
        );
        // a long gap (Voxels: Off, then on again: no voxel frames, then everything has moved at once)
        run(
            1,
            () => {
                s[tree + 8 + TREE_SWAY] = 0;
                at(s, 'bucket', t.x + 3, g + 0.4, t.z - 1);
            },
            (f) => cloud(t.x + 4, g + 0.5, t.z - 2, 3, f + 500)
        );
        // the bucket removed, then the particles gone
        run(
            5,
            () => at(s, 'bucket', 0, 0, 0, 0),
            (f) => cloud(t.x + 4, g + 0.5, t.z - 2, 3, f)
        );
        run(
            3,
            () => undefined,
            () => null
        );
        expect(most, 'particle cells at the most').toBeGreaterThan(200);
        expect(problems).toEqual([]);
        expect(w.splitCells.size).toBe(0);
        expect(w.chunks.every((c) => c.splitCount === 0)).toBe(true);
    });

    it('the Valley: leaves over streamed tiles as they are let go and built again', () => {
        const svc = new VoxelService(new Set([bucket.id]));
        svc.build(1, 'valley');
        const w = svc.world;
        const p = routeToWorld(30, roadT(30));
        const near = new Float32Array([p.x, p.z]);
        const far = new Float32Array([p.x + 120, p.z]);
        const radius = valleyLevel.stream!.lowRadius!;
        const none = new Float64Array(drawable.length * STATE_STRIDE);
        const problems: string[] = [];
        let most = 0;
        let f = 0;
        // the near tiles round the start, then leaves on and in the ground there
        const frame = (focus: Float32Array, pts: Float32Array | null) => {
            svc.frame(
                f,
                f / 30,
                'coverage50',
                false,
                none,
                pts ?? undefined,
                pts ? pts.length / 4 : 0,
                focus,
                undefined,
                0,
                radius
            );
            f++;
            most = Math.max(most, w.splitCells.size);
            for (const e of w.checkSplit()) problems.push(`frame ${f}: ${e}`);
        };
        for (let k = 0; k < 150; k++) frame(near, null);
        const tiles = svc.builtTiles.length;
        // find the ground height under the start: the leaves sit on it and sink into it
        let gy = 40;
        while (
            gy > -10 &&
            w.staticAt(Math.floor(p.x / GRID_SIZE), Math.floor(gy / GRID_SIZE), Math.floor(p.z / GRID_SIZE)) === 0
        )
            gy -= GRID_SIZE;
        const leaves = (k: number) => cloud(p.x, gy + 0.2, p.z, 6, k, 800);
        for (let k = 0; k < 20; k++) frame(near, leaves(k));
        // the cameras leave: those tiles are let go under the leaves (the ground under them goes)
        for (let k = 0; k < 250; k++) frame(far, leaves(20 + k));
        const tileM = STATIC_REGION.x * GRID_SIZE;
        const [ti, tk] = [Math.floor(p.x / tileM), Math.floor(p.z / tileM)];
        const gone = !svc.builtTiles.some((t) => t.ti === ti && t.tk === tk);
        // and come back: built again under them
        for (let k = 0; k < 250; k++) frame(near, leaves(300 + k));
        frame(near, null);
        expect(tiles, 'near tiles built').toBeGreaterThan(10);
        expect(gone, 'the start tile was let go').toBe(true);
        expect(most, 'particle cells at the most').toBeGreaterThan(300);
        expect(problems).toEqual([]);
        expect(w.splitCells.size).toBe(0);
    });
});
