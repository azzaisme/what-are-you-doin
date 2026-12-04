/**
 * The Valley — the whole journey as one continuous map (design doc §3.1; owner request: "the rest
 * of the levels, one big map"). Seven areas along one road, from the Timber Yard to the flower:
 *
 *   1 Timber Yard          take the bucket from its stump down to the old bridge
 *   2 Shallow Creek        bridge the collapsed footbridge (2.6 m)
 *   3 Forest Road          carry long beams from the log dump over the washed-out culvert (2.7 m)
 *   4 Gorge                two spans to an old stone pier in the middle (2 x 2.2 m)
 *   5 Old Industrial Works hoist a loading skid up the 1.5 m retaining wall as a ramp (#86)
 *   6 Mountain Approach    bridge the crevasse across the switchback road (2.6 m)
 *   7 Flower Summit        set the bucket down by the flower
 *
 * Each crossing runs right across the map, so the only way on is to build. The bucket is a shared,
 * essential item: lost, it comes back at the last checkpoint reached.
 *
 * The map is 224 m square, too big to hold in 5 cm voxels at once: it is streamed in tiles around the
 * cameras, and a coarse far lattice shows the rest (LevelDef.stream). The start is the Timber Yard
 * itself (same ground, pieces and props), turned 45 degrees to face up the valley.
 *
 * Route frame: u runs along the route from the creek crossing (u = 0) to the summit (u = 202), t
 * across it. Pieces placed in the route frame have local +x across (t) and local -z up the route
 * (u), like the Timber Yard's own frame.
 *
 * Pure module (no engine).
 */

import { BEAM_HALF, SKID_HALF } from '../assets/props.ts';
import { BARRIER_HALF } from '../assets/road-closure.ts';
import type { RoadClosureSpec } from '../sim/hazard-road.ts';
import type { SurgeSpec } from '../sim/hazard-surge.ts';
import { crossingFrame } from '../sim/hazards.ts';
import type { HazardSpec } from '../sim/hazards.ts';
import {
    CULVERT_PLANK0,
    CULVERT_PLANKS,
    EXTRA_BEAMS,
    RAVINE_PLANK0,
    RAVINE_PLANKS,
    SAWN_PLANK0
} from '../sim/lab-entities.ts';
import { WEATHER } from '../sim/weather.ts';
import type { WeatherZone } from '../sim/weather.ts';
import type { WinchSpot } from '../sim/winch.ts';
import { GRID_SIZE, cellCenterX, cellCenterZ, cellIndexX, cellIndexZ } from '../voxels/grid.ts';
import { pose, quatFromYawPitchRoll, quatMul } from '../voxels/math.ts';
import type { Pose } from '../voxels/math.ts';
import { M, voxel } from '../voxels/palette.ts';
import { createRasterStats } from '../voxels/rasterizer.ts';
import type { RasterStats } from '../voxels/rasterizer.ts';
import { grain, hash3, latticeShade, solid } from '../voxels/volumes.ts';
import type { MaterialField } from '../voxels/volumes.ts';
import type { ColumnRect, VoxelWorld } from '../voxels/world.ts';

import {
    OAK,
    PINE_TIERS,
    fbm,
    lerp,
    oak,
    patchShade,
    pine,
    rasterizeTerrain,
    rasterizeTerrainTile,
    rng,
    rock,
    smoothstep
} from './common.ts';
import type { RockSpot, TerrainSpec, TreeSpot } from './common.ts';
import { STAND_CROWN_RADIUS, drawStandTree } from './forestry.ts';
import type { ForestryDef } from './forestry.ts';
import { pieceVolume } from './level.ts';
import type {
    LevelBuildResult,
    LevelDef,
    LevelLayout,
    LevelStage,
    PropPlacement,
    Rect,
    StaticPiece,
    WaterSource
} from './level.ts';
import { routeSign } from './route-signs.ts';
import { nearestPath } from './side-paths.ts';
import type { SidePath } from './side-paths.ts';
import {
    BRIDGE,
    BRIDGE_X,
    BUCKET_STUMP,
    FLOOD_PEAK_Y,
    CREEK_BED_Y,
    CREEK_WATER_Y,
    WINDSOCK,
    YARD_Y,
    GOOSE_PATCH,
    creekCenterZ,
    creekHalfWidth,
    floodWashup,
    gooseAllowed,
    yardButt,
    yardHeight,
    YARD_FORESTRY,
    yardLayout,
    yardPieces,
    YARD_WINCH,
    yardProps,
    yardSideMaterial,
    yardSurfaceMaterial
} from './timber-yard.ts';
import { waterButt } from './water-butt.ts';
import { hoistPieces } from './winch.ts';

// ------------------------------------------------------------------------------- the route frame

const S2 = Math.SQRT1_2;
/** The creek crossing (the Timber Yard's old bridge), in world coordinates. */
export const ORIGIN = { x: -64, z: 62 };
export const VALLEY_BOUNDS = { minX: -112, maxX: 112, minZ: -112, maxZ: 112 };

export const routeU = (x: number, z: number) => (x - ORIGIN.x - (z - ORIGIN.z)) * S2;
export const routeT = (x: number, z: number) => (x - ORIGIN.x + (z - ORIGIN.z)) * S2;
export function routeToWorld(u: number, t: number): { x: number; z: number } {
    return { x: ORIGIN.x + (u + t) * S2, z: ORIGIN.z + (t - u) * S2 };
}
/** Turns the route frame (and the Timber Yard's frame) into the world. */
export const ROUTE_YAW = -Math.PI / 4;
const ROUTE_Q = quatFromYawPitchRoll(ROUTE_YAW, 0, 0);

/** Timber Yard frame (x along the creek, z towards the yard) to route coordinates. */
const yardU = (z: number) => -(z - creekCenterZ(BRIDGE_X));
const yardT = (x: number) => x - BRIDGE_X;
export function yardToWorld(x: number, z: number): { x: number; z: number } {
    return routeToWorld(yardU(z), yardT(x));
}
/** The world in the Timber Yard's frame (yardToWorld's inverse). */
export function worldToYard(x: number, z: number): { x: number; z: number } {
    return { x: routeT(x, z) + BRIDGE_X, z: creekCenterZ(BRIDGE_X) - routeU(x, z) };
}
/** A pose in the Timber Yard's frame, in the world. */
function fromYard(p: Pose): Pose {
    const w = yardToWorld(p.p.x, p.p.z);
    const out = pose(w.x, p.p.y, w.z);
    quatMul(ROUTE_Q, p.q, out.q);
    return out;
}

// ------------------------------------------------------------------------------- the crossings

/** The creek is the Timber Yard's creek, carried on across the valley. */
const creekU = (t: number) => yardU(creekCenterZ(t + BRIDGE_X));
const creekHW = (t: number) => creekHalfWidth(t + BRIDGE_X);
/**
 * The washed-out culvert on the forest road (#54): 3.4 m between its banks (hw), floored at `bed`,
 * so a 3.2 m beam laid along the road on the ute's wheel lines can't reach both banks. The old
 * culvert's headwalls are left at the road's edges as four concrete seats, one in each corner where
 * the road meets the ditch. Each runs from `reach` (from the ditch's centre line, in u) back into
 * its bank, and from `inner` to `outer` across the road (off its centre line over the ditch). Its
 * top is `drop` below the road at that bank. So beams seat only there, outside the ute's wheels
 * (UTE_TRACK_HALF 0.68), and a 0.15 m beam with a 0.1 m plank on it is flush with the road: the
 * wheels ride on a deck across the beams.
 *
 * Between the headwalls each bank is capped with a concrete kerb, flush with the road, its edge
 * square at the ditch's face (`kerb` deep, back into the bank). Along the kerb's foot, a concrete
 * cill at the same height squares it to the road: its face `hw` - `cill` out from the culvert's middle
 * at the road's centre line, along the road, so a deck on the headwalls (square to the road, as the
 * beams lie) ends 5 cm short of it all across and its end planks butt against it. The wheels can't
 * shove a loose end plank off the beams' ends then, as they did across the ditch's skewed face (a
 * 0.04-0.16 m gap). The gap between the cills stays wider than a beam is long.
 */
export const DITCH = {
    u: 40,
    hw: 1.7,
    /** The banks' edges are cut sharp (0.1 m, not 0.3). */
    lip: 0.1,
    /**
     * Scenery keeps clear of the culvert as it did before it was widened (#54: 1.2 m), so the
     * forest's trees and rocks (one random stream, drawn as each is placed) stand where they stood.
     */
    clearHw: 1.2,
    bed: CREEK_BED_Y,
    seat: { reach: 1.2, inner: 0.88, outer: 1.38, drop: 0.25 },
    kerb: 0.4,
    cill: 0.05
} as const;
/** The culvert's centre line (u) at t. */
export const ditchU = (t: number) => DITCH.u + 0.6 * Math.sin(0.11 * t);
/** The road's centre line (t) over the culvert: its headwalls and kerbs are set out from it. */
export const CULVERT_T = roadT(DITCH.u);
/** The road's height at a bank of the culvert (bank -1 near, 1 far), past its edge. */
const culvertRoad = (bank: number, t: number) => heightUT(ditchU(t) + bank * (DITCH.hw + DITCH.kerb + 0.1), t);

/**
 * The culvert's four seats (DITCH.seat), as boxes in the route frame: centre (u, t), half extents
 * along u and t, and the top's height. Each runs 0.1 m into its bank (so it meets the bank's face
 * wherever the ditch's line puts it).
 */
export function culvertSeats(): {
    u: number;
    t: number;
    hu: number;
    ht: number;
    top: number;
    bank: number;
    side: number;
}[] {
    const S = DITCH.seat;
    const out = [];
    for (const bank of [-1, 1])
        for (const side of [-1, 1]) {
            const t = CULVERT_T + (side * (S.inner + S.outer)) / 2;
            const c = ditchU(t);
            const u0 = c + bank * S.reach;
            const u1 = c + bank * (DITCH.hw + 0.1);
            out.push({
                u: (u0 + u1) / 2,
                t,
                hu: Math.abs(u1 - u0) / 2,
                ht: (S.outer - S.inner) / 2,
                top: culvertRoad(bank, t) - S.drop,
                bank,
                side
            });
        }
    return out;
}

/**
 * The culvert's two kerbs (DITCH.kerb), between the headwalls: centre (u, t), half extents, the
 * top's height (the road's), and the yaw (about the vertical, in the route frame) that keeps the
 * edge on the ditch's face as its line wanders.
 */
export function culvertKerbs(): {
    u: number;
    t: number;
    hu: number;
    ht: number;
    top: number;
    yaw: number;
    bank: number;
}[] {
    const t = CULVERT_T;
    const slope = (ditchU(t + 0.5) - ditchU(t - 0.5)) / 1;
    return [-1, 1].map((bank) => ({
        u: ditchU(t) + bank * (DITCH.hw + DITCH.kerb / 2),
        t,
        hu: DITCH.kerb / 2,
        ht: DITCH.seat.inner,
        top: culvertRoad(bank, t),
        yaw: Math.atan(slope),
        bank
    }));
}

/**
 * The culvert's two cills (DITCH.cill), square to the road along the kerbs' feet: centre (u, t), half
 * extents (`hu` along the road, `ht` across it) and the top's height (the kerb's). Each reaches back
 * past the kerb's skewed face all across, so the kerb and cill are one block.
 */
export function culvertCills(): { u: number; t: number; hu: number; ht: number; top: number; bank: number }[] {
    const t = CULVERT_T;
    const back = 0.15;
    return culvertKerbs().map((k) => ({
        u: ditchU(t) + k.bank * (DITCH.hw - DITCH.cill + back / 2),
        t,
        hu: back / 2,
        ht: DITCH.seat.inner,
        top: k.top,
        bank: k.bank
    }));
}

/**
 * The gorge, with the old stone pier in the middle of the crossing (#54): 3.85 m from each rim to
 * the pier, more than a 3.2 m beam reaches, and beyond a sprint jump (nothing to land on: the pier is
 * a 0.3 m wall top).
 * Each rim has a stone cap `capDeep` back from its edge: a cantilever 2.4 m out (to meet a beam laid
 * across the pier, 1.45 m out over each span) rests its whole 0.8 m back end on it, 1.2 m in from the
 * cap's back (a beaver with the bucket, who can't jump, steps up onto the cap and then onto the beam:
 * a beam end hanging over the ground is one step too high).
 * The pier is narrow, so that loose timber can't cross: three loose beams (one across the pier, one
 * from each rim resting on its ends) carried a beaver over the 1.2 m pier, and a loose beam on the
 * 0.3 m one tips under a span resting on it. The pier and its cap take nails like any stone (it's a
 * bridge-building game: no surface refuses nails to steer the build). The crossings that work are
 * built: the rims' nailed cantilevers, a span nailed into the pier beam, or the pier beam nailed to
 * the pier.
 */
