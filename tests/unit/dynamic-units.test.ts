/**
 * Dynamic voxel units are freed when everything moving has left them (#105). A unit is a block of
 * the grid (DYNAMIC_REGION cells a side) drawn as one entity with a mesh per surface class; one is
 * made when a moving thing enters a block. They used to be kept for good once made, so render units
 * (meshes, GPU buffers) piled up wherever anything had ever moved: in the Valley, two walks along
 * the road took them from 99 to 251. Now an emptied unit is destroyed on the main thread, and the
 * worker forgets it until something moves into it again.
 *
 * This drives the real pieces: the worker's service meshing the yard and a bucket, and the renderer
 * on PlayCanvas's null graphics device.
 */

import { AppBase, AppOptions, Layer, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { beforeAll, describe, expect, it } from 'vitest';

import { DYNAMIC_EMPTY_MS, VoxelRenderer } from '../../src/render/voxel-renderer.ts';
import { createLabEntities } from '../../src/sim/lab-entities.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { DYNAMIC_REGION } from '../../src/voxels/dirty.ts';
import { GRID_SIZE } from '../../src/voxels/grid.ts';
import { STATE_STRIDE } from '../../src/workers/protocol.ts';
import { VoxelService } from '../../src/workers/voxel-service.ts';

beforeAll(() => initPhysics());

const entities = createLabEntities().entities.filter((e) => e.asset.parts.length > 0);
const crate = entities.find((e) => e.name === 'bucket')!;

/** Every object's state with only the bucket shown, at (x, y, z). */
function crateAt(x: number, y: number, z: number): Float64Array {
    const s = new Float64Array(entities.length * STATE_STRIDE);
    const o = entities.indexOf(crate) * STATE_STRIDE;
    s[o] = 1;
    s[o + 1] = x;
    s[o + 2] = y;
    s[o + 3] = z;
    s[o + 7] = 1;
    return s;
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

describe('dynamic voxel units are freed when emptied (#105)', () => {
    /** A worker service drawing only the bucket over the yard, and a renderer fed its frames. */
    function rig() {
        const svc = new VoxelService(new Set([crate.id]));
        let frame = 1;
        const r = renderer(() => (frame * 1000) / 60);
        r.apply(svc.build(1, 'yard', undefined, false).units);
        const at = (x: number) => r.apply(svc.frame(++frame, frame / 60, 'coverage50', false, crateAt(x, 3, 2)).units);
        const known = () => (svc as unknown as { knownDynamic: Set<number> }).knownDynamic.size;
        return { r, at, known };
    }
    const block = DYNAMIC_REGION * GRID_SIZE;

    it('a bucket carried through 12 units and back: once they have stayed empty for DYNAMIC_EMPTY_MS, the dynamic units are back to the count they started at', () => {
        const { r, at, known } = rig();
        at(0);
        const start = { units: r.totals().dynamicUnits, known: known() };
        expect(start.units, 'the bucket is drawn').toBeGreaterThan(0);
        let most = 0;
        type U = { meshes: { vertexBuffer: unknown; indexBuffer: unknown[] }[]; instances: { visible: boolean }[] };
        const inner = r as unknown as { dynUnits: Map<number, U>; emptyDyn: Set<U> };
        const seen = new Set<U>();
        let waitingSeen = 0;
        // out along x, a quarter of a unit a frame, and back
        const path = [...Array(49).keys()].map((i) => (i * block) / 4);
        for (const x of [...path, ...path.reverse()]) {
            at(x);
            most = Math.max(most, r.totals().dynamicUnits);
            for (const u of inner.dynUnits.values()) seen.add(u);
            // a unit waiting out its time draws nothing (no trail behind what moved on)
            for (const u of inner.emptyDyn) {
                waitingSeen++;
                expect(
                    u.instances.some((mi) => mi.visible),
                    'a waiting unit is hidden'
                ).toBe(false);
            }
        }
        expect(waitingSeen).toBeGreaterThan(0);
        const justBack = r.totals();
        const wait = Math.ceil(DYNAMIC_EMPTY_MS / (1000 / 60)) + 2;
        for (let i = 0; i < wait; i++) at(0);
        console.info(
            `dynamic units: ${start.units} at the start, at most ${most} on the way, ${justBack.dynamicUnits} ` +
                `just back (${justBack.pendingEmpty} empty, waiting), ${r.totals().dynamicUnits} after ` +
                `${wait} frames; made ${r.churn.created}, freed ${r.churn.destroyed}`
        );
        expect(r.totals().dynamicUnits).toBe(start.units);
        expect(r.totals().pendingEmpty).toBe(0);
        // every unit freed let go of its meshes' GPU buffers
        const freed = [...seen].filter((u) => ![...inner.dynUnits.values()].includes(u));
        expect(freed.length).toBeGreaterThan(10);
        for (const u of freed)
            for (const m of u.meshes) {
                expect(m.vertexBuffer, 'a freed mesh has no vertex buffer').toBeNull();
                expect(m.indexBuffer.length, 'nor index buffers').toBe(0);
            }
        expect(known(), "the worker's list of units too").toBe(start.known);
        // on the way, only what it spans plus what it left in the last DYNAMIC_EMPTY_MS
        expect(most).toBeLessThanOrEqual(start.units + 4 * Math.ceil(wait / 4 + 1));
        expect(r.churn.destroyed).toBeGreaterThan(10);
    });

    it('a bucket jiggling across a unit border every frame: its units are kept, not made and freed', () => {
        const { r, at } = rig();
        at(block - 0.3);
        const made = r.churn.created;
        for (let i = 0; i < 300; i++) at(i % 2 ? block + 0.3 : block - 0.3);
        console.info(
            `jiggling over a border for 300 frames: ${r.churn.created - made} made, ${r.churn.destroyed} freed`
        );
        expect(r.churn.created - made).toBeLessThanOrEqual(4);
        expect(r.churn.destroyed).toBe(0);
    });
});
