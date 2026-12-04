/**
 * Dirty-work collection shared by the GPU renderer and headless benchmarks: which static regions
 * and which dynamic chunks need re-meshing after a voxel frame. Clears the chunk flags.
 */

import { CHUNK_SIZE, GRID_SIZE } from './grid.ts';
import type { VoxelWorld } from './world.ts';

/**
 * Static mesh region (one render unit), expressed in cells. On the near lattices it is a whole tile
 * column: 6.4 m across and 51.2 m tall, from 12.8 m below the origin (every level lies inside, so a
 * tile is one unit, at most three draws: one per surface class). It was 3.2 m tall, three to four
 * units a tile in the Valley (#109). The far lattice of a streamed level (cells over 20 cm) uses
 * 25.6 m columns, the same height (they were 12.8 m tall). `y0` is where region 0 starts (cells).
 *
 * Hot slabs: a moving object that sinks into the ground changes which static faces show, so its
 * unit is re-meshed and re-uploaded. A whole column would cost more than the old 3.2 m unit there,
 * so the first time that happens in a 3.2 m slab (SLAB) of a column, the slab is split out into a
 * unit of its own and stays split until its tile is let go: later changes re-mesh only the slab.
 *
 * Units are meshed as cubes of DYNAMIC_REGION (1.6 m) from their corner, and `y0`, the heights and
 * SLAB are multiples of it, so the faces are exactly those of the old 3.2 m units: only how they
 * are grouped into draws changed.
 */
const cellsFor = (metres: number) => Math.max(CHUNK_SIZE, Math.round(metres / GRID_SIZE / CHUNK_SIZE) * CHUNK_SIZE);
const FAR_LATTICE = GRID_SIZE > 0.2;
export const STATIC_REGION = FAR_LATTICE
    ? { x: cellsFor(25.6), y: cellsFor(51.2), z: cellsFor(25.6), y0: -cellsFor(12.8) }
    : { x: cellsFor(6.4), y: cellsFor(51.2), z: cellsFor(6.4), y0: -cellsFor(12.8) };
/** A hot slab's height (cells); the far lattice draws no objects and never splits. */
export const SLAB = cellsFor(3.2);
/** The old unit height (3.2 m near, 12.8 m far): a unit's bounds span its bands of this with faces. */
export const BOUNDS_STEP = FAR_LATTICE ? cellsFor(12.8) : SLAB;
/** Column units' region y index is offset by this (slab units use their own slab index). */
export const COLUMN_Y = 256;
/** Does this static region key name a whole column (else a split-out slab)? */
export function isColumnKey(key: number): boolean {
    return FAR_LATTICE || unpackRegion(key)[1] >= COLUMN_Y / 2;
}

/** Dynamic render unit: 1.6 m cubes, expressed in cells (groups several 16^3 chunks). */
export const DYNAMIC_REGION = cellsFor(1.6);

export function regionKey(x: number, y: number, z: number): number {
    return (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
}

export function unpackRegion(key: number): [number, number, number] {
    const z = (key % 1024) - 512;
    const y = (Math.floor(key / 1024) % 1024) - 512;
    const x = Math.floor(key / 1048576) - 512;
    return [x, y, z];
}

export interface DirtyWork {
    staticRegions: number[];
    /** Dynamic regions to re-mesh; `dynamicHasContent` is parallel: any dynamic cell inside. */
    dynamicRegions: number[];
    dynamicHasContent: boolean[];
}

/**
 * `hot`: the split-out slabs (region keys from slabKey), kept by the caller; a chunk whose override
 * changed adds its slab here, and its column is re-meshed once without it.
 */
export function collectDirty(world: VoxelWorld, out: DirtyWork, hot: Set<number> | null = null): DirtyWork {
    const regions = new Set<number>();
    const dyn = new Map<number, boolean>();
    for (const c of world.chunks) {
        if (c.staticDirty) {
            const x = Math.floor((c.cx * CHUNK_SIZE) / STATIC_REGION.x);
            const z = Math.floor((c.cz * CHUNK_SIZE) / STATIC_REGION.z);
            const column = regionKey(
                x,
                Math.floor((c.cy * CHUNK_SIZE - STATIC_REGION.y0) / STATIC_REGION.y) + (FAR_LATTICE ? 0 : COLUMN_Y),
                z
            );
            if (hot && !FAR_LATTICE) {
                const slab = regionKey(x, Math.floor((c.cy * CHUNK_SIZE) / SLAB), z);
                if (c.hot && !hot.has(slab)) {
                    hot.add(slab);
                    regions.add(column);
                }
                regions.add(hot.has(slab) ? slab : column);
            } else regions.add(column);
            c.staticDirty = false;
            c.hot = false;
        }
        if (c.dynDirty) {
            const key = regionKey(
                Math.floor((c.cx * CHUNK_SIZE) / DYNAMIC_REGION),
                Math.floor((c.cy * CHUNK_SIZE) / DYNAMIC_REGION),
                Math.floor((c.cz * CHUNK_SIZE) / DYNAMIC_REGION)
            );
            dyn.set(key, (dyn.get(key) ?? false) || c.dynCount > 0);
            c.dynDirty = false;
        }
    }
    out.staticRegions = [...regions];
    out.dynamicRegions = [...dyn.keys()];
    out.dynamicHasContent = [...dyn.values()];
    return out;
}