export const GORGE = {
    u: 85,
    hw: 4.0,
    pierHalfU: 0.15,
    pierHalfT: 1.3,
    capDeep: 2.0,
    /** The half-width scenery is scattered clear of (its width before #54), so it stands where it stood. */
    clearHw: 2.8
};
const gorgeU = (t: number) => GORGE.u + 1.2 * Math.sin(0.06 * t);
/** The works' retaining wall: the lower yard at 3.8 m, the upper at 5.3 m. */
export const WALL = { u: 118, low: 3.8, high: 5.3 };
/** Where the works' loading skid lies at the start (#86): its middle, in the lower yard. */
export const WORKS_SKID = { u: 111.5, t: 4 };
/** How far out past the wall's face the works hoist's drum hangs (m, along the road). */
const WORKS_DRUM_OUT = -0.4;
/** The hoist frame: its posts this far behind the drum, and either side of the skid's line (m). */
const WORKS_HOIST_BACK = 0.9;
const WORKS_HOIST_HALF = 1.0;
/** The hoist operator's steps (#86): beside the hoist's lane, past the lowered hook, hops up the wall's face. */
export const WORKS_STEPS_T = 7.6;
const WORKS_STEP_DEPTH = 0.22;
const WORKS_STEP_HALF_THICK = 0.04;
/** Their treads slope out from the wall (rad): more than a bucket's friction holds, less than a beaver's climb. */
const WORKS_STEP_SLOPE = (35 * Math.PI) / 180;
/** The coping's top over the lower yard (m): the last step up is onto it. */
const WORKS_COPING_TOP = WALL.high + 0.16 - WALL.low;
/** How many treads: with the coping, one more riser than treads. */
const WORKS_STEP_COUNT = 2;
/** A tread's top, from its back (high, at the wall) to its front (low): its fall (m). */
const WORKS_STEP_FALL = WORKS_STEP_DEPTH * Math.sin(WORKS_STEP_SLOPE);
/**
 * Every riser (m): from the yard onto the first tread's front, from a tread's back onto the next one's
 * front, and from the last tread's back onto the coping: all the same, and well over a beaver's step
 * (CHARACTER.stepHeight, 0.32 m), so each is a hop, and no beaver hops with the bucket.
 */
export const WORKS_STEP_RISER = (WORKS_COPING_TOP - WORKS_STEP_COUNT * WORKS_STEP_FALL) / (WORKS_STEP_COUNT + 1);
/**
 * The treads: their middles (route u), the box's middle height, and their top's heights at the front
 * (low, away from the wall) and the back (high, at the wall).
 */
export const WORKS_STEPS = Array.from({ length: WORKS_STEP_COUNT }, (_, k) => {
    const front = WALL.low + (k + 1) * WORKS_STEP_RISER + k * WORKS_STEP_FALL;
    return {
        u: WALL.u - 0.2 - 0.3 * (WORKS_STEP_COUNT - 1 - k),
        y: front + WORKS_STEP_FALL / 2 - WORKS_STEP_HALF_THICK * Math.cos(WORKS_STEP_SLOPE),
        front,
        back: front + WORKS_STEP_FALL
    };
});
/** The works winch's drum height (m): a hoist frame over the lip, so the rope lifts the skid's end. */
const WORKS_DRUM_HEIGHT = 2.0;
/** Where the works hoist's hook lies lowered at the start (#86): in the lower yard, by the skid's end. */
export const WORKS_HOOK_REST = { u: WALL.u - 3.6, t: 5.2 };
/** The works hoist cranks faster than the yard's hand winch (m/s; WINCH.windSpeed is 0.25). */
const WORKS_WIND_SPEED = 1.0;
/** The works hoist's stop (m of rope): wound in to it, the skid's end stands just over the wall's lip. */
const WORKS_ROPE_STOP = 1.8;
/**
 * The crevasse across the mountain road (#54): 4.4 m, beyond a sprint jump (its first touch measured
 * 4.04-4.11 m past the sharp edge), crossed on two nailed cantilevers meeting mid-gap.
 */
export const CREVASSE = {
    u: 170,
    hw: 2.2,
    bed: -0.35,
    /** Its edges' rounding (m): sharp rock. */
    lip: 0.1,
    /** The half-width scenery is scattered clear of (its width before #54), so it stands where it stood. */
    clearHw: 1.2
};
const crevasseU = (t: number) => CREVASSE.u + 0.8 * Math.sin(0.07 * t);
/**
 * The ravine past the works (Epic 11, #176; ADR 0016): 16 m across the road, too wide for timber
 * alone, bridged with rope. Its middle sits on the straight before the mountain road bends, past the
 * works' upper yard, short of the ice. A dry rock bed 4 m down; sharp rims.
 * - `rocks`: four rock pillars, two at each rim either side of the bridge's line, `top` over the rim:
 *   the main cables are slung between them (and anything else can be tied to them).
 * - `ramps`: a foot detour (#87) down the near wall and up the far one, at `t` (a beaver can't hold
 *   the bucket on them): how a rope's end is walked over before there is a bridge. From the near
 *   rocks to anywhere on it is inside a rope's reach (ROPE.maxLength).
 */
export const RAVINE = {
    u: 137.5,
    hw: 8,
    bed: WALL.high - 4,
    lip: 0.1,
    /**
     * The bridge's line across it (t: where the road, bending past u 140, meets the far rim) and its
     * rock pillars: along u from each rim, across from the line (the far +t one just off the bent
     * road, the -t ones where the ramps' path passes them).
     */
    line: 1.1,
    rocks: { back: 2, half: 2.9, r: 0.45, top: 3.6 },
    ramps: { top: -3, bottom: -13, half: 0.55, thick: 0.15 }
};
const ravineU = () => RAVINE.u;
/** The flower on the summit. */
export const SUMMIT_U = 202;

interface Channel {
    centre: (t: number) => number;
    hw: (t: number) => number;
    bed: number;
    /** How far (m) the bank's edge is rounded down into it (0.3 unless given). */
    lip?: number;
    /** The half-width scenery is scattered clear of (hw unless given). */
    clearHw?: number;
    /**
     * Scenery is kept clear of it after its random draws, not before (as the foot detours are): a
     * channel added later moves no other tree or rock (the ravine, #176).
     */
    afterDraw?: boolean;
}
const CHANNELS: Channel[] = [
    { centre: creekU, hw: creekHW, bed: CREEK_BED_Y },
    { centre: ditchU, hw: () => DITCH.hw, bed: DITCH.bed, lip: DITCH.lip, clearHw: DITCH.clearHw },
    { centre: gorgeU, hw: () => GORGE.hw, bed: CREEK_BED_Y, clearHw: GORGE.clearHw },
    { centre: crevasseU, hw: () => CREVASSE.hw, bed: CREVASSE.bed, lip: CREVASSE.lip, clearHw: CREVASSE.clearHw },
    { centre: ravineU, hw: () => RAVINE.hw, bed: RAVINE.bed, lip: RAVINE.lip, afterDraw: true }
];

/** Distance (in u) from (u, t) to the nearest crossing's edge (negative inside it). */
function channelEdge(u: number, t: number): number {
    let d = Infinity;
    for (const c of CHANNELS) d = Math.min(d, Math.abs(u - c.centre(t)) - c.hw(t));
    return d;
}
/**
 * channelEdge for scattering scenery: from each crossing's clearHw (`late`: only the channels kept
 * clear after the draws; else only the others).
 */
function scatterEdge(u: number, t: number, late = false): number {
    let d = Infinity;
    for (const c of CHANNELS)
        if (!!c.afterDraw === late) d = Math.min(d, Math.abs(u - c.centre(t)) - (c.clearHw ?? c.hw(t)));
    return d;
}

// ------------------------------------------------------------------------------- the road

/** Across-route offset of the road's centre line. */
export function roadT(u: number): number {
    if (u > 4 && u < 82) return 2.5 * Math.sin((u - 4) * 0.07) * smoothstep(4, 12, u) * (1 - smoothstep(74, 82, u));
    if (u > 140 && u < 192)
        return 4 * Math.sin((u - 140) * 0.09) * smoothstep(140, 148, u) * (1 - smoothstep(184, 192, u));
    return 0;
}

/** Height of the road (and the valley floor) along the route. */
function floorY(u: number, t: number): number {
    // the mountain climbs in two pitches with a level bench at the crevasse (both lips the same height)
    const climb = 0.55 * smoothstep(142, 164, u) + 0.45 * smoothstep(176, 192, u);
    if (u >= WALL.u) return WALL.high + 7.2 * climb - 3 * smoothstep(214, 244, u);
    if (u >= gorgeU(t)) return WALL.low;
    if (u >= -16) return 0.5 + 3.3 * smoothstep(6, 80, u);
    return 0.5 + 0.6 * smoothstep(-16, -24, u);
}

/** The works' yards: flat ground either side of the road. */
function worksWeight(u: number, a: number): number {
    return smoothstep(88, 92, u) * (1 - smoothstep(139, 143, u)) * (1 - smoothstep(16, 22, a));
}

/** How much of the Timber Yard's own ground applies at (u, t). */
function yardBlend(u: number, t: number): number {
    return (1 - smoothstep(21, 26, Math.abs(t))) * (1 - smoothstep(2.5, 6, u)) * smoothstep(-18, -15.5, u);
}

/**
 * Side paths off the road (side-paths.ts): the old logging track loops off the forest road and back
 * before the culvert (somewhere to go when the road is closed; wide enough for the ute), and a track
 * climbs from past the culvert to the foot of the fire lookout, stopping short of its legs.
 */
export const SIDE_PATHS: SidePath[] = [
    {
        name: 'logging-track',
        points: [
            [11, roadT(11) + 2.2],
            [15, 8.5],
            [21, 12.5],
            [28, 13],
            [33, 9.5],
            [35.5, roadT(35.5) + 2.2]
        ],
        halfWidth: 1.6
    },
    {
        name: 'lookout-track',
        points: [
            [48, roadT(48) + 2.2],
            [51, 9],
            [54, 15],
            [56, 19.2]
        ],
        halfWidth: 1.4
    }
];

/**
 * Foot detours (#87): narrow paths round three crossings, over things a beaver can step or hop
 * along but no ute can cross and no beam lies along: stepping stones in Shallow Creek (upstream of
 * the old bridge), a fallen trunk over the culvert, two boulders wedged in the crevasse. Clear of
 * the logging track and the lookout track (both on the other side of the road), and of the road
 * closure's barrier (u 22) and sign (u 10.5). The stepping pieces are `StaticPiece.detour`: a
 * beaver standing on one cannot hold the bucket, so building the crossing stays the only way to get
 * the bucket over.
 */
export const DETOURS = {
    creek: { t: -12, stones: [-1.05, 0.05, 1.15, 2.25], tops: [0.15, 0.2, 0.25, 0.3], half: 0.35 },
    culvert: { t: -13, from: 37.2, to: 41.6, half: 0.25, thick: 0.13 },
    // (six boulders filling the crevasse at t 10, 0.78 m apart about its middle there: since #54 it
    // is 4.4 m wide, and the outer two are against its walls, as #87's three were)
    crevasse: {
        t: 10,
        boulders: [-1.95, -1.17, -0.39, 0.39, 1.17, 1.95].map((d) => CREVASSE.u + 0.8 * Math.sin(0.07 * 10) + d),
        top: 9.22,
        half: 0.35
    }
} as const;

export const DETOUR_PATHS: SidePath[] = [
    {
        name: 'creek-stones',
        points: [
            [-7.5, -2],
            [-3, -11],
            [-2.2, -12],
            [3, -12],
            [4.8, -9],
            [6, -3]
        ],
        halfWidth: 0.6
    },
    {
        name: 'culvert-trunk',
        points: [
            [34, roadT(34) - 2],
            [35.2, -8],
            [35.8, -13],
            [37.3, -13],
            [41.5, -13],
            [42.8, -13],
            [43.8, -9],
            [45, -3.5]
        ],
        halfWidth: 0.6
    },
    {
        name: 'crevasse-boulders',
        points: [
            // (its bends 1 m further out than #87 laid them: since #54 the crevasse is 1 m wider each
            // side, and the legs to the boulders keep to the banks)
            [165.5, roadT(165.5) + 2.2],
            [166.6, 8],
            [167.6, 10],
            [173.4, 10],
            [174.4, 8],
            [175.3, roadT(175.3) + 2.2]
        ],
        halfWidth: 0.6
    },
    {
        // (#176) off the road to the ravine's near ramp, down it, across its bed, up the far ramp
        // and back to the road: how a beaver walks a rope's end over before there is a bridge
        name: 'ravine-ramps',
        points: [
            [126.5, -3.2],
            [129.2, -3.2],
            [130.05, -3.4],
            [130.05, -12.6],
            [144.95, -12.6],
            [144.95, -3.4],
            [145.8, -3.2],
            // (straight on along the rim before it turns back to the road: level across the
            // beaver's width, not across the edge)
            [146.3, -3.2],
            // (and back towards the road short of the far -t rock pillar and the ice, which its
            // grading would reach 2.2 m round)
            [147.0, -1.4]
        ],
        halfWidth: 0.6
    }
];

/** Every graded, painted, tree-free path: the side paths and the foot detours. */
const ALL_PATHS: SidePath[] = [...SIDE_PATHS, ...DETOUR_PATHS];

/** Continuous ground height in the route frame. */
function heightUT(u: number, t: number, paths = true): number {
    let y = naturalUT(u, t);
    // side paths: graded flat across to their centre line's own height
    const hit = paths ? nearestPath(ALL_PATHS, u, t, 3.2) : null;
    const pathW = hit ? 1 - smoothstep(hit.path.halfWidth, hit.path.halfWidth + 1.6, hit.d) : 0;
    if (hit && pathW > 0) y = lerp(y, naturalUT(hit.u, hit.t), pathW);
    // the valley sides are terraced into 0.3 m benches (as in the Timber Yard): fewer triangles
    const terrace = smoothstep(12, 16, Math.abs(t - roadT(u))) * (1 - yardBlend(u, t)) * (1 - pathW);
    if (terrace > 0) y = lerp(y, Math.floor(y / 0.3) * 0.3 + 1e-3, terrace);
    // the crossings, cut right across the valley with steep walls
    for (const c of CHANNELS) {
        const d = Math.abs(u - c.centre(t));
        const hw = c.hw(t);
        if (d < hw) return c.bed + 0.15 * smoothstep(0, hw * 0.8, d);
        const lip = c.lip ?? 0.3;
        if (d < hw + lip) y = lerp(c.bed + 0.15, y, smoothstep(hw, hw + lip, d));
    }
    return y;
}

/** Ground height before terraces, side paths and the crossings. */
function naturalUT(u: number, t: number): number {
    const rt = roadT(u);
    const a = Math.abs(t - rt);
    const f = floorY(u, t);
    // the valley sides: higher further up the valley, lower and gentler by the yard
    const H = u < 0 ? 3 : u < 90 ? 5 : u < 142 ? 7 : 5;
    let y =
        f +
        smoothstep(9, 42, a) * H * (0.55 + 0.9 * fbm(u * 0.03, t * 0.03, 21)) +
        smoothstep(4, 14, a) * 1.2 * (fbm(u * 0.08, t * 0.08, 7) - 0.3) +
        0.22 * smoothstep(2.5, 5, a) * (fbm(u * 0.15, t * 0.15, 11) - 0.5);
    // the summit mound, and the high ground around it
    y += 1.8 * Math.exp(-((u - SUMMIT_U) ** 2 + t * t) / 40);
    y += 3 * smoothstep(150, 200, u) * smoothstep(10, 34, a);
    // the road is graded flat across
    y = lerp(f, y, smoothstep(1.8, 3.4, a));
    // the works' yards are levelled
    const w = worksWeight(u, a);
    if (w > 0) y = lerp(y, f, w);
    // the Timber Yard's own ground at the start
    const yb = yardBlend(u, t);
    if (yb > 0) y = lerp(y, yardHeight(t + BRIDGE_X, creekCenterZ(BRIDGE_X) - u), yb);
    return y;
}

export function valleyHeight(x: number, z: number): number {
    return heightUT(routeU(x, z), routeT(x, z));
}

/** The ground as it would be without the side paths' grading (tests: what the grading changed). */
export function valleyHeightUngraded(x: number, z: number): number {
    return heightUT(routeU(x, z), routeT(x, z), false);
}

const topCell = (x: number, z: number) => Math.floor(valleyHeight(x, z) / GRID_SIZE - 1e-9);
const surfaceY = (x: number, z: number) => (topCell(x, z) + 1) * GRID_SIZE;

function surfaceMaterial(x: number, z: number, top: number, grad: number): number {
    const u = routeU(x, z);
    const t = routeT(x, z);
    if (yardBlend(u, t) > 0.5) return yardSurfaceMaterial(t + BRIDGE_X, creekCenterZ(BRIDGE_X) - u, top);
    const y = (top + 1) * GRID_SIZE;
    const a = Math.abs(t - roadT(u));
    const shade = patchShade(x, z, a < 12 ? 1.4 : 3.5, 71);
    for (const c of CHANNELS) {
        if (Math.abs(u - c.centre(t)) < c.hw(t)) {
            if (c.bed > CREEK_WATER_Y) return voxel(M.HillRock, shade & 1);
            return voxel(fbm(x * 0.5, z * 0.5, 3) > 0.55 ? M.Pebble : M.Sand, shade);
        }
    }
    const mountain = u > 142;
    if (a > 3) {
        if (grad > 1.5) return voxel(mountain || u > 88 ? M.HillRock : M.Rock, shade & 1);
    }
    if (a < 1.6) return voxel(u > 88 && u < 142 ? M.Concrete : M.Path, shade);
    const side = nearestPath(ALL_PATHS, u, t, 1.4);
    if (side && side.d < side.path.halfWidth - 0.45 + 0.25 * fbm(x * 0.6, z * 0.6, 17))
        return voxel(fbm(x * 0.4, z * 0.4, 19) > 0.62 ? M.GrassDry : M.Path, shade);
    if (worksWeight(u, a) > 0.5)
        return voxel(fbm(x * 0.2, z * 0.2, 13) > 0.6 ? M.Pebble : M.Concrete, shade & 1 ? 1 : 3);
    if (mountain) return voxel(y > 13.2 && a > 5 ? M.Snow : M.HillGrass, shade);
    if (u > 88) return voxel(M.HillGrass, shade);
    if (fbm(x * 0.2, z * 0.2, 41) > 0.64) return voxel(M.GrassDry, shade);
    if (fbm(x * 0.12, z * 0.12, 43) > 0.68) return voxel(M.Moss, shade);
    return voxel(M.Grass, shade);
}

function sideMaterial(depth: number, j: number, z: number, x: number): number {
    const u = routeU(x, z);
    const t = routeT(x, z);
    if (yardBlend(u, t) > 0.5) return yardSideMaterial(depth, j, creekCenterZ(BRIDGE_X) - u);
    const strata = hash3(Math.floor((j * GRID_SIZE) / 0.1), 0, 0, 5) & 3;
    // the retaining wall is concrete where the road meets it
    if (Math.abs(u - WALL.u) < 0.5 && Math.abs(t) < 14) return voxel(M.Concrete, strata & 1);
    if (u > 142 && depth * GRID_SIZE <= 0.25) return voxel(M.HillGrass, 1);
    if (depth * GRID_SIZE <= 0.2) return voxel(M.Dirt, strata);
    return voxel(u > 88 ? M.HillRock : M.Rock, strata);
}

export const VALLEY_TERRAIN: TerrainSpec = {
    ...VALLEY_BOUNDS,
    cutBaseY: -2.5,
    topCell,
    surface: surfaceMaterial,
    side: sideMaterial
};

// ------------------------------------------------------------------------------- pieces

const stone =
    (seed: number): MaterialField =>
    (x, y, z) =>
        voxel(M.Rock, latticeShade(x, y, z, 0.2, seed));
const darkTimber: MaterialField = (x, y, z) => voxel(M.LogBark, latticeShade(x, y, z, 0.2, 6) & 1);
const brick: MaterialField = (x, y, z) =>
    voxel(M.Brick, (Math.floor(y / 0.1) + Math.floor((x + z) / 0.25)) & 1 ? latticeShade(x, y, z, 0.3, 3) & 1 : 2);
const concrete: MaterialField = (x, y, z) => voxel(M.Concrete, latticeShade(x, y, z, 0.4, 9) & 3);
const rust: MaterialField = (x, y, z) => voxel(M.Rust, latticeShade(x, y, z, 0.3, 12) & 3);
const crane: MaterialField = (x, y, z) => voxel(M.HardHat, latticeShade(x, y, z, 0.4, 2) & 1);

type Shape = StaticPiece['shape'];
const boxS = (hx: number, hy: number, hz: number): Shape => ({ type: 'box', hx, hy, hz });

/** A piece placed in the route frame (local +x across the route, local -z up it). */
function piece(
    name: string,
    shape: Shape,
    u: number,
    y: number,
    t: number,
    field: MaterialField,
    opts: { yaw?: number; pitch?: number; roll?: number; collide?: boolean; priority?: number } = {}
): StaticPiece {
    const w = routeToWorld(u, t);
    return {
        name,
        shape,
        pose: pose(w.x, y, w.z, quatFromYawPitchRoll(ROUTE_YAW + (opts.yaw ?? 0), opts.pitch ?? 0, opts.roll ?? 0)),
        field,
        collide: opts.collide ?? true,
        priority: opts.priority ?? 2
    };
}

const groundUT = (u: number, t: number) => heightUT(u, t);

/** A checkpoint flag: a pole and a chequered flag, coloured per stage. */
function flag(u: number, t: number, colour: number): StaticPiece[] {
    const y = groundUT(u, t);
    return [
        piece('flag-pole', boxS(0.04, 1.2, 0.04), u, y + 1.2, t, solid(M.Steel, 1)),
        piece(
            'flag',
            boxS(0.35, 0.2, 0.02),
            u,
            y + 2.15,
            t + 0.39,
            (x, yy) =>
                voxel((Math.floor((x + 0.35) / 0.1) + Math.floor((yy + 0.2) / 0.1)) & 1 ? colour : M.HiVisStripe, 0),
            { priority: 3 }
        )
    ];
}

/**
 * The route sign at an area's start: the area's number and the way on, on a band of its colour,
 * beside the road facing players coming up it (route-signs.ts). The board is axis-aligned (the route
 * runs at 45 degrees), turned to face down the road and across it.
 */
function signpost(u: number, t: number, stage: number): StaticPiece[] {
    const w = routeToWorld(u, t);
    // the road bends ahead: the arrow bears that way (+t is to the reader's right)
    const ahead = roadT(u + 14) - roadT(u);
    const arrow = ahead > 1.5 ? 'right' : ahead < -1.5 ? 'left' : 'up';
    // left of the road its face looks along +z (down the route and across); right of it, along -x
    return routeSign({ x: w.x, y: groundUT(u, t), z: w.z }, t < roadT(u) ? 0 : 3, {
        number: stage + 1,
        arrow,
        colour: STAGE_COLOURS[stage]
    });
}

/** Checkpoint centres (route frame), one per stage. */
export const CHECKPOINTS = [
    { u: -4.8, t: -3.4 }, // 1: by the old bridge (yard side)
    { u: 5.4, t: 0 }, // 2: the far bank (the Timber Yard's own goal)
    { u: 46, t: roadT(46) }, // 3: past the culvert
    { u: 93, t: 0 }, // 4: across the gorge
    { u: 124, t: 0 }, // 5: the works' upper yard
    { u: 174.2, t: roadT(174.2) }, // 6: past the crevasse, on the level bench
    { u: SUMMIT_U, t: 0 } // 7: the flower
];
export const STAGE_COLOURS = [M.HiVis, M.LeafGold, M.Grass, M.BucketWater, M.Brick, M.Snow, M.Flower];

function valleyPieces(): StaticPiece[] {
    const P: StaticPiece[] = [];
    // ---- 1-2: the Timber Yard and the old bridge, as they are (the summit flower moves up here)
    for (const p of yardPieces()) {
        if (p.name.startsWith('flower')) continue;
        P.push({ ...p, pose: fromYard(p.pose) });
    }
    P.push(...flag(CHECKPOINTS[0].u, CHECKPOINTS[0].t - 1.6, STAGE_COLOURS[0]));

    // ---- 3: the forest road and the washed-out culvert
    const du = DITCH.u;
    const dt = roadT(du);
    // the broken culvert pipe in the stream, and the old road edge posts
    P.push(
        piece('culvert-pipe', { type: 'cylinder', axis: 'x', r: 0.45, half: 1.4 }, du, -0.55, dt + 2.6, concrete, {
            yaw: 0.25,
            roll: 0.2
        })
    );
    // the old headwalls: a concrete seat in each corner where the road meets the ditch (DITCH.seat)
    for (const seat of culvertSeats())
        P.push(
            piece(
                'culvert-seat',
                // (a piece's local x runs along t in the route frame, its z along u)
                boxS(seat.ht, (seat.top - DITCH.bed) / 2, seat.hu),
                seat.u,
                (seat.top + DITCH.bed) / 2,
                seat.t,
                concrete
            )
        );
    // ...and the kerbs between them, square to the ditch's face (0.6 m deep into the bank)
    for (const k of culvertKerbs())
        P.push(
            piece('culvert-kerb', boxS(k.ht, 0.3, k.hu), k.u, k.top - 0.3, k.t, concrete, {
                yaw: k.yaw
            })
        );
    for (const c of culvertCills())
        P.push(piece('culvert-cill', boxS(c.ht, 0.3, c.hu), c.u, c.top - 0.3, c.t, concrete));
    for (const side of [-1, 1]) {
        P.push(
            piece(
                'culvert-post',
                boxS(0.06, 0.55, 0.06),
                du - side * 2.0,
                groundUT(du - side * 2, dt - 1.9) + 0.55,
                dt - 1.9,
                solid(M.HiVis, 0)
            )
        );
        P.push(
            piece(
                'culvert-post',
                boxS(0.06, 0.55, 0.06),
                du - side * 2.0,
                groundUT(du - side * 2, dt + 1.9) + 0.55,
                dt + 1.9,
                solid(M.HiVis, 0)
            )
        );
    }
    // the log dump where the long beams wait, with a stack of logs (scenery)
    const lu = 24;
    const lt = roadT(lu) + 4.6;
    for (let n = 0; n < 3; n++)
        P.push(
            piece(
                'dump-log',
                { type: 'cylinder', axis: 'z', r: 0.22, half: 1.6 },
                lu - 1.2,
                groundUT(lu - 1.2, lt) + 0.22 + (n === 2 ? 0.38 : 0),
                lt - 0.5 + (n === 2 ? 0.22 : n * 0.45),
                darkTimber
            )
        );
    P.push(...closurePosts());
    P.push(...signpost(8, roadT(8) - 2.4, 2));
    P.push(...flag(CHECKPOINTS[2].u, CHECKPOINTS[2].t - 2.2, STAGE_COLOURS[2]));

    // ---- 4: the gorge, its stone pier and a waterfall from the works' outfall
    const gu = GORGE.u;
    const rim = WALL.low;
    P.push({
        ...piece(
            'gorge-pier',
            boxS(GORGE.pierHalfT, (rim - CREEK_BED_Y) / 2, GORGE.pierHalfU),
            gu,
            (rim + CREEK_BED_Y) / 2,
            0,
            stone(11),
            { priority: 3 }
        )
    });
    P.push({
        ...piece('pier-cap', boxS(GORGE.pierHalfT + 0.05, 0.05, GORGE.pierHalfU + 0.05), gu, rim + 0.05, 0, stone(13), {
            priority: 3
        })
    });
    for (const side of [-1, 1]) {
        const eu = gu + side * (GORGE.hw + GORGE.capDeep / 2);
        P.push(
            piece('gorge-cap', boxS(1.4, 0.06, GORGE.capDeep / 2), eu, rim + 0.06, 0, stone(15 + side), {
                priority: 3
            })
        );
    }
    // the beam pile's two bearers, sunk into the hillside (GORGE_PILE)
    for (const t of GORGE_PILE.ends)
        P.push(
            piece('pile-bearer', boxS(0.08, 0.25, GORGE_PILE.half), GORGE_PILE.u, GORGE_PILE.top - 0.25, t, darkTimber)
        );
    // the old trestle's remains hanging off the far rim, nearly upright against its wall, the top just
    // under the rim (set out from GORGE.hw: left where it was for the old width, it hung in mid-air in
    // the widened gorge, and a loose beam laid from the pier rested on it; hung slantwise from the
    // rim, it still caught one 0.35 m short of the wall)
    P.push(
        piece('trestle-snapped', boxS(0.1, 0.1, 1.3), gu + GORGE.hw - 0.14, rim - 1.4, 0.8, darkTimber, {
            pitch: 1.45
        })
    );
    P.push(piece('trestle-leg', boxS(0.09, 2.0, 0.09), gu - 1.6, 0.5, -1.5, darkTimber, { roll: 0.35 }));
    // the outfall: a concrete pipe end in the far wall, and the water falling from it
    const { u: wu, t: wt } = waterfallSpot();
    P.push(
        piece('outfall', { type: 'cylinder', axis: 'z', r: 0.7, half: 0.6 }, wu + 0.3, rim - 0.6, wt, concrete, {
            priority: 3
        })
    );
    P.push(
        piece(
            'waterfall',
            boxS(0.55, (rim - 0.6 - CREEK_WATER_Y) / 2, 0.12),
            wu - 0.35,
            (rim - 0.6 + CREEK_WATER_Y) / 2,
            wt,
            (x, y, z) => voxel(M.Splash, latticeShade(x, y * 0.3, z, 0.15, 21) & 3),
            { collide: false, priority: 3 }
        )
    );
    P.push(
        piece(
            'waterfall-foam',
            { type: 'ellipsoid', rx: 1.2, ry: 0.25, rz: 1.0 },
            wu - 1.0,
            CREEK_WATER_Y + 0.05,
            wt,
            solid(M.Splash, 2),
            {
                collide: false
            }
        )
    );
    // the timber pile at the gorge
    P.push(...signpost(70, roadT(70) - 2.6, 3));
    P.push(...flag(CHECKPOINTS[3].u, CHECKPOINTS[3].t - 2.4, STAGE_COLOURS[3]));

    // ---- 5: the old industrial works
    // the retaining wall's concrete coping along the road, and a fallen ramp's rubble (low)
    P.push(piece('wall-coping', boxS(13, 0.08, 0.3), WALL.u + 0.2, WALL.high + 0.08, 0, concrete, { priority: 3 }));
    // the works winch (#86), set back from the wall's lip in the upper yard, its rope down to the skid
    P.push(...hoistPieces(WORKS_WINCH, WORKS_HOIST_BACK, WORKS_HOIST_HALF));
    // the hoist operator's iron steps up the wall (#86), off to the side: a beaver hops them
    // empty-handed (each is a hop, and no beaver hops with the bucket); their treads slope out, so a
    // bucket set on one slides off (no lifting it from the top, as the old crate stair allowed)
    for (const [k, step] of WORKS_STEPS.entries())
        P.push(
            piece(
                `works-step-${k}`,
                boxS(0.35, WORKS_STEP_HALF_THICK, WORKS_STEP_DEPTH / 2),
                step.u,
                step.y,
                WORKS_STEPS_T,
                solid(M.Steel, 1),
                {
                    pitch: WORKS_STEP_SLOPE,
                    priority: 3
                }
            )
        );
    for (const [ru, rtt, s] of [
        [WALL.u - 0.9, -3.2, 0.25],
        [WALL.u - 1.5, 2.4, 0.2],
        [WALL.u - 0.7, 5.1, 0.22]
    ] as const)
        P.push(
            piece('rubble', boxS(s * 1.4, s * 0.6, s), ru, WALL.low + s * 0.55, rtt, concrete, {
                yaw: ru,
                collide: true
            })
        );
    // the brick hall with a galvanised roof (on the upper yard short of the ravine, #176: its near
    // face 9 m off the road, clear of the hoist's lane and its operator's steps)
    const hu = 123.5;
    const ht = 13.5;
    const hy = WALL.high;
    P.push(piece('hall', boxS(5, 2.6, 4.5), hu, hy + 2.6, ht, brick, { priority: 3 }));
    P.push(
        piece(
            'hall-roof',
            boxS(5.4, 0.08, 4.9),
            hu,
            hy + 5.35,
            ht,
            (x, y, z) =>
                voxel(M.Galvanised, Math.floor((x + 5.4) / 0.3) & 1 ? 0 : 2 + (latticeShade(x, y, z, 0.3, 2) & 1)),
            { priority: 3 }
        )
    );
    for (const wu2 of [-2.6, 0, 2.6])
        P.push(
            piece('hall-window', boxS(0.04, 0.6, 1.0), hu + wu2, hy + 3.4, ht - 5.02, solid(M.Glass, 1), {
                priority: 4,
                yaw: Math.PI / 2
            })
        );
    P.push(
        piece('hall-door', boxS(1.2, 1.3, 0.04), hu - 4.52, hy + 1.3, ht, solid(M.Rust, 1), {
            priority: 4,
            yaw: Math.PI / 2
        })
    );
    // the chimney (the works' landmark from down the valley)
    P.push(
        piece('chimney', { type: 'cylinder', axis: 'y', r: 0.85, half: 5.5 }, hu + 3.2, hy + 5.5, ht + 6.5, brick, {
            priority: 3
        })
    );
    P.push(
        piece(
            'chimney-top',
            { type: 'cylinder', axis: 'y', r: 1.0, half: 0.2 },
            hu + 3.2,
            hy + 11.1,
            ht + 6.5,
            solid(M.UteTrim, 0),
            { priority: 3 }
        )
    );
    // tanks
    // (across the road from the hall, short of the ravine, #176)
    for (const [tu, tt] of [
        [121, -11],
        [126, -11]
    ] as const) {
        P.push(
            piece(
                'tank',
                { type: 'cylinder', axis: 'y', r: 1.8, half: 2.0 },
                tu,
                hy + 2.0,
                tt,
                solid(M.Galvanised, 1),
                { priority: 3 }
            )
        );
        P.push(
            piece('tank-band', { type: 'cylinder', axis: 'y', r: 1.85, half: 0.08 }, tu, hy + 3.1, tt, rust, {
                priority: 4
            })
        );
    }
    // (the pipe run that crossed the yard from the tanks went with the ravine, #176)
    // the tower crane over the lower yard, a crate hanging from it
    const cu = 108;
    const ct = -12;
    P.push(piece('crane-mast', boxS(0.45, 6.5, 0.45), cu, WALL.low + 6.5, ct, crane, { priority: 3 }));
    P.push(
        piece('crane-jib', boxS(0.3, 0.3, 8.5), cu - 4.5, WALL.low + 13.2, ct, crane, { priority: 3, collide: false })
    );
    P.push(
        piece('crane-counter', boxS(0.8, 0.5, 1.0), cu + 4.6, WALL.low + 12.9, ct, concrete, {
            priority: 3,
            collide: false
        })
    );
    P.push(
        piece('crane-cab', boxS(0.7, 0.6, 0.7), cu, WALL.low + 12.2, ct + 0.9, solid(M.Glass, 1), {
            priority: 4,
            collide: false
        })
    );
    P.push(
        piece('crane-cable', boxS(0.02, 4.2, 0.02), cu - 10, WALL.low + 8.8, ct, solid(M.UteTrim, 0), {
            collide: false
        })
    );
    P.push(
        piece('crane-crate', boxS(0.5, 0.4, 0.5), cu - 10, WALL.low + 4.2, ct, grain(M.Timber, 'x', 0.15, 3), {
            collide: false
        })
    );
    P.push(...signpost(96, -2.6, 4));
    P.push(...flag(CHECKPOINTS[4].u, CHECKPOINTS[4].t - 2.4, STAGE_COLOURS[4]));

    // ---- 6: the mountain road and the crevasse
    const vu = CREVASSE.u;
    const vt = roadT(vu);
    // hi-vis posts at the crevasse's corners, 0.7 m back from its edges (set out from CREVASSE.hw: at
    // the old 1.9 m they stood inside the widened crevasse, on its floor)
    for (const side of [-1, 1])
        for (const dt of [-1.9, 1.9]) {
            const pu = crevasseU(vt + dt) - side * (CREVASSE.hw + 0.7);
            P.push(
                piece(
                    'crevasse-post',
                    boxS(0.06, 0.55, 0.06),
                    pu,
                    groundUT(pu, vt + dt) + 0.55,
                    vt + dt,
                    solid(M.HiVis, 0)
                )
            );
        }
    // the road's edge posts on the way up
    for (let u = 146; u < 190; u += 6) {
        if (Math.abs(u - vu) < 4) continue;
        const t = roadT(u) + 2.6;
        P.push(
            piece('road-post', boxS(0.05, 0.4, 0.05), u, groundUT(u, t) + 0.4, t, (_x, y) =>
                voxel(y > 0.25 ? M.HiVis : M.HiVisStripe, 0)
            )
        );
    }
    P.push(...signpost(146, roadT(146) - 2.6, 5));
    P.push(...flag(CHECKPOINTS[5].u, CHECKPOINTS[5].t - 2.4, STAGE_COLOURS[5]));

    // ---- 7: the flower on the summit: the goal of the whole journey
    const fy = groundUT(SUMMIT_U, 0);
    P.push(
        piece(
            'flower-stem',
            { type: 'cylinder', axis: 'y', r: 0.3, half: 1.6 },
            SUMMIT_U,
            fy + 1.5,
            0,
            solid(M.Grass, 2),
            { collide: false }
        )
    );
    P.push(
        piece(
            'flower-leaf',
            { type: 'ellipsoid', rx: 0.9, ry: 0.22, rz: 0.4 },
            SUMMIT_U,
            fy + 1.0,
            0.7,
            solid(M.Grass, 0),
            {
                collide: false,
                yaw: 0.3,
                roll: 0.4
            }
        )
    );
    for (let n = 0; n < 6; n++) {
        const a = (n / 6) * Math.PI * 2;
        P.push(
            piece(
                'flower-petal',
                { type: 'ellipsoid', rx: 0.95, ry: 0.5, rz: 0.22 },
                SUMMIT_U - 0.1,
                fy + 3.4 + Math.sin(a) * 0.9,
                Math.cos(a) * 0.9,
                solid(M.Flower, n & 1 ? 0 : 2),
                { collide: false, roll: a }
            )
        );
    }
    P.push(
        piece(
            'flower-centre',
            { type: 'ellipsoid', rx: 0.55, ry: 0.55, rz: 0.4 },
            SUMMIT_U - 0.25,
            fy + 3.4,
            0,
            solid(M.HiVis, 1),
            {
                collide: false,
                priority: 4
            }
        )
    );
    // a ring of stones around it, where the bucket goes
    for (let n = 0; n < 10; n++) {
        const a = (n / 10) * Math.PI * 2;
        const su = SUMMIT_U + Math.cos(a) * 2.1;
        const st = Math.sin(a) * 2.1;
        P.push(
            piece('summit-stone', boxS(0.16, 0.08, 0.12), su, groundUT(su, st) + 0.04, st, stone(30 + n), {
                yaw: a,
                collide: false
            })
        );
    }
    P.push(...signpost(192, -2.6, 6));
    P.push(...landmarkPieces());
    P.push(...detourPieces());
    P.push(...icePieces());
    // ---- water tanks (Epic 7): where the spare buckets of the works and the summit road wait
    for (const b of valleyButts()) P.push(...b.pieces);
    // (last: every static piece before it keeps its place in the world's order, #176)
    P.push(...ravinePieces());
    return P;
}

/**
 * Distant landmarks: a silhouette for each area that reads from far down the valley. Every part is
 * at least 42 cm thick, so it survives the 40 cm far lattice (tests/unit/landmarks.test.ts). The works have their chimney and crane, the gorge its
 * waterfall and the summit its flower; these add the forest's fire lookout on the ridge and the
 * mountain's radio mast.
 */
export const LANDMARKS = {
    lookout: { u: 58, t: 24 },
    mast: { u: 184, t: -26 }
};

/**
 * Ice on the mountain road's two climbing pitches (Epic 9, #86): its own list, clear of the
 * crevasse's channel (CHANNELS) and of the bench between the pitches. `half` is across the road.
 */
export const ICE = {
    patches: [
        { from: 150, to: 162 },
        { from: 179, to: 188 }
    ],
    half: 1.6,
    /** Slab length along the road, its thickness, and how far it sits into the road. */
    step: 0.5,
    thick: 0.06,
    sunk: 0.03
} as const;

const iceField: MaterialField = (x, y, z) => voxel(M.Splash, latticeShade(x, y, z, 0.3, 17) & 3);

/** Whether a route-frame point is on one of the ice patches (across the road's middle). */
export function onIcePatch(u: number, t: number): boolean {
    return ICE.patches.some((p) => u >= p.from && u <= p.to) && Math.abs(t - roadT(u)) <= ICE.half;
}

/** The ground's normal where (x, z) is on an ice patch (LevelDef.iceAt), or null. */
function valleyIceAt(x: number, z: number): { x: number; y: number; z: number } | null {
    if (!onIcePatch(routeU(x, z), routeT(x, z))) return null;
    const e = 0.1;
    const gx = (valleyHeight(x + e, z) - valleyHeight(x - e, z)) / (2 * e);
    const gz = (valleyHeight(x, z + e) - valleyHeight(x, z - e)) / (2 * e);
    const k = 1 / Math.hypot(gx, 1, gz);
    return { x: -gx * k, y: k, z: -gz * k };
}

/** The ice patches as short slabs following the road up the pitches, tagged `ice`. */
function icePieces(): StaticPiece[] {
    const P: StaticPiece[] = [];
    for (const patch of ICE.patches)
        for (let u0 = patch.from; u0 < patch.to - 1e-6; u0 += ICE.step) {
            const u1 = Math.min(u0 + ICE.step, patch.to);
            const um = (u0 + u1) / 2;
            // (lined up with the route frame, not the winding road: the road's height depends on u
            // alone, so a slab pitched along u lies flat on it whichever way the road turns)
            const tm = roadT(um);
            const y0 = floorY(u0, tm);
            const y1 = floorY(u1, tm);
            const pitch = Math.atan2(y1 - y0, u1 - u0);
            const len = Math.hypot(u1 - u0, y1 - y0);
            // across: the road's half width, plus how far its middle moves over the slab's length
            const drift = Math.abs(roadT(u1) - roadT(u0)) / 2;
            P.push({
                ...piece(
                    'road-ice',
                    boxS(ICE.half + drift, ICE.thick / 2, len / 2 + 0.01),
                    um,
                    (y0 + y1) / 2 + (ICE.thick / 2 - ICE.sunk) / Math.cos(pitch),
                    tm,
                    iceField,
                    // (drawn only: the slipping is the beavers' grip, LevelDef.iceAt)
                    { pitch, collide: false }
                ),
                ice: true
            });
        }
    return P;
}

/** The foot detours' stepping pieces (DETOURS), each tagged with what players call it. */
function detourPieces(): StaticPiece[] {
    const P: StaticPiece[] = [];
    // stepping stones: blocks from the creek bed, their tops rising towards the far bank
    const c = DETOURS.creek;
    c.stones.forEach((u, n) => {
        const top = c.tops[n];
        const bed = CREEK_BED_Y - 0.1;
        P.push({
            ...piece('detour-stone', boxS(c.half, (top - bed) / 2, c.half), u, (top + bed) / 2, c.t, stone(31 + n)),
            detour: 'stepping stones'
        });
    });
    // the fallen trunk over the culvert, resting on both rims (the far one is higher)
    const k = DETOURS.culvert;
    // (sunk into the rims so its ends stand a step above the ground, not more)
    const y0 = groundUT(k.from, k.t) - 0.12;
    const y1 = groundUT(k.to, k.t) - 0.12;
    const len = k.to - k.from;
    const tilt = Math.atan2(y1 - y0, len);
    P.push({
        ...piece(
            'detour-trunk',
            boxS(k.half, k.thick, Math.hypot(len, y1 - y0) / 2),
            (k.from + k.to) / 2,
            (y0 + y1) / 2 + k.thick / Math.cos(tilt),
            k.t,
            darkTimber,
            { pitch: tilt }
        ),
        detour: 'fallen trunk'
    });
    // boulders wedged in the crevasse, side by side: pillars from its bed to just under the rim
    const b = DETOURS.crevasse;
    for (const u of b.boulders) {
        const bed = CREVASSE.bed - 0.1;
        P.push({
            ...piece('detour-boulder', boxS(b.half, (b.top - bed) / 2, b.half), u, (b.top + bed) / 2, b.t, stone(41)),
            detour: 'boulders'
        });
    }
    return P;
}

/**
 * The ravine's rock pillars and its foot detour (RAVINE). The pillars stand on each rim either side
 * of the bridge's line; the ramps run down the near wall and up the far one, each along its wall.
 */
function ravinePieces(): StaticPiece[] {
    const P: StaticPiece[] = [];
    const R = RAVINE.rocks;
    for (const [u, k] of [
        [RAVINE.u - RAVINE.hw - R.back, 0],
        [RAVINE.u + RAVINE.hw + R.back, 2]
    ] as const)
        for (const side of [-1, 1]) {
            const t = RAVINE.line + side * R.half;
            // (sunk 0.3 m, so it stands on the slope of the ground under it)
            const y0 = groundUT(u, t) - 0.3;
            const half = (R.top + 0.3) / 2;
            P.push(
                piece(
                    'ravine-rock',
                    { type: 'cylinder', axis: 'y', r: R.r, half },
                    u,
                    y0 + half,
                    t,
                    stone(51 + k + (side > 0 ? 1 : 0)),
                    {
                        priority: 3
                    }
                )
            );
        }
    // the ramps: from the rim's height at `top` down to the bed at `bottom`, hugging each wall
    const m = RAVINE.ramps;
    for (const [u, rimU] of [
        [RAVINE.u - RAVINE.hw + m.half + 0.05, RAVINE.u - RAVINE.hw - 0.4],
        [RAVINE.u + RAVINE.hw - m.half - 0.05, RAVINE.u + RAVINE.hw + 0.4]
    ] as const) {
        const y0 = groundUT(rimU, m.top) - 0.05;
        const y1 = RAVINE.bed + 0.1;
        const len = Math.abs(m.bottom - m.top);
        const tilt = Math.atan2(y0 - y1, len);
        P.push({
            ...piece(
                'detour-ramp',
                boxS(Math.hypot(len, y0 - y1) / 2, m.thick, m.half),
                u,
                (y0 + y1) / 2 - m.thick / Math.cos(tilt),
                (m.top + m.bottom) / 2,
                stone(55),
                // (its long side across the road, falling towards the bottom's end)
                { roll: tilt }
            ),
            detour: 'ramp'
        });
    }
    return P;
}

function landmarkPieces(): StaticPiece[] {
    const P: StaticPiece[] = [];
    // the fire lookout: a timber cabin on four braced legs, with a hip roof and a hi-vis band
    {
        const { u, t } = LANDMARKS.lookout;
        const y = groundUT(u, t) - 0.3;
        const legH = 11;
        for (const [du, dt] of [
            [-1.3, -1.3],
            [-1.3, 1.3],
            [1.3, -1.3],
            [1.3, 1.3]
        ] as const)
            P.push(
                piece('lookout-leg', boxS(0.22, legH / 2, 0.22), u + du, y + legH / 2, t + dt, darkTimber, {
                    roll: -dt * 0.03,
                    pitch: du * 0.03
                })
            );
        // cross braces on each face
        for (const [du, dt, yaw] of [
            [-1.3, 0, 0],
            [1.3, 0, 0],
            [0, -1.3, Math.PI / 2],
            [0, 1.3, Math.PI / 2]
        ] as const)
            for (const [tilt, h] of [
                [-0.9, 0.3],
                [0.9, 0.3],
                [-0.9, 0.7],
                [0.9, 0.7]
            ] as const)
                P.push(
                    piece('lookout-brace', boxS(0.21, 0.21, 1.9), u + du, y + legH * h, t + dt, darkTimber, {
                        yaw,
                        pitch: tilt,
                        collide: false
                    })
                );
        P.push(
            piece('lookout-cabin', boxS(1.5, 1.0, 1.5), u, y + legH + 1.0, t, grain(M.Timber, 'y', 0.2, 5), {
                priority: 3
            })
        );
        P.push(
            piece('lookout-band', boxS(1.55, 0.21, 1.55), u, y + legH + 1.35, t, solid(M.HiVis, 0), { priority: 4 })
        );
        for (let n = 0; n < 3; n++)
            P.push(
                piece(
                    'lookout-roof',
                    boxS(1.8 - n * 0.55, 0.21, 1.8 - n * 0.55),
                    u,
                    y + legH + 2.2 + n * 0.4,
                    t,
                    solid(M.Galvanised, n & 1 ? 0 : 2),
                    { priority: 3 }
                )
            );
    }
    // the radio mast: a lattice tower banded orange and white, on a concrete pad, with a dish
    {
        const { u, t } = LANDMARKS.mast;
        const y = groundUT(u, t);
        const H = 18;
        P.push(piece('mast-pad', boxS(1.4, 0.4, 1.4), u, y + 0.1, t, concrete));
        P.push(
            piece('mast', boxS(0.4, H / 2, 0.4), u, y + H / 2, t, (_x, yy) =>
                voxel(Math.floor((yy + H / 2) / 2.25) & 1 ? M.HiVisStripe : M.HiVis, 0)
            )
        );
        P.push(
            piece(
                'mast-dish',
                { type: 'cylinder', axis: 'z', r: 0.8, half: 0.22 },
                u + 0.6,
                y + H * 0.7,
                t,
                solid(M.Galvanised, 2),
                {
                    collide: false,
                    yaw: 0.6,
                    priority: 3
                }
            )
        );
        P.push(piece('mast-hut', boxS(1.2, 1.0, 0.9), u - 2.2, y + 0.9, t + 0.4, concrete, { priority: 3 }));
    }
    return P;
}

// ------------------------------------------------------------------------------- trees, rocks, decor

interface Scene {
    layout: LevelLayout;
    /** Horizontal reach of each tree, rock and piece (m), for building only the tiles they touch. */
    treeR: number[];
    rockR: number[];
    pieceR: number[];
    /** Reeds (x, z, height m) and flowers (x, z, colour shade). */
    reeds: [number, number, number][];
    flowers: [number, number, number][];
}

const scenes = new Map<number, Scene>();

function inBounds(x: number, z: number, m: number): boolean {
    const B = VALLEY_BOUNDS;
    return x > B.minX + m && x < B.maxX - m && z > B.minZ + m && z < B.maxZ - m;
}

/** Keep-clear test for trees and rocks (route frame). */
function clearSpot(u: number, t: number, r: number): boolean {
    const a = Math.abs(t - roadT(u));
    if (a < 3.4 + r * 0.6) return false;
    if (scatterEdge(u, t) < 1.4 + r * 0.5) return false;
    if (yardBlend(u, t) > 0.02) return false;
    if (worksWeight(u, a) > 0.02) return false;
    if (Math.abs(u - WALL.u) < 2.5) return false;
    if (Math.hypot(u - SUMMIT_U, t) < 7) return false;
    for (const l of Object.values(LANDMARKS)) if (Math.hypot(u - l.u, t - l.t) < 4.5) return false;
    if (nearestPath(SIDE_PATHS, u, t, 2.4 + r * 0.6)) return false;
    for (const c of CHECKPOINTS) if (Math.hypot(u - c.u, t - c.t) < 4) return false;
    // the timber piles
    for (const [su, st] of STAGING) if (Math.hypot(u - su, t - st) < 4.5) return false;
    return true;
}

/** Where each area's timber waits (route frame), for keeping trees off it. */
const STAGING: [number, number][] = [
    [27, roadT(24) + 4.6],
    [76, roadT(76) + 4.4],
    [108, -4],
    [160, roadT(160) + 4.4],
    // the ravine's (#176), on the upper yard short of it
    [122.5, -6]
];

/**
 * The gorge's beam pile rests on two timber bearers (#89, #54): laid straight on the hillside, a
 * 3.2 m beam lies across the terrain's 0.2 m collision cells, rocks on a ridge between them (0.3 rad/s)
 * and creeps, and so never sleeps; three of the four did, the whole run. Each bearer runs along the
 * road under one end of the beams, its top level (a little above the highest ground under it), so
 * the beams lie on two flat faces. `top` is the bearers' top.
 */
const GORGE_PILE = (() => {
    const [gu, gt] = STAGING[1];
    const from = gu - 0.95;
    const to = gu + 0.9;
    const ends = [-1, 1].map((side) => gt + side * (BEAM_HALF.x - 0.45));
    let high = -Infinity;
    for (const t of ends)
        for (let u = from; u <= to + 1e-9; u += 0.1)
            for (const dt of [-0.1, 0, 0.1]) high = Math.max(high, groundUT(u, t + dt));
    return { u: (from + to) / 2, half: (to - from) / 2, ends, top: high + 0.04 };
})();

function scene(seed: number): Scene {
    const cached = scenes.get(seed);
    if (cached) return cached;
    const r = rng(seed * 7 + 11);
    const trees: TreeSpot[] = [];
    // the Timber Yard's own trees on its side of the creek
    for (const t of yardLayout(seed).trees) {
        if (t.z < -4) continue;
        const w = yardToWorld(t.x, t.z);
        trees.push({ ...t, x: w.x, z: w.z });
    }
    const add = (u: number, t: number, s: number, kind: 'pine' | 'oak' = 'pine') => {
        if (!clearSpot(u, t, s)) return;
        const w = routeToWorld(u, t);
        if (!inBounds(w.x, w.z, 2)) return;
        const yaw = r() * Math.PI * 2;
        // off the foot detours too (after the draw: every other tree stays where it was before them),
        // and the channels kept clear after the draws
        if (nearestPath(DETOUR_PATHS, u, t, 2.4 + s * 0.6)) return;
        if (scatterEdge(u, t, true) < 1.4 + s * 0.5) return;
        trees.push({ x: w.x, z: w.z, scale: s, yaw, kind });
    };
    const across = (spread: number, min: number) => (r() < 0.5 ? -1 : 1) * (min + r() * spread);
    // behind and beside the yard
    for (let n = 0; n < 50; n++) add(-60 + r() * 56, across(40, 20), 0.95 + r() * 0.5);
    for (let n = 0; n < 30; n++) add(-60 + r() * 42, across(20, 3), 0.95 + r() * 0.5);
    // the forest: thick along the road, the oaks by the creek
    for (let n = 0; n < 240; n++) add(6 + r() * 76, roadT(40) + across(42, 3.4), 0.9 + r() * 0.6);
    for (let n = 0; n < 18; n++) add(4 + r() * 10, across(18, 4), 1.1 + r() * 0.3, 'oak');
    // either side of the gorge and around the works
    for (let n = 0; n < 60; n++) add(80 + r() * 64, across(40, 18), 0.9 + r() * 0.5);
    // the mountainside: smaller pines, thinning towards the summit
    for (let n = 0; n < 170; n++) add(140 + r() * 60, roadT(165) + across(36, 4), 0.75 + r() * 0.5);
    for (let n = 0; n < 40; n++) add(-40 + r() * 280, across(30, 60), 0.9 + r() * 0.5);

    const rocks: RockSpot[] = [];
    const addRock = (u: number, t: number, s: number) => {
        if (!clearSpot(u, t, s * 1.5)) return;
        const w = routeToWorld(u, t);
        if (!inBounds(w.x, w.z, 2)) return;
        const rock = {
            x: w.x,
            z: w.z,
            rx: s * (1.1 + r() * 0.3),
            ry: s * (0.65 + r() * 0.2),
            rz: s * (0.9 + r() * 0.3),
            yaw: r() * Math.PI
        };
        // (the detours and the late channels after the draw, as for the trees)
        if (!nearestPath(DETOUR_PATHS, u, t, 2.4 + s * 1.5 * 0.6) && scatterEdge(u, t, true) >= 1.4 + s * 1.5 * 0.5)
            rocks.push(rock);
    };
    for (const t of yardLayout(seed).rocks) {
        if (t.z < -4) continue;
        const w = yardToWorld(t.x, t.z);
        rocks.push({ ...t, x: w.x, z: w.z });
    }
    for (let n = 0; n < 30; n++) addRock(6 + r() * 76, across(30, 4), 0.35 + r() * 0.4);
    for (let n = 0; n < 24; n++)
        addRock(gorgeU(0) + (r() < 0.5 ? -1 : 1) * (4 + r() * 4), across(40, 2), 0.4 + r() * 0.5);
    for (let n = 0; n < 50; n++) addRock(142 + r() * 70, across(30, 3.5), 0.4 + r() * 0.7);

    const pieces = valleyPieces();
    // reeds along the creek and the stream; flowers in the forest and on the summit meadow
    const reeds: [number, number, number][] = [];
    for (let n = 0; n < 700; n++) {
        const ditch = n % 3 === 0;
        const t = -90 + r() * 180;
        const side = r() < 0.5 ? -1 : 1;
        const u = ditch
            ? ditchU(t) + side * (DITCH.clearHw + 0.3 + r() * 0.7)
            : creekU(t) + side * (creekHW(t) + 0.35 + r() * 0.8);
        if (Math.abs(t - roadT(u)) < 2.4 || yardBlend(u, t) > 0.3) continue;
        const w = routeToWorld(u, t);
        if (!inBounds(w.x, w.z, 1)) continue;
        reeds.push([w.x, w.z, 0.15 + r() * r() * 0.5]);
    }
    const flowers: [number, number, number][] = [];
    for (let n = 0; n < 600; n++) {
        const summit = n % 3 === 0;
        const u = summit ? SUMMIT_U - 14 + r() * 26 : 6 + r() * 76;
        const t = summit ? across(14, 2.8) : roadT(u) + across(30, 2.2);
        if (Math.abs(t - roadT(u)) < 1.9 || scatterEdge(u, t) < 0.6 || nearestPath(SIDE_PATHS, u, t, 1.6)) continue;
        const w = routeToWorld(u, t);
        if (!inBounds(w.x, w.z, 1)) continue;
        const kind = r() < 0.3 ? 2 : 0;
        // (the detours and the late channels after the draw, as for the trees)
        if (nearestPath(DETOUR_PATHS, u, t, 1.6) || scatterEdge(u, t, true) < 0.6) continue;
        flowers.push([w.x, w.z, kind]);
    }

    const pineR = (s: number) => PINE_TIERS[0].r * s + 0.1;
    const oakR = (s: number) => (OAK.blobs[0][3] + 0.75) * s + 0.1;
    const reach = (p: StaticPiece) => {
        const s = p.shape;
        if (s.type === 'box') return Math.hypot(s.hx, s.hy, s.hz) + 0.1;
        if (s.type === 'cylinder') return Math.hypot(s.r, s.half) + 0.1;
        return Math.max(s.rx, s.ry, s.rz) + 0.1;
    };
    const sc: Scene = {
        layout: { trees, rocks, pieces },
        treeR: trees.map((t) => (t.kind === 'oak' ? oakR(t.scale) : pineR(t.scale))),
        rockR: rocks.map((k) => Math.max(k.rx, k.rz) + 0.15),
        pieceR: pieces.map(reach),
        reeds,
        flowers
    };
    scenes.set(seed, sc);
    return sc;
}

export function valleyLayout(seed = 1): LevelLayout {
    return scene(seed).layout;
}

// ------------------------------------------------------------------------------- building

/** Writes scenery (trees, rocks, pieces, decor) touching the rectangle (m); everything when null. */
function buildScenery(
    world: VoxelWorld,
    seed: number,
    rect: { x0: number; x1: number; z0: number; z1: number } | null,
    stats: RasterStats
): { trees: number; rocks: number; reeds: number } {
    const sc = scene(seed);
    const hit = (x: number, z: number, r: number) =>
        !rect || (x + r > rect.x0 && x - r < rect.x1 && z + r > rect.z0 && z - r < rect.z1);
    let trees = 0;
    sc.layout.trees.forEach((t, n) => {
        if (!hit(t.x, t.z, sc.treeR[n])) return;
        if (t.kind === 'oak') oak(world, t.x, t.z, surfaceY(t.x, t.z), t.scale, t.yaw, stats, n + seed * 17);
        else pine(world, t.x, t.z, surfaceY(t.x, t.z), t.scale, t.yaw, stats, n + seed * 17);
        trees++;
    });
    let rocks = 0;
    // the Timber Yard's logging stand (felled trees: the voxel worker follows the sim)
    VALLEY_FORESTRY.trees.forEach((t, n) => {
        if (!hit(t.x, t.z, STAND_CROWN_RADIUS)) return;
        drawStandTree(world, t, n, surfaceY(t.x, t.z), stats);
        trees++;
    });
    sc.layout.rocks.forEach((k, n) => {
        if (!hit(k.x, k.z, sc.rockR[n])) return;
        rock(world, k.x, k.z, surfaceY(k.x, k.z), k.rx, k.ry, k.rz, k.yaw, stats, n + 5);
        rocks++;
    });
    sc.layout.pieces.forEach((p, n) => {
        if (!hit(p.pose.p.x, p.pose.p.z, sc.pieceR[n])) return;
        world.rasterizeStatic(pieceVolume(p), p.pose, p.policy ?? 'coverage50', p.priority ?? 2, stats);
    });
    // single-cell decor only where cells are small enough to read as reeds and flowers
    let reeds = 0;
    if (GRID_SIZE <= 0.11) {
        for (const [x, z, h] of sc.reeds) {
            if (!hit(x, z, 0.1)) continue;
            const i = cellIndexX(x);
            const k = cellIndexZ(z);
            const top = topCell(cellCenterX(i), cellCenterZ(k));
            const n = Math.max(1, Math.round(h / GRID_SIZE));
            for (let j = 1; j <= n; j++) world.setStatic(i, top + j, k, voxel(M.Reed, (j + i) & 3), 1);
            reeds++;
        }
        for (const [x, z, shade] of sc.flowers) {
            if (!hit(x, z, 0.1)) continue;
            const i = cellIndexX(x);
            const k = cellIndexZ(z);
            world.setStatic(i, topCell(cellCenterX(i), cellCenterZ(k)) + 1, k, voxel(M.Flower, shade), 1);
        }
    }
    return { trees, rocks, reeds };
}

export function buildValley(world: VoxelWorld, seed = 1): LevelBuildResult {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const stats = createRasterStats();
    const columns = rasterizeTerrain(world, VALLEY_TERRAIN);
    const r = buildScenery(world, seed, null, stats);
    world.finalizeStatic();
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return { columns, staticCells: world.staticCellCount(), ...r, stats, ms: t1 - t0 };
}

function buildValleyTile(world: VoxelWorld, seed: number, r: ColumnRect, tile: { ti: number; tk: number }): number {
    const columns = rasterizeTerrainTile(world, VALLEY_TERRAIN, r, tile);
    const stats = createRasterStats();
    buildScenery(
        world,
        seed,
        { x0: r.i0 * GRID_SIZE, x1: (r.i1 + 1) * GRID_SIZE, z0: r.k0 * GRID_SIZE, z1: (r.k1 + 1) * GRID_SIZE },
        stats
    );
    return columns;
}

// ------------------------------------------------------------------------------- props and stages

const FLAT = Math.PI / 2;
/** A pose in the route frame (yaw about the route frame's own axes). */
function atUT(u: number, t: number, lift: number, yaw = 0, pitch = 0, roll = 0): Pose {
    const w = routeToWorld(u, t);
    return pose(w.x, groundUT(u, t) + lift, w.z, quatFromYawPitchRoll(ROUTE_YAW + yaw, pitch, roll));
}

/** The Yard's hand winch, where the Yard lies in the Valley. */
const VALLEY_WINCH: WinchSpot = (() => {
    const w = yardToWorld(YARD_WINCH.x, YARD_WINCH.z);
    return { x: w.x, z: w.z, y: YARD_WINCH.y, yaw: YARD_WINCH.yaw + ROUTE_YAW };
})();

/**
 * The works winch (#86): on the upper yard, set back from the retaining wall's lip in line with the
 * loading skid below, its drum's axle across the road. Cranked, it hauls the skid's end up the wall
 * and over the coping, and the skid leans there as a ramp.
 */
export const WORKS_WINCH: WinchSpot = (() => {
    const w = routeToWorld(WALL.u - WORKS_DRUM_OUT, WORKS_SKID.t);
    const r = routeToWorld(WORKS_HOOK_REST.u, WORKS_HOOK_REST.t);
    return {
        x: w.x,
        z: w.z,
        y: WALL.high,
        yaw: ROUTE_YAW,
        drumHeight: WORKS_DRUM_HEIGHT,
        // (the owner's pace ruling: the hook starts lowered into the lower yard, and it cranks faster)
        hookRest: { x: r.x, y: WALL.low + 0.05, z: r.z },
        windSpeed: WORKS_WIND_SPEED,
        minLength: WORKS_ROPE_STOP
    };
})();

/** The Timber Yard's logging stand and sawmill, where the yard is (area 1). */
const VALLEY_FORESTRY: ForestryDef = (() => {
    const y = YARD_FORESTRY;
    const saw = y.sawmill!;
    const w = yardToWorld(saw.x, saw.z);
    return {
        // positions and leans turned with the yard
        trees: y.trees.map((t) => ({
            ...yardToWorld(t.x, t.z),
            yaw: t.yaw + ROUTE_YAW,
            lean: t.lean && {
                x: t.lean.x * Math.cos(ROUTE_YAW) + t.lean.z * Math.sin(ROUTE_YAW),
                z: -t.lean.x * Math.sin(ROUTE_YAW) + t.lean.z * Math.cos(ROUTE_YAW)
            }
        })),
        sawmill: { x: w.x, z: w.z, yaw: saw.yaw + ROUTE_YAW, y: saw.y },
        axe: y.axe ? fromYard(y.axe) : null,
        ground: surfaceY
    };
})();

/**
 * The road closure (Epic 8, #77, src/sim/hazard-road.ts) on the forest road: the old logging track
 * (SIDE_PATHS) leaves the road at u = 11 and rejoins it at 35.5. Coming up the road, the sign at the
 * track's mouth clunks over to "closed, down the track", and a barrier stands across the road and
 * its cleared verges at u = 22. Take the track, or shift the barrier.
 */
export const CLOSURE_AT = { junction: 11, rejoin: 35.5, barrierU: 22, signU: 9, signT: 3.2 };

/**
 * The old fence line the barrier stands in: posts at u = 22, evenly spaced, from the barrier's ends
 * out across the valley floor, with a top rail between them at 1.5 m. The gaps under the rail
 * (1.1 m between posts) let a beaver through but not the ute: on foot, going round the barrier is
 * a way past; in the ute it is the logging track (the line leaves a gap where the track crosses),
 * or shift the barrier. The line holds the valley floor; the terraced sides beyond are not a wall
 * (the ute can climb them, 26 m out at most: a long way round, never quicker than the track in the
 * tests). Where something else already stops the ute (the log dump, a pine, the terraces), there is
 * no post: every post holds the ute somewhere, and the rail runs between neighbouring posts, up to
 * 5 m apart (tests/unit/road-closure.test.ts).
 */
export const CLOSURE_POSTS = {
    spacing: 1.25,
    gap: 1.1,
    half: { x: 0.08, y: 0.8, z: 0.08 },
    /** The rail's height (its middle, m above the ground at the posts). */
    rail: 1.52
};
/** The posts: the side (-1: left going up the road, +1: right) and how far out (m, from the road's centre). */
export function closurePostSpots(): { side: number; a: number }[] {
    const out: { side: number; a: number }[] = [];
    const runs: [number, number, number][] = [
        // left: from the barrier's end up the valley side, as far as the ute can climb (23 m out)
        [-1, BARRIER_HALF.x + CLOSURE_POSTS.gap + CLOSURE_POSTS.half.x, 24],
        // right: past the log dump out to the logging track (its own gap), and beyond it (the ute
        // climbs to 20 m out on this side)
        [1, 5.4, 22]
    ];
    const u = CLOSURE_AT.barrierU;
    // no post where something else already holds the ute (found by driving at the line every 0.2 m,
    // straight and at an angle, with each post taken out in turn, outermost first): the pine just
    // beyond the line at t -9.5, the log dump and the pine at t 4.7, and the terraces' benches
    const needless = [-23.98, -22.73, -21.48, -17.73, -16.48, -10.23, -8.98, 5.4, 7.9, 16.65, 17.9, 19.15, 21.65];
    for (const [side, first, last] of runs)
        for (let a = first; a <= last + 1e-6; a += CLOSURE_POSTS.spacing) {
            if (nearestPath(SIDE_PATHS, u, roadT(u) + side * a, 1.6 + 0.4)) continue;
            if (needless.some((v) => Math.abs(side * a - v) < 0.02)) continue;
            out.push({ side, a });
        }
    return out;
}
function closurePosts(): StaticPiece[] {
    const u = CLOSURE_AT.barrierU;
    const t0 = roadT(u);
    const H = CLOSURE_POSTS.half;
    const out: StaticPiece[] = [];
    const spots = closurePostSpots();
    const top = (a: number, side: number) => groundUT(u, t0 + side * a);
    spots.forEach((p, i) => {
        const t = t0 + p.side * p.a;
        out.push(piece('fence-post', boxS(H.x, H.y, H.z), u, groundUT(u, t) + H.y - 0.1, t, darkTimber));
        // the rail to the next post out on this side (an old rail, up to 5 m long), not across the track
        const q = spots[i + 1];
        if (!q || q.side !== p.side || q.a - p.a > 5.1) return;
        if (nearestPath(SIDE_PATHS, u, t0 + (p.side * (p.a + q.a)) / 2, 1.6 + 0.4)) return;
        const y0 = top(p.a, p.side) + CLOSURE_POSTS.rail;
        const y1 = top(q.a, q.side) + CLOSURE_POSTS.rail;
        const tm = t0 + (p.side * (p.a + q.a)) / 2;
        out.push(
            piece('fence-rail', boxS((q.a - p.a) / 2 + H.x, 0.04, 0.05), u, (y0 + y1) / 2, tm, darkTimber, {
                roll: Math.atan2(p.side * (y1 - y0), q.a - p.a),
                collide: false
            })
        );
    });
    return out;
}

export const VALLEY_ROAD_CLOSURE: RoadClosureSpec = (() => {
    const u = CLOSURE_AT.barrierU;
    const t = roadT(u);
    // the barrier's long axis (local x) across the road, square to it where it bends
    const slope = roadT(u + 0.5) - roadT(u - 0.5);
    const barrier = atUT(u, t, BARRIER_HALF.y + 0.02, Math.atan(slope));
    // the sign, right of the road: axis-aligned like the route signs (its face looks along -x, at
    // traffic coming up the road), its board snapped to 10 cm lines so its pixels fall on whole
    // cells (the board's middle is 1.6 m up the post, on a line: it is 12 pixels tall)
    const sw = routeToWorld(CLOSURE_AT.signU, roadT(CLOSURE_AT.signU) + CLOSURE_AT.signT);
    const snap = (v: number, off = 0) => Math.round((v - off) / 0.1) * 0.1 + off;
    const sy = snap(groundUT(CLOSURE_AT.signU, roadT(CLOSURE_AT.signU) + CLOSURE_AT.signT) + 1.6) - 1.6;
    const sign = pose(snap(sw.x), sy, snap(sw.z), quatFromYawPitchRoll(-Math.PI / 2, 0, 0));
    return {
        along: routeU,
        junction: CLOSURE_AT.junction,
        rejoin: CLOSURE_AT.rejoin,
        // past the creek (the yard's side is before it)
        from: 2,
        across: (x, z) => routeT(x, z) - roadT(routeU(x, z)),
        track: (x, z) => {
            const track = SIDE_PATHS.filter((q) => q.name === 'logging-track');
            return !!nearestPath(track, routeU(x, z), routeT(x, z), track[0].halfWidth + 0.6);
        },
        roadHalf: 1.6,
        barrier,
        barrierHalf: BARRIER_HALF,
        sign
    };
})();

/** How many of each prop the Valley uses (sim/lab-entities.ts sizes its pools from these). */
export const VALLEY_PROPS = { planks: 12, beams: 12, crates: 0, culvertPlanks: CULVERT_PLANKS };

function valleyProps(): PropPlacement[] {
    const P: PropPlacement[] = yardProps().map((p) => ({ name: p.name, pose: fromYard(p.pose) }));
    // forest road: three long beams at the log dump, side by side (long axis across the road)
    const [lu, lt] = STAGING[0];
    for (let n = 0; n < 3; n++) P.push({ name: `beam-${2 + n}`, pose: atUT(lu - 0.45 + n * 0.45, lt, 0.08, 0, FLAT) });
    // ...and the culvert's deck planks beside them (CULVERT_PLANKS), in two stacks down the road from
    // them (up the road a beam carried off the dump swings through, turning to go)
    for (let n = 0; n < CULVERT_PLANKS; n++) {
        const stack = n % 2;
        const level = Math.floor(n / 2);
        P.push({
            name: `extra-plank-${CULVERT_PLANK0 + n}`,
            pose: atUT(lu - 1.4 - stack * 0.4, lt, 0.06 + level * 0.105, 0, FLAT)
        });
    }
    // the gorge: four beams and four planks on a pile before the edge
    const [gu, gt] = STAGING[1];
    // (on the pile's bearers, GORGE_PILE)
    for (let n = 0; n < 4; n++) {
        const u = gu - 0.7 + n * 0.45;
        P.push({
            name: `beam-${5 + n}`,
            pose: atUT(u, gt, GORGE_PILE.top + BEAM_HALF.z + 0.01 - groundUT(u, gt), 0, FLAT)
        });
    }
    for (let n = 0; n < 4; n++)
        P.push({ name: `extra-plank-${5 + n}`, pose: atUT(gu - 3, gt + 0.4, 0.06 + n * 0.105, 0, FLAT) });
    // the road closure's barrier (hidden until the closure sets it across the road)
    P.push({ name: 'barrier', pose: VALLEY_ROAD_CLOSURE.barrier });
    // the works' loading skid (#86), flat in the lower yard, along the road, for the works winch
    P.push({ name: 'skid', pose: atUT(WORKS_SKID.u, WORKS_SKID.t, SKID_HALF.y + 0.01, Math.PI / 2) });
    // the mountain: three beams and three planks
    const [mu, mt] = STAGING[3];
    for (let n = 0; n < 3; n++) P.push({ name: `beam-${9 + n}`, pose: atUT(mu - 0.45 + n * 0.45, mt, 0.08, 0, FLAT) });
    for (let n = 0; n < 3; n++)
        P.push({ name: `extra-plank-${9 + n}`, pose: atUT(mu - 3, mt + 0.3, 0.06 + n * 0.105, 0, FLAT) });
    // the ravine (#176): its deck's four beams and eighteen planks (RAVINE_PILE)
    const [ru, rt] = STAGING[4];
    for (let n = 0; n < RAVINE_PILE.beams; n++)
        P.push({ name: `beam-${EXTRA_BEAMS + n}`, pose: atUT(ru - 1.2 + n * 0.45, rt, 0.08, 0, FLAT) });
    for (let n = 0; n < RAVINE_PILE.planks; n++) {
        const stack = n % 3;
        const level = Math.floor(n / 3);
        P.push({
            name: ravinePlank(n),
            pose: atUT(ru + 1.0 + stack * 0.4, rt, 0.06 + level * 0.105, 0, FLAT)
        });
    }
    return P;
}

/**
 * The ravine's pile (#176): the pieces of its designed rope bridge's deck: the sawmill's four spare
 * beams and fifteen spare planks, and the ravine's own three planks (RAVINE_PLANKS).
 */
export const RAVINE_PILE = { beams: 4, planks: 15 + RAVINE_PLANKS };
/** The pile's n-th plank's entity name. */
export const ravinePlank = (n: number): string => `extra-plank-${n < 15 ? SAWN_PLANK0 + n : RAVINE_PLANK0 + n - 15}`;

const square = (u: number, t: number, half: number): Rect => {
    const w = routeToWorld(u, t);
    return { minX: w.x - half, maxX: w.x + half, minZ: w.z - half, maxZ: w.z + half };
};
/** A point just short of a checkpoint (where players and the bucket restart). */
const restart = (u: number, t: number) => {
    const w = routeToWorld(u, t);
    return { x: w.x, z: w.z, yaw: ROUTE_YAW };
};
const bucketAt = (u: number, t: number) => {
    const w = routeToWorld(u, t);
    return { x: w.x, z: w.z, y: groundUT(u, t) + 0.03 };
};

const stump = yardToWorld(BUCKET_STUMP.x, BUCKET_STUMP.z);

/**
 * Water butts beyond the yard (Epic 7), each filling a bucket standing on a stage's spare-bucket
 * spot, its barrel to the side of the road (+t).
 */
function valleyButts(): ReturnType<typeof waterButt>[] {
    const butt = (name: string, u: number, t: number, litres: number, opensAt: number) => {
        const w = routeToWorld(u, t);
        const b = waterButt(name, w.x, w.z, groundUT(u, t), groundUT(u, t + 0.62), -Math.PI / 4, litres);
        return { ...b, source: { ...b.source, opensAt } };
    };
    // each past a crossing a beaver can jump: shut until the stage it serves (the Works, the summit),
    // so a dry bucket thrown over can't be refilled before the crossing's flag
    return [butt('works water tank', 96, 1.8, 30, 4), butt('mountain spring butt', 175, roadT(175) + 0.8, 20, 6)];
}

function valleySources(): WaterSource[] {
    const y = yardButt().source;
    const w = yardToWorld(y.x, y.z);
    return [{ ...y, x: w.x, z: w.z }, ...valleyButts().map((b) => b.source)];
}

const summit = routeToWorld(SUMMIT_U, 0);

/**
 * Each flag past the yard wants at least this much water in the bucket (litres): a thrown bucket
 * lands with its water gone (0.02 L at most, measured), one carried over a crossing keeps nearly all
 * of its 10 L, so the crossings have to be built.
 */
export const FLAG_LITRES = 1;
/** A bucket lost at a stage with no water nearby comes back with this much in it (litres). */
export const SPARE_LITRES = 3;

export const VALLEY_STAGES: LevelStage[] = [
    {
        name: 'Timber Yard',
        objective: 'Take the bucket from its stump down to the flag by the old bridge',
        goal: square(CHECKPOINTS[0].u, CHECKPOINTS[0].t, 1.8),
        start: { x: stump.x, z: stump.z, yaw: ROUTE_YAW },
        bucket: { x: stump.x, z: stump.z, y: BUCKET_STUMP.top + 0.01 }
    },
    {
        name: 'Shallow Creek',
        objective: 'Bridge the creek, bucket to the flag (the stepping stones are feet only)',
        goal: square(CHECKPOINTS[1].u, CHECKPOINTS[1].t, 2.6),
        start: restart(-4.5, 1),
        bucket: bucketAt(-4.5, 1.6),
        minLitres: FLAG_LITRES
    },
    {
        name: 'Forest Road',
        objective: 'Carry the long beams over the culvert (the fallen trunk is feet only)',
        goal: square(CHECKPOINTS[2].u, CHECKPOINTS[2].t, 2.6),
        start: restart(8, roadT(8)),
        bucket: bucketAt(8, roadT(8) + 0.8),
        minLitres: FLAG_LITRES,
        spareLitres: SPARE_LITRES
    },
    {
        name: 'Gorge',
        objective: 'Span the gorge to the old pier and on to the far side',
        goal: square(CHECKPOINTS[3].u, CHECKPOINTS[3].t, 2.6),
        start: restart(50, roadT(50)),
        bucket: bucketAt(50, roadT(50) + 0.8),
        minLitres: FLAG_LITRES,
        spareLitres: SPARE_LITRES
    },
    {
        name: 'Old Industrial Works',
        objective: 'Winch the skid up the wall, carry the bucket up the ramp',
        goal: square(CHECKPOINTS[4].u, CHECKPOINTS[4].t, 3),
        start: restart(96, 1),
        bucket: bucketAt(96, 1.8),
        minLitres: FLAG_LITRES
    },
    {
        name: 'Mountain Approach',
        objective: 'Rope-bridge the ravine, then bridge the crevasse (the ramps and boulders are feet only)',
        goal: square(CHECKPOINTS[5].u, CHECKPOINTS[5].t, 2.6),
        // (short of the ravine, #176: the bucket goes over its bridge)
        start: restart(125, -2),
        bucket: bucketAt(125, -1.2),
        minLitres: FLAG_LITRES,
        // (the works tank is below the retaining wall)
        spareLitres: SPARE_LITRES
    },
    {
        name: 'Flower Summit',
        objective: 'Water the flower: hold the bucket in the stone ring and pour (R)',
        goal: square(SUMMIT_U, 0, 2.0),
        start: restart(175, roadT(175)),
        bucket: bucketAt(175, roadT(175) + 0.8),
        flower: { x: summit.x, z: summit.z, r: 2.2 }
    }
];

// ------------------------------------------------------------------------------- hazards and weather

/** In the creek's channel (and a hand's width over its lip), anywhere along it. */
function inCreek(x: number, z: number): boolean {
    const u = routeU(x, z);
    const t = routeT(x, z);
    return Math.abs(u - creekU(t)) < creekHW(t) + 0.3;
}

/** Along the route (u) from `u0` to `u1`: a weather area. */
const alongRoute =
    (u0: number, u1: number) =>
    (x: number, z: number): boolean => {
        const u = routeU(x, z);
        return u >= u0 && u < u1;
    };
/** Downstream (+t: the creek, the culvert and the gorge all run across the route). */
const DOWNSTREAM = { x: Math.SQRT1_2, z: Math.SQRT1_2 };

/**
 * The weather along the journey (src/sim/weather.ts, Epic 9 #88), one kind per area, each once a
 * run, a seeded moment after the first player gets there; the hazard director keeps it one hazard
 * at a time with the flood. Counterplay (tests/unit/valley-weather.test.ts):
 * - rain on the forest road: wet timber slips (a grip gives less force, HAZARD.wetGrip): a heavy beam
 *   carried alone slips out; carry it together. (The river rises a little too: atmosphere, it
 *   reaches no bridge.)
 * - mist over the gorge: atmosphere only (not a hazard: no budget, no toast); the view closes in;
 * - a fog bank on the mountain road: the view closes in to the near world's edge at most (only for
 *   players in that area); the road's edge posts are close enough to steer by;
 * - a snow squall at the crevasse: a crosswind on carried planks, more than one grip holds at
 *   chest height; carry them low or together.
 */
export const VALLEY_WEATHER_ZONES: WeatherZone[] = [
    {
        name: 'Forest Road',
        kind: WEATHER.rain,
        contains: alongRoute(10, 74),
        tellS: 6,
        activeS: 45,
        clearS: 10,
        delayS: 12,
        delayJitterS: 10,
        riverRise: 0.35,
        current: { x: DOWNSTREAM.x * 0.6, z: DOWNSTREAM.z * 0.6 },
        fogEnd: 150,
        tell: '🌧 Rain on the forest road! Wet timber slips: carry heavy pieces together.',
        clear: 'The rain eases off. Grips are dry again.'
    },
    {
        name: 'Gorge',
        kind: WEATHER.mist,
        contains: alongRoute(74, 100),
        tellS: 5,
        activeS: 40,
        clearS: 10,
        delayS: 6,
        delayJitterS: 6,
        fogEnd: 55,
        // atmosphere, not a hazard: nothing to beat, so it takes no part in the budget and says nothing
        atmosphere: true,
        veil: true,
        tell: '',
        clear: ''
    },
    {
        name: 'Mountain Approach',
        kind: WEATHER.fog,
        contains: alongRoute(138, 166),
        tellS: 6,
        activeS: 40,
        clearS: 12,
        delayS: 4,
        delayJitterS: 6,
        fogEnd: 30,
        veil: true,
        tell: '🌫 A fog bank rolls down the mountain. Keep to the road: follow the edge posts.',
        clear: 'The fog thins and lifts off the road.'
    },
    {
        name: 'Crevasse',
        kind: WEATHER.snow,
        contains: alongRoute(166, 196),
        tellS: 5,
        activeS: 35,
        clearS: 8,
        delayS: 4,
        delayJitterS: 8,
        fogEnd: 80,
        wind: { force: 1000, dir: Math.atan2(DOWNSTREAM.z, DOWNSTREAM.x) },
        tell: '❄ Snow on the wind! A squall is coming across the road: carry planks low, or together.',
        clear: 'The squall blows over.'
    }
];

/**
 * The gorge's surge (#88, src/sim/hazard-surge.ts): from the works' outfall in the far wall, down the
 * gorge's channel past the crossing (towards -t), up to a little over the deck. Timber it takes is
 * left on the near bank downstream of the road.
 */
export const GORGE_SURGE = {
    /** Its top over the rims (m): the deck (a beam on a cap) and a little more. */
    over: 0.6,
    /**
     * The near bank's washup spots, downstream of the road: two rows (t), and in each, side by side
     * this far back from the near edge (m). Timber is left lying along t, as the pile's beams lie, so
     * they sit 0.5 m apart, and the rows a beam's length and a little apart.
     */
    washT: [-5.5, -9.0],
    washBack: [2.0, 2.5, 3.0, 3.5],
    /** The channel it runs in, from the outfall down past the crossing (t). */
    fromT: 16,
    toT: -14,
    /** A piece this near the road's line (t), over the gap, sets it off. */
    spanHalfT: 2.0
};

function gorgeSurge(): SurgeSpec {
    const inGap = (u: number, t: number) => Math.abs(u - gorgeU(t)) < GORGE.hw;
    const d0 = routeToWorld(GORGE.u, 0);
    const d1 = routeToWorld(GORGE.u, -1);
    return {
        span: (x, y, z) => {
            const t = routeT(x, z);
            return Math.abs(t) < GORGE_SURGE.spanHalfT && y > WALL.low - 0.5 && inGap(routeU(x, z), t);
        },
        zone: (x, z) => {
            const t = routeT(x, z);
            return t < GORGE_SURGE.fromT && t > GORGE_SURGE.toT && inGap(routeU(x, z), t);
        },
        top: WALL.low + GORGE_SURGE.over,
        dir: { x: d1.x - d0.x, z: d1.z - d0.z },
        downY: WALL.low - 0.8,
        washup: GORGE_SURGE.washT.flatMap((t) =>
            GORGE_SURGE.washBack.map((back) => {
                const w = routeToWorld(gorgeU(t) - GORGE.hw - back, t);
                return { x: w.x, y: valleyHeight(w.x, w.z) + BEAM_HALF.z + 0.05, z: w.z };
            })
        ),
        over: (x, z) => routeU(x, z) > gorgeU(routeT(x, z)) + GORGE.hw + 0.3,
        fx: (() => {
            const c = routeToWorld(gorgeU(0), 0);
            return { outfall: valleyWaterfall(), crossing: { x: c.x, y: WALL.low + 0.2, z: c.z } };
        })()
    };
}

/**
 * The Valley's hazards: the Timber Yard's flood at Shallow Creek (the same crossing, turned with
 * the yard), and the weather. No aimed gust: the Valley's water covers the whole map, so "near the
 * water" would be everywhere; the snow's crosswind is the mountain's gust.
 */
export const VALLEY_HAZARDS: HazardSpec = (() => {
    const near = yardToWorld(BRIDGE_X, BRIDGE.nearFace);
    const far = yardToWorld(BRIDGE_X, BRIDGE.farFace);
    // the crossing's frame: its z along the yard's z (towards the yard)
    const yaw = Math.atan2(near.x - far.x, near.z - far.z);
    const n = crossingFrame({ yaw }, near);
    const f = crossingFrame({ yaw }, far);
    const cur = yardToWorld(BRIDGE_X + 1.3, 0);
    const c0 = yardToWorld(BRIDGE_X, 0);
    return {
        seed: 1,
        flood: {
            peakY: FLOOD_PEAK_Y,
            current: { x: cur.x - c0.x, z: cur.z - c0.z },
            crossing: { x: n.x, halfX: BRIDGE.halfWidth + 0.3, z0: n.z, z1: f.z, yaw },
            washup: floodWashup().map((w) => ({ ...yardToWorld(w.x, w.z), y: w.y })),
            // the creek's channel only: the Valley's water area covers the map, and the banks
            // (the yard at 0.4 m) are lower than the flood's peak
            channel: inCreek
        },
        weather: { zones: VALLEY_WEATHER_ZONES },
        surge: gorgeSurge(),
        // the Timber Yard's goose, on its bank by the bucket's stump (#78)
        goose: (() => {
            const g = yardToWorld(GOOSE_PATCH.x, GOOSE_PATCH.z);
            return {
                x: g.x,
                z: g.z,
                yaw: GOOSE_PATCH.yaw + ROUTE_YAW,
                allowed: (x: number, z: number) => {
                    const y = worldToYard(x, z);
                    return gooseAllowed(y.x, y.z);
                },
                ground: valleyHeight
            };
        })()
    };
})();

/** Ground the player may be put back on after a fall. */
function isSafe(x: number, z: number): boolean {
    return channelEdge(routeU(x, z), routeT(x, z)) > 0.9;
}

/** How far below a gap's lower rim the bucket must lie to count as down in it (#152). */
const GAP_LOST_DEPTH = 0.5;
/** Where a gap's rim is read: this far outside its edge, either side. */
const GAP_RIM_OUT = 0.6;

/**
 * Down in a crossing's gap (#152): inside a channel (CHANNELS, so a retuned crossing needs no change
 * here) and well below the lower of its two rims, read from the ground either side. A bucket lying on
 * a bridge or the gorge's pier is above that (a detour piece has its own rule, #87).
 */
function lostInGap(x: number, y: number, z: number): boolean {
    const u = routeU(x, z);
    const t = routeT(x, z);
    for (const c of CHANNELS) {
        const mid = c.centre(t);
        const hw = c.hw(t);
        if (Math.abs(u - mid) >= hw) continue;
        const rim = Math.min(groundUT(mid - hw - GAP_RIM_OUT, t), groundUT(mid + hw + GAP_RIM_OUT, t));
        if (y < rim - GAP_LOST_DEPTH) return true;
    }
    return false;
}

const wsock = yardToWorld(WINDSOCK.x, WINDSOCK.z);
const spawn = yardToWorld(1.2, 6.2);
const orbitFrom = yardToWorld(9, 12);
const orbitTo = yardToWorld(-1, 0);
const yardActors = {
    beaver: fromYard(pose(-6.3, YARD_Y, 7.4, quatFromYawPitchRoll(2.4, 0, 0))),
    ute: fromYard(pose(-10.5, YARD_Y + 0.002, 4.6, quatFromYawPitchRoll(Math.PI / 2 + 0.15, 0, 0)))
};

/** Where the gorge's waterfall comes out of the far wall (route coordinates: along u, across t). */
function waterfallSpot(): { u: number; t: number } {
    const t = 15;
    return { u: gorgeU(t) + GORGE.hw, t };
}

/** The waterfall's middle, in the world: its roar is heard from here (Epic 8, #80). */
export function valleyWaterfall(): { x: number; y: number; z: number } {
    const { u, t } = waterfallSpot();
    const w = routeToWorld(u - 0.35, t);
    return { x: w.x, y: (WALL.low - 0.6 + CREEK_WATER_Y) / 2, z: w.z };
}

export const valleyLevel: LevelDef = {
    id: 'valley',
    name: 'The Valley',
    bounds: VALLEY_BOUNDS,
    playArea: { minX: -109, maxX: 109, minZ: -109, maxZ: 109 },
    // (the water area is the whole map; floods keep to the creek's channel, and the drawn surface
    // stops just under the Timber Yard's banks)
    water: { y: CREEK_WATER_Y, cx: 0, cz: 0, halfX: 112, halfZ: 112, drawMaxY: YARD_Y - 0.02 },
    sounds: { waterfalls: [valleyWaterfall()] },
    terrainHeight: valleyHeight,
    iceAt: valleyIceAt,
    layout: valleyLayout,
    build: buildValley,
    stream: {
        buildTile: buildValleyTile,
        radius: 36,
        lowRadius: 24,
        farCm: 40,
        fog: { start: 30, end: 260 }
    },
    sun: { elevation: 9, azimuth: 105 - 45 },
    wind: { dir: Math.PI * 0.3, base: 1.4, gust: 3.6 },
    windsock: { x: wsock.x, z: wsock.z, height: WINDSOCK.height },
    spawn: { x: spawn.x, z: spawn.z, yaw: 0.12 + ROUTE_YAW, pitch: -0.1 },
    orbitHome: {
        pos: [orbitFrom.x, 4.2, orbitFrom.z],
        focus: [orbitTo.x, 0.5, orbitTo.z]
    },
    startFirstPerson: true,
    actors: {
        beaver: { mode: 'idle', pose: yardActors.beaver },
        ute: { mode: 'drivable', pose: yardActors.ute }
    },
    props: valleyProps(),
    forestry: VALLEY_FORESTRY,
    winches: [VALLEY_WINCH, WORKS_WINCH],
    hazards: { ...VALLEY_HAZARDS, roadClosure: VALLEY_ROAD_CLOSURE },
    rules: {
        objective: 'Bring water to the flower on the summit',
        goal: VALLEY_STAGES[VALLEY_STAGES.length - 1].goal,
        fallY: -0.2,
        isSafe,
        lostY: CREEK_WATER_Y + 0.15,
        lostAt: lostInGap,
        stages: VALLEY_STAGES,
        waterSources: valleySources()
    },
    scriptedProps: false
};
