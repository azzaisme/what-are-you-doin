/**
 * Physics adapter (design doc §6.1, ADR 0008). Rapier owns a continuous world with simplified
 * colliders; the simulation reads body poses into its entities each fixed tick and publishes them
 * as snapshots. Nothing here knows about rendering or voxels: collision never comes from voxel
 * occupancy, and nothing from the renderer flows back in.
 *
 * Engine-free (no PlayCanvas). Rapier must be initialized first (initPhysics).
 */

import RAPIER from '@dimforge/rapier3d-compat';

import type { Pose } from '../../voxels/math.ts';
import { SIM_DT } from '../clock.ts';

import { GRAB, clampHold, effectiveMassAlong, grabForce, throwImpulse, viewDir, wristTorque } from './grab.ts';
import type { GrabForceResult, Quat, Vec3Like, WristResult } from './grab.ts';

let ready: Promise<void> | null = null;

/** Loads the Rapier WASM module once. Must be awaited before creating a PhysicsWorld. */
export function initPhysics(): Promise<void> {
    if (!ready) {
        // Rapier 0.21 logs a deprecation notice for its own internal init call; keep the console clean
        const warn = console.warn;
        console.warn = (...a: unknown[]) => {
            if (typeof a[0] === 'string' && a[0].includes('deprecated parameters')) return;
            warn(...a);
        };
        ready = RAPIER.init().finally(() => {
            console.warn = warn;
        });
    }
    return ready;
}

export const GRAVITY = 9.81;

/** Collision layers (membership << 16 | filter). */
export const LAYER = {
    static: 1,
    prop: 2,
    player: 4,
    kinematic: 8,
    held: 16
} as const;
const ALL = 0xffff;
export const groups = (member: number, filter: number) => ((member & 0xffff) << 16) | (filter & 0xffff);

const HEIGHT_CACHE = new WeakMap<(x: number, z: number) => number, Map<string, Float32Array>>();

/** Safety bounds applied after every step (design doc §6.1: bound angular velocity etc.). */
export const LIMITS = {
    maxLinvel: 30,
    maxAngvel: 30,
    /** Bodies below this height or outside the box are put back at their spawn pose. */
    killY: -6,
    minX: -30,
    maxX: 30,
    minZ: -44,
    maxZ: 16
} as const;

export type ShapeSpec =
    | { type: 'box'; hx: number; hy: number; hz: number }
    | { type: 'ball'; r: number }
    /** Cylinder along an axis, centred, optionally offset along Y (bucket origin at its base). */
    | { type: 'cylinder'; axis: 'x' | 'y' | 'z'; r: number; half: number; offsetY?: number }
    | { type: 'capsule'; half: number; r: number; offsetY?: number };

export interface BodyOptions {
    density: number;
    friction?: number;
    restitution?: number;
    linearDamping?: number;
    angularDamping?: number;
    ccd?: boolean;
    grabbable?: boolean;
    /** Body-local point always used as the grab anchor (a bucket is held by its handle). */
    grabPoint?: { x: number; y: number; z: number };
    /** Wrist strength for this body (N m), instead of GRAB.maxTorque (long timber is braced). */
    wristTorque?: number;
    /** Timber: takes nails (src/sim/joints). */
    nailable?: boolean;
    /** How this body flies when thrown, instead of the general throw (see ThrowSpec). */
    throw?: ThrowSpec;
    /**
     * Long timber carried balanced (the tutorial's long plank): wherever it is grabbed, the grip
     * slides onto its long axis (local X), this far (m) behind its middle when it points the way you
     * face (centred when it lies across you), so the rest of it reaches ahead.
     */
    carryAhead?: number;
    /**
     * Heavy to swing round (the road closure's barrier): carried by one player, the hand follows a
     * turn of the view at most this fast (m/s), as with something hanging from a grab point
     * (GRAB.handSpeed), so turning while dragging it round a corner swings it round behind you
     * instead of jumping the hold point metres ahead of it. Walking is not slowed: the hand keeps
     * up with the eye. A snag (it caught on something while you walk on) still lets go.
     */
    handSpeed?: number;
}

/**
 * A body's own throw (planks): the impulse cap instead of GRAB.maxThrowImpulse (the desired speed
 * stays GRAB.throwSpeed), and a steady release that lets go without the spin the grip gave it, so
 * it flies flat along the view instead of tumbling.
 */
export interface ThrowSpec {
    maxImpulse: number;
    steady: boolean;
}

export interface PhysBody {
    /** Entity id this body drives. */
    id: number;
    body: RAPIER.RigidBody;
    colliders: RAPIER.Collider[];
    kind: 'dynamic' | 'kinematic';
    grabbable: boolean;
    spawn: Pose;
    baseAngularDamping: number;
    enabled: boolean;
    /** Average projected area (m^2) the wind acts on (surface area / 4 for convex shapes). */
    windArea: number;
    /** Nailed into a structure (Epic 5 joints set it): a character's controller does not shove it. */
    nailed?: boolean;
    /** Body-local grab anchor override (see BodyOptions.grabPoint). */
    grabPoint?: { x: number; y: number; z: number };
    /** See BodyOptions.wristTorque. */
    wristTorque?: number;
    /** Never sleeps (the ute): left out of the active-body count, which tracks things settling. */
    alwaysAwake?: boolean;
    /** See BodyOptions.nailable. */
    nailable?: boolean;
    /** See BodyOptions.throw. */
    throw?: ThrowSpec;
    /** See BodyOptions.carryAhead. */
    carryAhead?: number;
    /** See BodyOptions.handSpeed. */
    handSpeed?: number;
    /** The collision shape of a single-shape body (floodwater samples it: sim/physics/water.ts). */
    shape?: ShapeSpec;
    /**
     * Towed, not carried (the log dolly, Epic 5 #52): a grip on it only pulls it along the ground,
     * horizontally, with the same cap (GRAB.maxForce) and the same letting go when it will not come;
     * no lift, no wrist (it swings about the hand like a cart's handle).
     */
    towed?: boolean;
}

/**
 * After a release, the body's speed is bounded for this many ticks to max(RELEASE_MIN_CAP, 1.2 x its
 * speed at release, plus any throw). A grab that snags can leave a body pressed into a tree or rock;
 * without this, Rapier's penetration recovery could fling it (measured: a plank at 21 m/s).
 */
export const RELEASE_GUARD_TICKS = 30;
/**
 * Setting down a hanging body (the bucket), as a hand would, so a quick set-down spills nothing
 * (Epic 9; Epic 10 measured 0.5-1.4 L lost setting it down mid-swing at a flag):
 * - steady: the hand holds still, slowing its swing about the grip (`damping`, 1/s), until it has
 *   hung still (within `level` rad of upright, swinging slower than `still` rad/s, moving over the
 *   ground slower than `drift` m/s) for `calm` s, or `steady` s at most. One already hanging still
 *   (carried at a walk it hangs steady, but stopping swings it) is lowered at once;
 * - lowered: the hand goes down, easing up to `speed` (m/s) over `ease` s, so the water keeps its
 *   weight, until the grip has gone `slack` (m) slack (what is below holds it up), or `reach` (m);
 * - let go: once resting it has swung slower than `still` for `restCalm` s (not at the top of a
 *   swing), or after `wait` s.
 */
export const SET_DOWN = {
    speed: 1.2,
    slack: 0.12,
    reach: 2.2,
    damping: 4,
    level: 0.15,
    still: 0.8,
    drift: 0.2,
    calm: 0.25,
    steady: 0.75,
    ease: 0.3,
    restCalm: 0.15,
    wait: 1
} as const;
/** How far a poured bucket tips from hanging (rad): past horizontal, mouth down towards the view. */
export const POUR_ANGLE = (115 * Math.PI) / 180;
export const RELEASE_MIN_CAP = 8;
/** A heavy prop's hand-speed cap eases back in over this long (s) when a shared hold becomes a lone one. */
export const SWING_EASE_S = 0.3;
/** A towing hand's reach ahead of the eye, level (m; PhysBody.towed: the log dolly). */
export const TOW_REACH = 1.0;
/** Long timber carried balanced (BodyOptions.carryAhead) is held as if looking this far down (rad). */
export const CARRY_PITCH = -0.35;

export interface PhysicsStats {
    /** Wall time of the last Rapier step and of everything this adapter does around it (ms). */
    stepMs: number;
    tickMs: number;
    activeBodies: number;
    enabledBodies: number;
    /** Velocity clamps applied (cumulative) - a rising count means something is fighting. */
    linClamps: number;
    angClamps: number;
    /**
     * Of those, the clamps on a nailed piece (cumulative): its joints fighting. A loose piece
     * spinning off after its joints broke (kicked by a wheel) is counted above, not here.
     */
    jointedClamps: number;
    /** Bodies put back after falling out of the world (cumulative). */
    recovered: number;
    /** Post-release speed bounds applied (cumulative; see RELEASE_GUARD_TICKS). */
    releaseClamps: number;
    /** Grab telemetry. */
    holding: number;
    grabError: number;
    grabForce: number;
    grabSaturated: boolean;
    maxHeldSpeed: number;
    grabBreaks: number;
}

export interface CharacterState {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    grounded: boolean;
    /** Standing on ice (#86): less grip, and a slide downhill. */
    onIce?: boolean;
}

export const CHARACTER = {
    radius: 0.3,
    /** Capsule half height of the cylindrical part: total height 2 * (half + radius) = 1.4 m. */
    half: 0.4,
    walk: 2.2,
    run: 4.2,
    jump: 4.2,
    accelGround: 14,
    accelAir: 3,
    /** On ice (#86): the grip (how fast the move follows the wish) and the slide downhill (x g sin slope). */
    accelIce: 1.5,
    iceSlide: 0.35,
    /**
     * The highest step (m, its top above the ground the beaver stands on) walked up empty-handed, at
     * any walking speed (from STEP_MIN_WISH): our own step-up (PhysicsWorld.moveCharacter). Rapier's
     * autostep alone lifted nothing at a stroll and only some low edges at a run.
     */
    stepHeight: 0.32,
    /**
     * The highest step walked up with the bucket in hand (Epic 5), at any walking speed. Over the step
     * onto the crevasse cantilever's back end (0.175 or 0.204 m as a beaver meets it, by which lip row
     * it pivots on), and under the works' operator's steps (risers of 0.45 and more).
     */
    stepHeightBucket: 0.26,
    /** How far past a step's edge the middle of a beaver must find its top to step up onto it (m). */
    stepMinWidth: 0.12,
    snap: 0.3,
    maxClimb: (50 * Math.PI) / 180,
    minSlide: (55 * Math.PI) / 180,
    /** Mass used to push dynamic props (bounded pushing, no infinite-mass shoves). */
    pushMass: 60,
    /** A beaver's own weight on what it stands on (kg; the same 60 as it pushes with). */
    mass: 60
} as const;

/**
 * Foot detours (#87): how far down (m) a character's foot ball is swept to find the piece it stands
 * on (the controller keeps it 2 cm up), and how much the contact must face up (the normal's
 * vertical part: 0.2 is a rim on a corner 0.29 m out from the middle).
 */
const DETOUR_FOOT_REACH = 0.06;
const DETOUR_FOOT_UP = 0.2;

/** What a character's feet rest on: a ball at the bottom of its capsule, a little wider. */
const FOOT = new RAPIER.Ball(CHARACTER.radius + 0.02);
/**
 * A controller contact whose normal points up more than this is a step onto a piece, not a shove
 * against its side (normal1.y: 0 a wall, 1 a floor; 0.7 is 45 degrees).
 */
const SHOVE_MAX_UP = 0.7;

/** The gap (m) the character controller keeps between the capsule and what it touches. */
const CHARACTER_SKIN = 0.02;
/** A step lower than this (m) is walked up by the controller itself, as a slope: no step-up. */
const STEP_MIN_RISE = 0.03;
/**
 * The slowest walk (m/s) that steps up: a quarter of CHARACTER.walk, under moveZ 0.3. A beaver
 * shuffling into place (lining up a nail, a few cm/s, back and forth) stays where it is: it had
 * popped up onto a loose plank's 3 cm edge and down again 220 times, rocking it.
 */
const STEP_MIN_WISH = 0.25 * CHARACTER.walk;
/** How far under its feet (m) a character stepping up looks for the ground it measures from. */
const STEP_GROUND_REACH = 0.1;
/**
 * Running with the bucket (faster than a walk), Rapier's autostep is set this far (m) under the
 * bucket's limit: at the limit, a sprint carried the bucket up 0.33 m; 0.07 under, 0.26 at most
 * (step-up.test.ts). At a walk it stays at the limit: under it, the yard's carry to the creek ended
 * 1 mm elsewhere and the bucket thrown from there fell short (timber-yard.test.ts), and the goose's
 * worst peck recorded a fall (goose.test.ts). Empty-handed it stays at the limit too (lower, the
 * forestry gate's and the solo stringer's runs changed).
 */
const AUTOSTEP_BUCKET_MARGIN = 0.07;
/** What a character is stepping onto, moved this far (m) since, is no longer its step. */
const STEP_ONTO_SHIFT = 0.05;
/** How far (m) the top under a stepping character's middle may lie from where its foot meets it. */
const STEP_TOP_MATCH = 0.03;
/** All of a character, a little wider: what it brushes against. */
const BODY = new RAPIER.Capsule(CHARACTER.half + 0.05, CHARACTER.radius + 0.05);
const _v = { x: 0, y: 0, z: 0 };
const _dir = { x: 0, y: 0, z: 0 };
const _target = { x: 0, y: 0, z: 0 };
const _tv = { x: 0, y: 0, z: 0 };
const _force: GrabForceResult = { fx: 0, fy: 0, fz: 0, requested: 0, error: 0, saturated: false };

const EMPTY_STATE: CharacterState = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: false };

/** What a player holds, for animation (see PhysicsWorld.heldInfo). */
export interface HeldInfo {
    x: number;
    y: number;
    z: number;
    mass: number;
    halfWidth: number;
    strain: number;
}

/** One player's physical presence: capsule, controller and what they hold. */
export class Rig {
    held: PhysBody | null = null;
    /** The dynamic body stood on last tick (-1: none). */
    standing = -1;
    heldLocal = { x: 0, y: 0, z: 0 };
    holdDist = 1.5;
    /** The hold distance was set with the wheel: it no longer eases in to the comfortable carry. */
    holdSet = false;
    /**
     * Wrist: the held body's orientation relative to the player's facing when the grip took hold;
     * the wrist turns it back towards that (see GRAB.maxTorque).
     */
    wristRel: Quat = { x: 0, y: 0, z: 0, w: 1 };
    wristValid = false;
    /** Twist the wrist wants over what it can give (1 or more: tipping), and the angle off (rad). */
    wristLoad = 0;
    wristAngle = 0;
    /** Tipping what hangs from its grab point forward (pouring the bucket, Epic 7). */
    pour = false;
    /** Setting down what hangs from the hand: how far the hand has lowered it (m), or -1. */
    lowering = -1;
    /** Setting down (SET_DOWN): how long the hand has steadied it before lowering (s), or -1 once lowering. */
    steadying = 0;
    /** How long what hangs from the hand has hung still (s; tracked while held, not only setting down). */
    calm = 0;
    /** Setting down: how long it has been lowered (s), rested in the hand, and rested swinging slowly. */
    lowerTime = 0;
    resting = 0;
    restCalm = 0;
    stretchTime = 0;
    prevTarget = { x: 0, y: 0, z: 0 };
    hasPrevTarget = false;
    /** The hold point relative to the eye last tick (a hanging bucket's hand eases, see GRAB.handSpeed). */
    prevOffset = { x: 0, y: 0, z: 0 };
    /**
     * How far a heavy prop's hand-speed cap (BodyOptions.handSpeed) is in, 0..1: off while it is
     * carried between two, easing back in over SWING_EASE_S once one of them lets go.
     */
    swingBlend = 1;
    grabError = 0;
    grabForce = 0;
    /**
     * Stepping up (see PhysicsWorld.moveCharacter): the height (m) its feet are held at while it
     * walks on over the step's edge, or NaN; the way it is stepping (unit, level); and how far it
     * has still to go before its middle is over the step's top; and what it is stepping onto (a
     * collider, and where it was): gone or moved, the step ends there.
     */
    stepY = NaN;
    stepDir = { x: 0, z: 0 };
    stepLeft = 0;
    stepOnto = { handle: -1, x: 0, y: 0, z: 0 };
    readonly body: RAPIER.RigidBody;
    readonly collider: RAPIER.Collider;
    readonly controller: RAPIER.KinematicCharacterController;
    readonly state: CharacterState;

    constructor(
        body: RAPIER.RigidBody,
        collider: RAPIER.Collider,
        controller: RAPIER.KinematicCharacterController,
        state: CharacterState
    ) {
        this.body = body;
        this.collider = collider;
        this.controller = controller;
        this.state = state;
    }
}

const _wristTarget: Quat = { x: 0, y: 0, z: 0, w: 1 };
const _up = { x: 0, y: 0, z: 0 };
const _wrist: WristResult = { tx: 0, ty: 0, tz: 0, angle: 0, load: 0 };
const AXIS_X = { x: 1, y: 0, z: 0 };
const AXIS_Y = { x: 0, y: 1, z: 0 };
const AXIS_Z = { x: 0, y: 0, z: 1 };

/**
 * The distance along the view (from the eye, at `pitch`) to a point `reach` from the shoulders,
 * which are `drop` below the eye: where the hands are with the arms out towards where you look.
 */
export function handsHold(reach: number, drop: number, pitch: number): number {
    const s = Math.sin(pitch);
    const c = Math.cos(pitch);
    return -drop * s + Math.sqrt(Math.max(0, reach * reach - drop * drop * c * c));
}

export class PhysicsWorld {
    /** Bodies outside this box (or below LIMITS.killY) go back to their spawn; levels may widen it. */
    killBox: { minX: number; maxX: number; minZ: number; maxZ: number } = {
        minX: LIMITS.minX,
        maxX: LIMITS.maxX,
        minZ: LIMITS.minZ,
        maxZ: LIMITS.maxZ
    };
    /**
     * How far from the shoulders held things are carried (m): in the player's hands. Things grabbed
     * from further away are drawn in to it. Infinity keeps the grab distance.
     */
    holdReach = Infinity;
    /** How far the shoulders are below the eye (m). */
    shoulderDrop = 0.2;
    /**
     * Called before a body is put somewhere by hand (place, respawn, recovery) or switched off: the
     * joint system unfastens it, so no joint yanks it back.
     */
    onRelocate: ((id: number) => void) | null = null;
    /** With a finite holdReach: the nearest the eye things in your hands come (m). */
    holdMin: number = GRAB.minHold;
    /**
     * The grab lets go when stretched beyond breakDistance (m) for breakTime (s; carried between two,
     * GRAB.breakTime), or at once beyond snapDistance (m).
     */
    breakDistance: number = GRAB.breakDistance;
    breakTime: number = GRAB.breakTime;
    /**
     * Per player: how much of GRAB.maxForce their grip gives now (1 normally; less with wet hands
     * in the rain, set by the hazard director each tick).
     */
    readonly gripScale: number[] = [];
    snapDistance: number = GRAB.snapDistance;
    /** Called just before and just after each Rapier step (the joint load meter). */
    readonly stepHooks: { before(): void; after(): void }[] = [];
    readonly world: RAPIER.World;
    readonly bodies = new Map<number, PhysBody>();
    private readonly byCollider = new Map<number, PhysBody>();
    private readonly notAnchors = new Set<number>();
    readonly stats: PhysicsStats = {
        stepMs: 0,
        tickMs: 0,
        activeBodies: 0,
        enabledBodies: 0,
        linClamps: 0,
        angClamps: 0,
        jointedClamps: 0,
        recovered: 0,
        releaseClamps: 0,
        holding: -1,
        grabError: 0,
        grabForce: 0,
        grabSaturated: false,
        maxHeldSpeed: 0,
        grabBreaks: 0
    };
    /** One rig per player: capsule, character controller, grab state. Player 0 is the default. */
    readonly rigs: Rig[] = [];
    /**
     * Bodies under characters' feet this tick: the controller's vertical push on them (N s), the
     * weight standing on them (kg) and where.
     */
    private readonly stoodOn = new Map<number, { m: number; x: number; z: number }>();
    private terrainHandle = -1;
    /** How many rigs hold each body (two beavers can carry one log; forces add, each bounded). */
    private readonly holdCount = new Map<number, number>();
    // a just-released body may be pressed into geometry (a snag); bound the energy it can pick up
    private readonly releasedGuards: { pb: PhysBody; ticks: number; cap: number; noPlayers?: boolean }[] = [];

    constructor() {
        this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
        this.world.integrationParameters.dt = SIM_DT;
    }

    free(): void {
        this.world.free();
        this.bodies.clear();
        this.byCollider.clear();
    }

    // ------------------------------------------------------------------------------- static

    /**
     * Static terrain from an analytic height function sampled on a regular grid (never from voxels).
     * Rapier heightfields take (rows + 1) x (cols + 1) heights in column-major order; rows run along
     * Z and columns along X, centred on the collider.
     */
    addTerrain(
        height: (x: number, z: number) => number,
        minX: number,
        maxX: number,
        minZ: number,
        maxZ: number,
        cells: number
    ): void {
        const cols = cells;
        const rows = cells;
        // sampled once per level and size (a big level's heightfield is a million samples; the sim
        // rebuilds its physics on every reset)
        const key = `${minX},${maxX},${minZ},${maxZ},${cells}`;
        let byKey = HEIGHT_CACHE.get(height);
        if (!byKey) HEIGHT_CACHE.set(height, (byKey = new Map()));
        let heights = byKey.get(key);
        if (!heights) {
            heights = new Float32Array((rows + 1) * (cols + 1));
            for (let c = 0; c <= cols; c++) {
                const x = minX + (c * (maxX - minX)) / cols;
                for (let r = 0; r <= rows; r++) {
                    const z = minZ + (r * (maxZ - minZ)) / rows;
                    heights[r + c * (rows + 1)] = height(x, z);
                }
            }
            byKey.set(key, heights);
        }
        const desc = RAPIER.ColliderDesc.heightfield(
            rows,
            cols,
            heights,
            { x: maxX - minX, y: 1, z: maxZ - minZ },
            RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES
        )
            .setTranslation((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
            .setFriction(0.9)
            .setCollisionGroups(groups(LAYER.static, ALL));
        this.terrainHandle = this.world.createCollider(desc).handle;
    }

    /**
     * Static geometry. `anchor` false: nothing can be nailed to it (trees, which can be felled; the
     * invisible walls). Terrain, rock and built pieces are anchors.
     */
    addStatic(desc: RAPIER.ColliderDesc, anchor = true): RAPIER.Collider {
        const c = this.world.createCollider(desc.setCollisionGroups(groups(LAYER.static, ALL)));
        if (!anchor) this.notAnchors.add(c.handle);
        return c;
    }

    /** Static colliders that are a foot detour's stepping pieces (#87), by handle: what players call them. */
    readonly detourColliders = new Map<number, string>();

    /**
     * The foot detour piece a character with its feet at (x, y, z) stands on, or null: the ball at
     * the bottom of its capsule (`radius`, the capsule's own), swept a few centimetres down against
     * detour pieces only, meets one with its contact facing up (from under the ball, not its side).
     * So a beaver perched at a piece's edge, its middle over the drop, held up by the corner under
     * its rim, is on it; one standing beside a piece, touching its side, is not; and one on a plank
     * laid over a stone is not either (the stone is the plank's thickness below).
     */
    detourUnderFoot(x: number, y: number, z: number, radius: number): string | null {
        if (this.detourColliders.size === 0) return null;
        const hit = this.world.castShape(
            { x, y: y + radius, z },
            { x: 0, y: 0, z: 0, w: 1 },
            { x: 0, y: -1, z: 0 },
            new RAPIER.Ball(radius),
            0,
            DETOUR_FOOT_REACH,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            groups(ALL, LAYER.static),
            undefined,
            undefined,
            (c) => this.detourColliders.has(c.handle)
        );
        if (!hit) return null;
        // (the contact under the ball, not at its side: its normal there is mostly vertical. Its sign
        // as Rapier gives it came out up, 1.00 on flat ground, 0.57 on the trunk's corner: so the
        // size of it is tested)
        return Math.abs(hit.normal1.y) > DETOUR_FOOT_UP
            ? (this.detourColliders.get(hit.collider.handle) ?? null)
            : null;
    }

    /**
     * Ice on the ground (#86), from the level: the ground's normal (unit, facing up) where (x, z) is
     * icy, or null. A beaver standing on the ground there slips; one on a plank laid over it does not.
     */
    iceAt: ((x: number, z: number) => Vec3Like | null) | null = null;

    /** Whether a static collider takes nails (see addStatic). */
    isAnchor(handle: number): boolean {
        return !this.notAnchors.has(handle);
    }

    // ------------------------------------------------------------------------------- bodies

    private colliderDesc(s: ShapeSpec): RAPIER.ColliderDesc {
        switch (s.type) {
            case 'box':
                return RAPIER.ColliderDesc.cuboid(s.hx, s.hy, s.hz);
            case 'ball':
                return RAPIER.ColliderDesc.ball(s.r);
            case 'capsule':
                return RAPIER.ColliderDesc.capsule(s.half, s.r).setTranslation(0, s.offsetY ?? 0, 0);
            case 'cylinder': {
                const d = RAPIER.ColliderDesc.cylinder(s.half, s.r).setTranslation(0, s.offsetY ?? 0, 0);
                const h = Math.SQRT1_2;
                // Rapier cylinders run along Y; rotate them onto X or Z
                if (s.axis === 'x') d.setRotation({ x: 0, y: 0, z: h, w: h });
                else if (s.axis === 'z') d.setRotation({ x: h, y: 0, z: 0, w: h });
                return d;
            }
        }
    }

    addDynamic(id: number, shape: ShapeSpec, spawn: Pose, o: BodyOptions): PhysBody {
        const bd = RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(spawn.p.x, spawn.p.y, spawn.p.z)
            .setRotation({ ...spawn.q })
            .setLinearDamping(o.linearDamping ?? 0.05)
            .setAngularDamping(o.angularDamping ?? 0.3)
            .setCcdEnabled(o.ccd ?? false);
        const body = this.world.createRigidBody(bd);
        const cd = this.colliderDesc(shape)
            .setDensity(o.density)
            .setFriction(o.friction ?? 0.7)
            .setRestitution(o.restitution ?? 0.15)
            .setCollisionGroups(groups(LAYER.prop, ALL));
        const col = this.world.createCollider(cd, body);
        const pb: PhysBody = {
            id,
            body,
            colliders: [col],
            kind: 'dynamic',
            grabbable: o.grabbable ?? true,
            grabPoint: o.grabPoint,
            wristTorque: o.wristTorque,
            nailable: o.nailable,
            throw: o.throw,
            carryAhead: o.carryAhead,
            handSpeed: o.handSpeed,
            spawn: { p: { ...spawn.p }, q: { ...spawn.q } },
            baseAngularDamping: o.angularDamping ?? 0.3,
            enabled: true,
            windArea: windArea(shape),
            shape
        };
        this.bodies.set(id, pb);
        this.byCollider.set(col.handle, pb);
        return pb;
    }

    /**
     * A dynamic body built from several shapes, each with its own density (a vehicle: a heavy
     * chassis, a light cab) and, if given, its own friction. A shape that slides on whatever it
     * touches (`slides`: the log dolly's casters) keeps its own low friction (Rapier's Min rule);
     * every other shape grips as before (the two frictions averaged). Not grabbable unless asked;
     * the wind leaves it alone.
     */
    addDynamicCompound(
        id: number,
        shapes: {
            shape: ShapeSpec;
            x: number;
            y: number;
            z: number;
            density: number;
            friction?: number;
            slides?: boolean;
        }[],
        spawn: Pose,
        o: {
            friction?: number;
            linearDamping?: number;
            angularDamping?: number;
            canSleep?: boolean;
            grabbable?: boolean;
            towed?: boolean;
        }
    ): PhysBody {
        const body = this.world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
                .setTranslation(spawn.p.x, spawn.p.y, spawn.p.z)
                .setRotation({ ...spawn.q })
                .setLinearDamping(o.linearDamping ?? 0.05)
                .setAngularDamping(o.angularDamping ?? 0.3)
                .setCcdEnabled(true)
                .setCanSleep(o.canSleep ?? true)
        );
        const colliders: RAPIER.Collider[] = [];
        for (const s of shapes) {
            const d = this.colliderDesc(s.shape);
            const t = d.translation;
            d.setTranslation(t.x + s.x, t.y + s.y, t.z + s.z)
                .setDensity(s.density)
                .setFriction(s.friction ?? o.friction ?? 0.6)
                // a sliding shape's friction is its own, whatever it touches (averaged, the dolly's
                // 0.03 casters on gravel came to 0.47, and it would not roll under 30 N)
                .setFrictionCombineRule(
                    s.slides ? RAPIER.CoefficientCombineRule.Min : RAPIER.CoefficientCombineRule.Average
                )
                .setRestitution(0.05)
                .setCollisionGroups(groups(LAYER.prop, ALL));
            colliders.push(this.world.createCollider(d, body));
        }
        const pb: PhysBody = {
            id,
            body,
            colliders,
            kind: 'dynamic',
            grabbable: o.grabbable ?? false,
            spawn: { p: { ...spawn.p }, q: { ...spawn.q } },
            baseAngularDamping: o.angularDamping ?? 0.3,
            enabled: true,
            windArea: 0,
            alwaysAwake: o.canSleep === false,
            ...(o.towed ? { towed: true } : {})
        };
        this.bodies.set(id, pb);
        for (const c of colliders) this.byCollider.set(c.handle, pb);
        return pb;
    }

    /** The body a collider belongs to, if it is one of ours. */
    bodyOfCollider(handle: number): PhysBody | undefined {
        return this.byCollider.get(handle);
    }

    /** A kinematic body that follows scripted poses (beaver, ute). Pushes props, is not pushed. */
    addKinematic(id: number, shapes: { shape: ShapeSpec; x: number; y: number; z: number }[], spawn: Pose): PhysBody {
        const body = this.world.createRigidBody(
            RAPIER.RigidBodyDesc.kinematicPositionBased()
                .setTranslation(spawn.p.x, spawn.p.y, spawn.p.z)
                .setRotation({ ...spawn.q })
        );
        const colliders: RAPIER.Collider[] = [];
        for (const s of shapes) {
            const d = this.colliderDesc(s.shape);
            const t = d.translation;
            d.setTranslation(t.x + s.x, t.y + s.y, t.z + s.z)
                .setFriction(0.8)
                .setCollisionGroups(groups(LAYER.kinematic, ALL));
            colliders.push(this.world.createCollider(d, body));
        }
        const pb: PhysBody = {
            id,
            body,
            colliders,
            kind: 'kinematic',
            grabbable: false,
            spawn: { p: { ...spawn.p }, q: { ...spawn.q } },
            baseAngularDamping: 0,
            enabled: true,
            windArea: 0
        };
        this.bodies.set(id, pb);
        for (const c of colliders) this.byCollider.set(c.handle, pb);
        return pb;
    }

    setKinematicTarget(id: number, p: Pose): void {
        const b = this.bodies.get(id);
        if (!b || b.kind !== 'kinematic') return;
        b.body.setNextKinematicTranslation(p.p);
        b.body.setNextKinematicRotation(p.q);
    }

    setEnabled(id: number, enabled: boolean): void {
        const b = this.bodies.get(id);
        if (!b || b.enabled === enabled) return;
        if (!enabled) {
            this.onRelocate?.(id);
            this.releaseBody(b);
        }
        b.enabled = enabled;
        b.body.setEnabled(enabled);
    }

    /** Puts a body at a pose with a velocity (spawning, scripted tests, recovery). */
    place(id: number, p: Pose, lin: Vec3Like = { x: 0, y: 0, z: 0 }, ang: Vec3Like = { x: 0, y: 0, z: 0 }): void {
        const b = this.bodies.get(id);
        if (!b) return;
        this.onRelocate?.(id);
        this.releaseBody(b);
        b.body.setTranslation(p.p, true);
        b.body.setRotation(p.q, true);
        b.body.setLinvel(lin, true);
        b.body.setAngvel(ang, true);
    }

    respawn(id: number): void {
        const b = this.bodies.get(id);
        if (b) this.place(id, b.spawn);
    }

    readPose(id: number, out: Pose): boolean {
        const b = this.bodies.get(id);
        if (!b) return false;
        const t = b.body.translation();
        const q = b.body.rotation();
        out.p.x = t.x;
        out.p.y = t.y;
        out.p.z = t.z;
        out.q.x = q.x;
        out.q.y = q.y;
        out.q.z = q.z;
        out.q.w = q.w;
        return true;
    }

    // ------------------------------------------------------------------------------- character

    /** Player 0's character state (back-compatible accessor). */
    get character(): CharacterState {
        return this.rigs[0]?.state ?? EMPTY_STATE;
    }

    /**
     * Kinematic capsule driven by Rapier's character controller (step-up, slopes, ground snap) for a
     * player index (0, 1, ...). Players bump into each other but never push each other's held props.
     */
    createCharacter(x: number, y: number, z: number, p = 0): void {
        const C = CHARACTER;
        const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
        const cd = RAPIER.ColliderDesc.capsule(C.half, C.radius)
            .setTranslation(0, C.half + C.radius, 0)
            .setCollisionGroups(groups(LAYER.player, LAYER.static | LAYER.prop | LAYER.kinematic | LAYER.player))
            // no contact forces with props: the controller pushes them with bounded impulses instead
            .setSolverGroups(groups(LAYER.player, 0));
        const collider = this.world.createCollider(cd, body);
        const k = this.world.createCharacterController(CHARACTER_SKIN);
        // (Rapier's autostep is set each tick in moveCharacter, to that tick's limit)
        k.enableSnapToGround(C.snap);
        k.setMaxSlopeClimbAngle(C.maxClimb);
        k.setMinSlopeSlideAngle(C.minSlide);
        k.setApplyImpulsesToDynamicBodies(true);
        k.setCharacterMass(C.pushMass);
        k.setSlideEnabled(true);
        this.rigs[p] = new Rig(body, collider, k, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: false });
    }

    rig(p = 0): Rig | undefined {
        return this.rigs[p];
    }

    setCharacterEnabled(enabled: boolean, p = 0): void {
        const r = this.rigs[p];
        if (!r) return;
        if (!enabled) this.release(p);
        r.body.setEnabled(enabled);
    }

    placeCharacter(x: number, y: number, z: number, p = 0): void {
        const r = this.rigs[p];
        if (!r) return;
        r.body.setTranslation({ x, y, z }, true);
        r.body.setNextKinematicTranslation({ x, y, z });
        Object.assign(r.state, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: false });
        r.stepY = NaN;
    }

    /**
     * Moves a character for one tick from a desired horizontal velocity (world space) and a jump
     * request. Gravity, step-up and sliding are handled here; the controller never enters statics.
     * `maxStep` is the highest step it walks up (CHARACTER.stepHeight; lower with the bucket).
     */
    moveCharacter(wishX: number, wishZ: number, jump: boolean, p = 0, maxStep: number = CHARACTER.stepHeight): void {
        const r = this.rigs[p];
        if (!r) return;
        const k = r.controller;
        const body = r.body;
        const C = CHARACTER;
        const s = r.state;
        const dt = SIM_DT;
        // on ice (#86): the move follows the wish slowly (starts, stops and turns slide), and the
        // slope pulls downhill
        // (on the ground itself: standing on a body, a plank laid over the ice, is ordinary footing)
        const ice = s.grounded && r.standing < 0 && this.iceAt ? this.iceAt(s.x, s.z) : null;
        s.onIce = ice !== null;
        const a = Math.min(1, dt * (ice ? C.accelIce : s.grounded ? C.accelGround : C.accelAir));
        s.vx += (wishX - s.vx) * a;
        s.vz += (wishZ - s.vz) * a;
        if (ice) {
            // (the normal leans downhill: its level part is g sin(slope) along the fall line)
            s.vx += C.iceSlide * GRAVITY * ice.x * dt;
            s.vz += C.iceSlide * GRAVITY * ice.z * dt;
        }
        if (s.grounded && jump) {
            s.vy = C.jump;
            s.grounded = false;
        }
        const t = body.translation();
        // stepping up (see stepUp): its feet held at the step's top while it walks on over the edge,
        // for as long as it keeps walking that way
        const wish = Math.hypot(wishX, wishZ);
        if (
            !Number.isNaN(r.stepY) &&
            (!s.grounded ||
                wish < 0.05 ||
                (wishX * r.stepDir.x + wishZ * r.stepDir.z) / wish < 0.5 ||
                !this.stepStillThere(r))
        )
            r.stepY = NaN;
        const stepping = !Number.isNaN(r.stepY);
        if (stepping) s.vy = 0;
        else s.vy -= GRAVITY * dt;
        if (s.grounded && s.vy < -1) s.vy = -1; // keep pressing into the ground, never accumulate
        // Rapier's autostep stays on, at the tick's limit (the bucket's too). It is not what makes
        // the step the same at every speed (stepUp is: alone, it lifted nothing at a stroll), but
        // without it the controller stops dead against a dynamic body met at a slant (the ute, a
        // staked log) instead of sliding along it. At a sprint, momentum takes it over the limit
        // (measured: empty-handed 0.39 m; step-up.test.ts)
        // (running with the bucket, AUTOSTEP_BUCKET_MARGIN under its limit: at the limit itself, a sprint took
        // it up 0.33 m, onto a beam's end over the ground at the gorge's cap, 0.27 m, a step the
        // level means it to be refused)
        k.enableAutostep(
            maxStep < C.stepHeight && wish > C.walk ? maxStep - AUTOSTEP_BUCKET_MARGIN : maxStep,
            C.stepMinWidth,
            true
        );
        // (and no snapping to the ground while its feet are held at a step's top: the snap pulled
        // them back down to the ground it stepped up from)
        if (stepping) k.disableSnapToGround();
        else k.enableSnapToGround(C.snap);
        const heldHandle = r.held ? r.held.body.handle : -1;
        const under = this.underFoot(r);
        const want = { x: s.vx * dt, y: stepping ? Math.max(0, r.stepY - t.y) : s.vy * dt, z: s.vz * dt };
        k.computeColliderMovement(
            r.collider,
            want,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            groups(LAYER.player, LAYER.static | LAYER.prop | LAYER.kinematic | LAYER.player),
            // never collide with (or climb onto) what you are holding: no grab/body feedback loop
            heldHandle < 0 ? undefined : (c: RAPIER.Collider) => c.parent()?.handle !== heldHandle
        );
        // The controller pushes every body under the feet as it moves. That push is taken back
        // here, down and turning (pushing at its own contact points, it rocked the deck and walked
        // a loose plank along it); the weight replaces it (weighStanding). Its push sideways stays
        // only for a loose piece the controller walked into from the side: a shove. Stepping onto
        // a loose beam's end (its contact facing up, n.y 0.83 to 0.92) had walked the 36 kg beam
        // 10 cm along at a stroll, and standing still, pressing down on a neighbour's edge, had
        // shoved it sideways.
        // The pieces walked into from the side (contact normal under SHOVE_MAX_UP), this move:
        const shoved = new Set<PhysBody>();
        if (Math.hypot(wishX, wishZ) > 0.05)
            for (let i = 0; i < k.numComputedCollisions(); i++) {
                const c = k.computedCollision(i);
                const pb = c?.collider ? this.byCollider.get(c.collider.handle) : undefined;
                if (pb && c && c.normal1.y <= SHOVE_MAX_UP) shoved.add(pb);
            }
        for (const u of under) {
            const v = u.pb.body.linvel();
            // (the controller's push just woke it: nothing to wake here)
            u.pb.body.setLinvel(shoved.has(u.pb) && !u.pb.nailed ? { x: v.x, y: u.v.y, z: v.z } : u.v, false);
            u.pb.body.setAngvel(u.w, false);
        }
        const m = k.computedMovement();
        let my = m.y;
        let grounded = k.computedGrounded();
        const wantH = Math.hypot(want.x, want.z);
        if (stepping) {
            // walked on along the step (or stopped by something: then it comes down where it is)
            const on = m.x * r.stepDir.x + m.z * r.stepDir.z;
            r.stepLeft -= on;
            if (on < 0.5 * wantH || r.stepLeft <= 0) r.stepY = NaN;
            grounded = true;
        } else if (s.grounded && s.vy <= 0 && wish >= STEP_MIN_WISH && Math.hypot(m.x, m.z) < 0.5 * wantH) {
            // walked into something: a step it can go up?
            const rise = this.stepUp(r, t, wishX / wish, wishZ / wish, maxStep, heldHandle);
            // (stepUp left in r.stepOnto what it stepped onto)
            if (rise > 0) {
                my = Math.max(my, rise);
                r.stepY = t.y + rise;
                r.stepDir = { x: wishX / wish, z: wishZ / wish };
                r.stepLeft = C.radius + C.stepMinWidth;
                s.vy = 0;
                grounded = true;
            }
        }
        const nx = t.x + m.x;
        const ny = t.y + my;
        const nz = t.z + m.z;
        body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
        if (grounded && s.vy < 0) s.vy = 0;
        if (!grounded && s.vy > 0 && m.y < s.vy * dt * 0.5) s.vy = 0; // bumped the head
        // horizontal velocity follows what actually happened (walls stop you, no stored push)
        if (Math.abs(m.x) < Math.abs(s.vx * dt) * 0.5) s.vx = m.x / dt;
        if (Math.abs(m.z) < Math.abs(s.vz * dt) * 0.5) s.vz = m.z / dt;
        s.grounded = grounded;
        r.standing = grounded ? this.standOn(r) : -1;
        s.x = nx;
        s.y = ny;
        s.z = nz;
    }

    /**
     * Our own step-up, the same at every speed. A grounded character at `t` (its feet), walking
     * along (dx, dz) (unit, level) and stopped by something: is that a step it can go up? The
     * capsule is swept up (as high as `maxStep` and the room overhead allow), then on, far enough to
     * bring its middle `stepMinWidth` past a step's edge, then down onto the step's top, which must
     * be ground it can stand on (no steeper than maxClimb), and not a loose piece. Returns the step's height over the
     * ground under it now (`maxStep` or less), which its feet go up by, or 0: no step.
     *
     * The rise is all done in one tick (the camera smooths it); its feet are then held at the step's
     * top while it walks on over the edge (Rig.stepY): the capsule's round foot would otherwise roll
     * back off the edge, which is why Rapier's autostep lifted nothing at a stroll.
     */
    private stepUp(r: Rig, t: Vec3Like, dx: number, dz: number, maxStep: number, heldHandle: number): number {
        const C = CHARACTER;
        const shape = r.collider.shape;
        const rot = { x: 0, y: 0, z: 0, w: 1 };
        const mid = C.half + C.radius;
        const cast = (from: Vec3Like, dir: Vec3Like, far: number) =>
            this.world.castShape(
                { x: from.x, y: from.y + mid, z: from.z },
                rot,
                dir,
                shape,
                0,
                far,
                true,
                RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
                groups(LAYER.player, LAYER.static | LAYER.prop | LAYER.kinematic | LAYER.player),
                r.collider,
                undefined,
                heldHandle < 0 ? undefined : (c: RAPIER.Collider) => c.parent()?.handle !== heldHandle
            );
        // the gap under its feet now (the controller keeps one): steps are measured from the ground
        // (none found close under it: it is not on the ground, and steps up nothing)
        const below = cast(t, { x: 0, y: -1, z: 0 }, STEP_GROUND_REACH);
        if (!below) return 0;
        const gap = below.time_of_impact;
        // up, as far as the step it may take (and the room overhead)
        const upHit = cast(t, { x: 0, y: 1, z: 0 }, maxStep - gap + CHARACTER_SKIN);
        const up = upHit ? upHit.time_of_impact : maxStep - gap + CHARACTER_SKIN;
        if (up < STEP_MIN_RISE) return 0;
        // on, at that height: nothing in the way (a step too high is a wall here too)
        const on = C.radius + C.stepMinWidth;
        const raised = { x: t.x, y: t.y + up, z: t.z };
        if (cast(raised, { x: dx, y: 0, z: dz }, on)) return 0;
        // down onto the top
        const over = { x: t.x + dx * on, y: raised.y, z: t.z + dz * on };
        const top = cast(over, { x: 0, y: -1, z: 0 }, up + gap);
        // (onto ground, stone and nailed timber only: a loose piece, a plank lying about, a loose
        // beam's end, the bucket, is left to the controller as before, to tip or be shoved. Stepped
        // onto cleanly, three loose beams laid across the gorge's pier carried the bucket over)
        // ("nailed": in at least one joint. Two beams nailed only to each other are footing too, as
        // a span nailed into a pier beam is)
        if (!top) return 0;
        const onto = this.byCollider.get(top.collider.handle);
        if (onto && onto.kind === 'dynamic' && !onto.nailed) return 0;
        // and the top is under its middle, a face it can stand on, not an edge its round foot
        // caught on from short of the step (a swept capsule's contact normal on an edge reads as
        // nearly level from there)
        const feet = raised.y - top.time_of_impact;
        const mid0 = this.world.castRayAndGetNormal(
            new RAPIER.Ray({ x: over.x, y: raised.y, z: over.z }, { x: 0, y: -1, z: 0 }),
            up + gap,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            groups(LAYER.player, LAYER.static | LAYER.prop | LAYER.kinematic | LAYER.player),
            r.collider,
            undefined,
            heldHandle < 0 ? undefined : (c: RAPIER.Collider) => c.parent()?.handle !== heldHandle
        );
        if (
            !mid0 ||
            mid0.normal.y < Math.cos(C.maxClimb) ||
            Math.abs(raised.y - mid0.timeOfImpact - feet) > STEP_TOP_MATCH
        )
            return 0;
        // the step's height over the ground; its feet go up by that, to the same gap above its top
        const h = up - top.time_of_impact + gap;
        if (h < STEP_MIN_RISE || h > maxStep) return 0;
        const ct = top.collider.translation();
        r.stepOnto = { handle: top.collider.handle, x: ct.x, y: ct.y, z: ct.z };
        // (its feet up by the step's height, but no higher than the sweep up cleared: under a low
        // roof, a step whose top lies within the gap would have put the capsule into the roof)
        return Math.min(h, up);
    }

    /** Whether what a stepping character stepped onto is still there, where it was (within 5 cm). */
    private stepStillThere(r: Rig): boolean {
        const c = this.world.getCollider(r.stepOnto.handle);
        if (!c || !c.isEnabled() || (c.parent() && !c.parent()!.isEnabled())) return false;
        const p = c.translation();
        return Math.hypot(p.x - r.stepOnto.x, p.y - r.stepOnto.y, p.z - r.stepOnto.z) < STEP_ONTO_SHIFT;
    }

    /**
     * Which dynamic body (a deck plank, a beam) a grounded character stands on, and its weight
     * there: its own and its share of what it holds (see weighStanding). Returns the body's id, or -1.
     */
    private standOn(r: Rig): number {
        // what is straight under its centre carries it (half off a plank onto stone, the stone does)
        const t = r.body.translation();
        const hit = this.world.castRay(
            new RAPIER.Ray({ x: t.x, y: t.y + 0.05, z: t.z }, { x: 0, y: -1, z: 0 }),
            0.3,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            groups(ALL, ALL & ~LAYER.player),
            r.collider
        );
        if (!hit) return -1;
        const pb = this.byCollider.get(hit.collider.handle);
        if (!pb || pb.kind !== 'dynamic' || !pb.enabled || this.holders(pb.id) > 0) return -1;
        let st = this.stoodOn.get(pb.id);
        if (!st) this.stoodOn.set(pb.id, (st = { m: 0, x: 0, z: 0 }));
        const m = CHARACTER.mass + (r.held ? r.held.body.mass() / Math.max(1, this.holders(r.held.id)) : 0);
        st.x = (st.x * st.m + t.x * m) / (st.m + m);
        st.z = (st.z * st.m + t.z * m) / (st.m + m);
        st.m += m;
        return pb.id;
    }

    /**
     * The dynamic bodies under a character's feet (not held by anyone), with their vertical
     * velocity, before it moves.
     */
    private underFoot(r: Rig): { pb: PhysBody; v: Vec3Like; w: Vec3Like }[] {
        const t = r.body.translation();
        const out: { pb: PhysBody; v: Vec3Like; w: Vec3Like }[] = [];
        // and anything nailed the capsule brushes: a nailed deck does not give to a shove, and the
        // controller's push on it (a capsule pressed against a nailed plank's edge read 1.5 kN on
        // its nails) is taken back whole
        for (const [shape, y, nailedOnly] of [
            [FOOT, t.y, false],
            [BODY, t.y + CHARACTER.half + CHARACTER.radius, true]
        ] as const)
            this.world.intersectionsWithShape(
                { x: t.x, y, z: t.z },
                { x: 0, y: 0, z: 0, w: 1 },
                shape,
                (col) => {
                    const pb = this.byCollider.get(col.handle);
                    if (
                        pb &&
                        pb.kind === 'dynamic' &&
                        pb.enabled &&
                        (!nailedOnly || pb.nailed) &&
                        this.holders(pb.id) === 0 &&
                        !out.some((u) => u.pb === pb)
                    )
                        out.push({ pb, v: { ...pb.body.linvel() }, w: { ...pb.body.angvel() } });
                    return true;
                },
                RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
                groups(ALL, LAYER.prop),
                r.collider
            );
        return out;
    }

    /**
     * Puts the weight of the beavers standing on dynamic bodies on them, before the step. A
     * kinematic character presses on what is under it only by the controller's push as it moves
     * into it: in fits, on every plank under its 0.6 m wide feet (three on the yard deck), adding up
     * to about 0.8 of its weight there; and what it carries weighs nothing at all. So the moves'
     * push on each body under the feet this tick is replaced by exactly the weight standing on it
     * (none on a neighbour it only brushed), at where they stand.
     */
    private weighStanding(): void {
        for (const [id, st] of this.stoodOn) {
            const pb = this.bodies.get(id);
            if (!pb) continue;
            const b = pb.body;
            const t = b.worldCom();
            const at = st.m > 0 ? { x: st.x, y: t.y, z: st.z } : t;
            const j = -st.m * GRAVITY * SIM_DT;
            // (no need to wake it: Rapier keeps a body a character stands on awake, so this never
            // lands on a sleeping one, where it would wait in its velocity and drop all at once
            // when it woke; joints-sleep.test.ts stands a beaver still on a beam for 8 s)
            if (j !== 0) b.applyImpulseAtPoint({ x: 0, y: j, z: 0 }, at, false);
        }
        this.stoodOn.clear();
    }

    // ------------------------------------------------------------------------------- grab

    /** Id of the body player 0 holds, or -1. */
    get heldId(): number {
        return this.heldIdOf(0);
    }

    heldIdOf(p: number): number {
        const r = this.rigs[p];
        return r?.held ? r.held.id : -1;
    }

    /** Every player holding this body lets go. */
    releaseAll(id: number): void {
        this.rigs.forEach((r, p) => {
            if (r.held?.id === id) this.release(p);
        });
    }

    /** Number of players holding a body. */
    holders(id: number): number {
        return this.holdCount.get(id) ?? 0;
    }

    private castView(eye: Vec3Like, yaw: number, pitch: number, p: number): { pb: PhysBody; toi: number } | null {
        const d = viewDir(yaw, pitch, _dir);
        const ray = new RAPIER.Ray({ x: eye.x, y: eye.y, z: eye.z }, { x: d.x, y: d.y, z: d.z });
        // ignore every player capsule (yours and the other beaver's) and what any player holds is
        // still grabbable: two beavers can hold the same log
        const hit = this.world.castRay(
            ray,
            GRAB.reach,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            groups(ALL, ALL & ~LAYER.player),
            this.rigs[p]?.collider
        );
        if (!hit) return null;
        const pb = this.byCollider.get(hit.collider.handle);
        if (!pb || pb.kind !== 'dynamic' || !pb.grabbable || !pb.enabled) return null;
        return { pb, toi: hit.timeOfImpact };
    }

    /** Read-only: id of any body (grabbable or not: the ute) the view ray hits within reach, or -1. */
    probeAny(eye: Vec3Like, yaw: number, pitch: number, p = 0): number {
        const d = viewDir(yaw, pitch, _dir);
        const ray = new RAPIER.Ray({ x: eye.x, y: eye.y, z: eye.z }, { x: d.x, y: d.y, z: d.z });
        const hit = this.world.castRay(
            ray,
            GRAB.reach,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            groups(ALL, ALL & ~LAYER.player),
            this.rigs[p]?.collider
        );
        return hit ? (this.byCollider.get(hit.collider.handle)?.id ?? -1) : -1;
    }

    /** Raycasts from the eye along the view; grabs the first grabbable dynamic body within reach. */
    tryGrab(eye: Vec3Like, yaw: number, pitch: number, p = 0): boolean {
        const r = this.rigs[p];
        if (!r || r.held) return false;
        const hit = this.castView(eye, yaw, pitch, p);
        if (!hit) return false;
        const d = viewDir(yaw, pitch, _dir);
        this.grabAt(
            hit.pb,
            { x: eye.x + d.x * hit.toi, y: eye.y + d.y * hit.toi, z: eye.z + d.z * hit.toi },
            hit.toi,
            p
        );
        return true;
    }

    /**
     * Read-only: the grabbable body the view ray hits within reach and where (world), or null
     * (the winch's hook goes in there).
     */
    viewHit(eye: Vec3Like, yaw: number, pitch: number, p = 0): { pb: PhysBody; point: Vec3Like } | null {
        const hit = this.castView(eye, yaw, pitch, p);
        if (!hit) return null;
        const d = viewDir(yaw, pitch, _dir);
        return { pb: hit.pb, point: { x: eye.x + d.x * hit.toi, y: eye.y + d.y * hit.toi, z: eye.z + d.z * hit.toi } };
    }

    /** Read-only: id of the grabbable body the view ray hits within reach, or -1 (for UI prompts). */
    probe(eye: Vec3Like, yaw: number, pitch: number, p = 0): number {
        const hit = this.castView(eye, yaw, pitch, p);
        return hit && hit.pb !== this.rigs[p]?.held ? hit.pb.id : -1;
    }

    /** Grabs a body at a world point (used by tryGrab and by "put the plank in my hands"). */
    grabAt(pb: PhysBody, point: Vec3Like, holdDistance: number, p = 0): void {
        const r = this.rigs[p];
        if (!r) return;
        if (r.held) this.release(p);
        // anchor in body-local coordinates
        const t = pb.body.translation();
        const q = pb.body.rotation();
        if (pb.grabPoint) {
            r.heldLocal.x = pb.grabPoint.x;
            r.heldLocal.y = pb.grabPoint.y;
            r.heldLocal.z = pb.grabPoint.z;
        } else inverseRotate(q, point.x - t.x, point.y - t.y, point.z - t.z, r.heldLocal);
        if (pb.carryAhead !== undefined) {
            // balanced: the grip on its long axis, behind its middle by how much it points away from you
            rotate(q, 1, 0, 0, _v);
            const dx = t.x - r.state.x;
            const dz = t.z - r.state.z;
            const d = Math.hypot(dx, dz);
            const h = Math.hypot(_v.x, _v.z);
            const along = d > 1e-6 && h > 1e-6 ? (_v.x * dx + _v.z * dz) / (d * h) : 0;
            r.heldLocal.x = -pb.carryAhead * along;
        }
        r.held = pb;
        r.holdDist = clampHold(holdDistance);
        r.holdSet = false;
        r.wristValid = false;
        r.wristLoad = 0;
        r.wristAngle = 0;
        r.pour = false;
        r.lowering = -1;
        r.stretchTime = 0;
        r.hasPrevTarget = false;
        r.calm = 0;
        r.swingBlend = 1;
        const n = (this.holdCount.get(pb.id) ?? 0) + 1;
        this.holdCount.set(pb.id, n);
        if (n === 1) {
            pb.body.setAngularDamping(pb.grabPoint ? GRAB.hangingAngularDamping : GRAB.heldAngularDamping);
            for (const c of pb.colliders) c.setCollisionGroups(groups(LAYER.held, ALL & ~LAYER.player));
        }
        pb.body.wakeUp();
        if (p === 0) this.stats.holding = pb.id;
    }

    grabById(id: number, point: Vec3Like, holdDistance: number, p = 0): void {
        const pb = this.bodies.get(id);
        if (pb && pb.kind === 'dynamic' && pb.enabled) this.grabAt(pb, point, holdDistance, p);
    }

    /**
     * Read-only, for animation: where a player's grip is on what they hold (world), the body's mass,
     * a rough half width (from its wind area) and how hard the grab is pulling (0-1 of the cap).
     * Returns false when the player holds nothing.
     */
    heldInfo(p: number, out: HeldInfo): boolean {
        const r = this.rigs[p];
        const pb = r?.held;
        if (!r || !pb) return false;
        const t = pb.body.translation();
        rotate(pb.body.rotation(), r.heldLocal.x, r.heldLocal.y, r.heldLocal.z, _v);
        out.x = t.x + _v.x;
        out.y = t.y + _v.y;
        out.z = t.z + _v.z;
        out.mass = pb.body.mass();
        out.halfWidth = Math.min(0.6, Math.sqrt(Math.max(0, pb.windArea)) * 0.5);
        out.strain = Math.min(1, Math.max(r.grabForce / GRAB.maxForce, r.wristLoad));
        return true;
    }

    /** Releases whatever a player holds. */
    release(p = 0): void {
        const r = this.rigs[p];
        const pb = r?.held;
        if (!r || !pb) return;
        r.held = null;
        r.pour = false;
        r.lowering = -1;
        const n = (this.holdCount.get(pb.id) ?? 1) - 1;
        if (n <= 0) {
            this.holdCount.delete(pb.id);
            pb.body.setAngularDamping(pb.baseAngularDamping);
            // long timber carried balanced comes down clear of whoever let it go: it passes through
            // players until its release guard ends
            const noPlayers = pb.carryAhead !== undefined;
            for (const c of pb.colliders)
                c.setCollisionGroups(groups(LAYER.prop, noPlayers ? ALL & ~LAYER.player : ALL));
            const v = pb.body.linvel();
            this.releasedGuards.push({
                pb,
                ticks: RELEASE_GUARD_TICKS,
                cap: Math.max(RELEASE_MIN_CAP, 1.2 * Math.hypot(v.x, v.y, v.z)),
                noPlayers
            });
        } else {
            this.holdCount.set(pb.id, n);
        }
        if (p === 0) {
            this.stats.holding = -1;
            this.stats.grabError = 0;
            this.stats.grabForce = 0;
            this.stats.grabSaturated = false;
        }
    }

    /** Every player lets go of a body (it is being moved, disabled or respawned). */
    private releaseBody(pb: PhysBody): void {
        for (let p = 0; p < this.rigs.length; p++) if (this.rigs[p]?.held === pb) this.release(p);
    }

    /** Releases with a bounded impulse along the view. */
    throwHeld(yaw: number, pitch: number, p = 0): void {
        const pb = this.rigs[p]?.held;
        if (!pb) return;
        this.release(p);
        const d = viewDir(yaw, pitch, _dir);
        const j = throwImpulse(pb.body.mass(), pb.throw?.maxImpulse);
        if (pb.throw?.steady) {
            // let go clean: no spin from the grip, and no sideways swing from turning as you throw
            // (only its swing in your hands: it keeps the way you were moving, like anything else)
            pb.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            const v = pb.body.linvel();
            const st = this.rigs[p]!.state;
            const sx = Math.cos(yaw);
            const sz = -Math.sin(yaw);
            const side = (v.x - st.vx) * sx + (v.z - st.vz) * sz;
            pb.body.setLinvel({ x: v.x - side * sx, y: v.y, z: v.z - side * sz }, true);
        }
        pb.body.applyImpulse({ x: d.x * j, y: d.y * j + j * 0.15, z: d.z * j }, true);
        // the throw itself is allowed: raise the post-release bound by the throw speed
        const g = this.releasedGuards.find((x) => x.pb === pb);
        if (g) g.cap += j / Math.max(pb.body.mass(), 1e-3);
    }

    /**
     * Lets go the way a hand would: something hanging from its grab point (the bucket) is lowered
     * until it rests on what is below (or the hand has gone SET_DOWN.reach down), then released, so
     * setting it down does not drop it (see SET_DOWN); anything else, or anything another player
     * holds too (a hand-over), is released at once. Letting go again while it is being lowered drops it.
     */
    letGo(p = 0): void {
        const r = this.rigs[p];
        if (!r?.held) return;
        // (held by another too, it is theirs: let go at once, a hand-over)
        if (r.held.grabPoint && r.lowering < 0 && (this.holdCount.get(r.held.id) ?? 1) === 1) {
            r.lowering = 0;
            r.resting = 0;
            r.restCalm = 0;
            r.steadying = 0;
            r.lowerTime = 0;
            r.pour = false;
        } else this.release(p);
    }

    /** True while a player is setting down what they hold. */
    settingDown(p = 0): boolean {
        return (this.rigs[p]?.lowering ?? -1) >= 0;
    }

    /**
     * Pouring (Epic 7): a player holding something by its fixed grab point (the bucket by its
     * handle) tips it forward, mouth towards where they look, or lets it hang again. Returns whether
     * they are now pouring.
     */
    setPour(on: boolean, p = 0): boolean {
        const r = this.rigs[p];
        if (!r) return false;
        r.pour = on && !!r.held?.grabPoint;
        return r.pour;
    }

    adjustHold(delta: number, p = 0): void {
        const r = this.rigs[p];
        if (!r) return;
        r.holdDist = clampHold(r.holdDist + delta);
        r.holdSet = true;
    }

    /** Applies this tick's bounded grab force for a player. Call once per tick before step(). */
    applyGrab(eye: Vec3Like, yaw: number, pitch: number, p = 0): void {
        const r = this.rigs[p];
        const pb = r?.held;
        if (!r || !pb) return;
        // long timber carried balanced (carryAhead) is held the same way whatever you look at: low
        // in front of you, at arm's length, so laying it is the same wherever you look
        if (pb.carryAhead !== undefined) pitch = CARRY_PITCH;
        const d = viewDir(yaw, pitch, _dir);
        // carried in your hands: the hold distance follows arm's length from the shoulders for where
        // you look (things grabbed from further away are drawn in at 3 m/s; the mouse wheel can only
        // bring them nearer). Not while shared: two carriers at either end of a log would pull it
        // apart
        if (Number.isFinite(this.holdReach) && (this.holdCount.get(pb.id) ?? 1) === 1) {
            const want = Math.max(
                this.holdMin,
                Math.min(GRAB.maxHold, handsHold(this.holdReach, this.shoulderDrop, pitch))
            );
            if (r.holdSet) r.holdDist = Math.min(r.holdDist, want);
            else if (r.holdDist > want) r.holdDist = Math.max(want, r.holdDist - 3 * SIM_DT);
            else r.holdDist = Math.min(want, r.holdDist + 1 * SIM_DT);
        }
        let ox = d.x * r.holdDist;
        let oy = d.y * r.holdDist;
        let oz = d.z * r.holdDist;
        // (heavy to swing round, carried alone: BodyOptions.handSpeed; carried between two, the cap is
        // off, and when one lets go it eases back in over SWING_EASE_S rather than all at once)
        const lone = (this.holdCount.get(pb.id) ?? 1) === 1;
        if (pb.handSpeed !== undefined) r.swingBlend = lone ? Math.min(1, r.swingBlend + SIM_DT / SWING_EASE_S) : 0;
        const swing = pb.handSpeed !== undefined && lone ? pb.handSpeed : undefined;
        const free = { x: ox, y: oy, z: oz };
        if ((pb.grabPoint || swing !== undefined) && r.hasPrevTarget) {
            // something hanging from your hand (the bucket) follows a flick of the view at the
            // speed a hand moves, not at once: snapping the view up from the ground would otherwise
            // yank it a metre in a tick and fling its water out (Epic 7)
            const ex = ox - r.prevOffset.x;
            const ey = oy - r.prevOffset.y;
            const ez = oz - r.prevOffset.z;
            const e = Math.hypot(ex, ey, ez);
            const max = (swing ?? GRAB.handSpeed) * SIM_DT;
            if (e > max) {
                const k = max / e;
                ox = r.prevOffset.x + ex * k;
                oy = r.prevOffset.y + ey * k;
                oz = r.prevOffset.z + ez * k;
            }
            if (swing !== undefined && r.swingBlend < 1) {
                ox = free.x + (ox - free.x) * r.swingBlend;
                oy = free.y + (oy - free.y) * r.swingBlend;
                oz = free.z + (oz - free.z) * r.swingBlend;
            }
        }
        if (pb.towed) {
            // towed: the hand is out in front at a towing reach, level, wherever you look (looking
            // up or down neither lifts it nor draws it in under your feet)
            const f = viewDir(yaw, 0, _v);
            ox = f.x * TOW_REACH;
            oy = 0;
            oz = f.z * TOW_REACH;
        }
        r.prevOffset.x = ox;
        r.prevOffset.y = oy;
        r.prevOffset.z = oz;
        _target.x = eye.x + ox;
        _target.y = eye.y + oy;
        _target.z = eye.z + oz;
        const b = pb.body;
        const t = b.translation();
        const q = b.rotation();
        rotate(q, r.heldLocal.x, r.heldLocal.y, r.heldLocal.z, _v);
        const anchor = { x: t.x + _v.x, y: t.y + _v.y, z: t.z + _v.z };
        // (how long it has hung still: set down after hanging still a while, it is lowered at once)
        if (pb.grabPoint) r.calm = this.standsStill(pb) ? r.calm + SIM_DT : 0;
        if (r.lowering >= 0) {
            // setting it down (SET_DOWN): steadied first, then the hand goes down; once the grip is
            // well below the handle (what is underneath holds it up) the hand stays put and lets go
            // when it has stopped swinging; at full stretch, at once
            if (r.steadying >= 0) {
                r.steadying += SIM_DT;
                if (r.steadying > SET_DOWN.steady || r.calm >= SET_DOWN.calm) r.steadying = -1;
            } else if (r.resting === 0) {
                r.lowerTime += SIM_DT;
                r.lowering += SET_DOWN.speed * Math.min(1, r.lowerTime / SET_DOWN.ease) * SIM_DT;
            }
            _target.y -= r.lowering;
            if (r.lowering > SET_DOWN.reach) {
                this.release(p);
                return;
            }
            if (r.resting > 0 || anchor.y - _target.y > SET_DOWN.slack) {
                r.resting += SIM_DT;
                r.restCalm = this.swingRate(pb) < SET_DOWN.still ? r.restCalm + SIM_DT : 0;
                if (r.resting > SET_DOWN.wait || r.restCalm >= SET_DOWN.restCalm) {
                    this.release(p);
                    return;
                }
            }
        }
        const av = b.velocityAtPoint(anchor);
        if (pb.towed) {
            // towed: the hold point at the grip's own height, so the pull is all along the ground
            _target.y = anchor.y;
        }
        // the hold point's own velocity: walking plus swinging round with the view
        if (r.hasPrevTarget) {
            _tv.x = (_target.x - r.prevTarget.x) / SIM_DT;
            _tv.y = (_target.y - r.prevTarget.y) / SIM_DT;
            _tv.z = (_target.z - r.prevTarget.z) / SIM_DT;
        } else {
            _tv.x = _tv.y = _tv.z = 0;
        }
        r.prevTarget.x = _target.x;
        r.prevTarget.y = _target.y;
        r.prevTarget.z = _target.z;
        r.hasPrevTarget = true;
        // with two holders, each supports half the weight (each force stays under its own cap)
        const share = 1 / Math.max(1, this.holdCount.get(pb.id) ?? 1);
        // the spring acts on the effective mass at the anchor (held by the rim, a light bucket
        // mostly spins), which keeps the explicit spring stable for small props
        const com = b.worldCom();
        const lever = { x: anchor.x - com.x, y: anchor.y - com.y, z: anchor.z - com.z };
        const invI = b.effectiveWorldInvInertia();
        const m = b.mass();
        const springMass = {
            x: effectiveMassAlong(m, lever, invI, AXIS_X) * share,
            y: effectiveMassAlong(m, lever, invI, AXIS_Y) * share,
            z: effectiveMassAlong(m, lever, invI, AXIS_Z) * share
        };
        // towed: no lift (no weight support), and no vertical spring or damping either
        if (pb.towed) _tv.y = av.y;
        const f = grabForce(
            {
                mass: b.mass() * share,
                springMass,
                gravity: pb.towed ? 0 : GRAVITY,
                anchor,
                anchorVelocity: av,
                target: _target,
                targetVelocity: _tv
            },
            _force,
            GRAB.maxForce * (this.gripScale[p] ?? 1)
        );
        b.applyImpulseAtPoint({ x: f.fx * SIM_DT, y: f.fy * SIM_DT, z: f.fz * SIM_DT }, anchor, true);
        if (r.lowering >= 0) this.steadySwing(pb, anchor);
        r.grabError = f.error;
        r.grabForce = Math.hypot(f.fx, f.fy, f.fz);
        if (!pb.towed) this.applyWrist(r, pb, yaw);
        const s = this.stats;
        if (p === 0) {
            s.grabError = f.error;
            s.grabForce = r.grabForce;
            s.grabSaturated = f.saturated;
        }
        const lv = b.linvel();
        s.maxHeldSpeed = Math.max(s.maxHeldSpeed, Math.hypot(lv.x, lv.y, lv.z));
        // snagged or too heavy to follow: let go rather than build up energy
        r.stretchTime = f.error > this.breakDistance ? r.stretchTime + SIM_DT : 0;
        // alone, the body's own time (a beaver's paws give out sooner); carried between two, the
        // other carrier steadies it
        const breakTime = (this.holdCount.get(pb.id) ?? 1) > 1 ? GRAB.breakTime : this.breakTime;
        if (r.stretchTime > breakTime || f.error > this.snapDistance) {
            s.grabBreaks++;
            this.release(p);
        }
    }

    /**
     * The wrist: a capped torque holding the body at the angle it was picked up at, relative to the
     * player's facing. Where you grip it decides how much twist its weight puts on the wrist, so
     * held near its balance point it stays level, and held far off it, it tips about your hand.
     * Not for bodies with a fixed grab point (the bucket hangs from its handle). Shared, each grip
     * gives its share of one wrist's strength: two grips balance it between them and stop it
     * rolling in their hands.
     */
    private applyWrist(r: Rig, pb: PhysBody, yaw: number): void {
        r.wristLoad = 0;
        r.wristAngle = 0;
        if (pb.grabPoint) {
            r.wristValid = false;
            if (r.pour) this.applyPour(r, pb, yaw);
            return;
        }
        // shared: each grip gives its share, so two wrists that disagree (the carriers turn
        // differently) only ever fight within one wrist's strength
        const share = 1 / Math.max(1, this.holdCount.get(pb.id) ?? 1);
        const b = pb.body;
        const q = b.rotation();
        const sy = Math.sin(yaw / 2);
        const cy = Math.cos(yaw / 2);
        if (!r.wristValid) {
            // rel = conj(yawQ) * q
            r.wristRel.x = cy * q.x - sy * q.z;
            r.wristRel.y = cy * q.y - sy * q.w;
            r.wristRel.z = cy * q.z + sy * q.x;
            r.wristRel.w = cy * q.w + sy * q.y;
            r.wristValid = true;
        }
        // target = yawQ * rel
        const rel = r.wristRel;
        _wristTarget.x = cy * rel.x + sy * rel.z;
        _wristTarget.y = cy * rel.y + sy * rel.w;
        _wristTarget.z = cy * rel.z - sy * rel.x;
        _wristTarget.w = cy * rel.w - sy * rel.y;
        const t = wristTorque(
            q,
            _wristTarget,
            b.angvel(),
            b.effectiveWorldInvInertia(),
            _wrist,
            (pb.wristTorque ?? GRAB.maxTorque) * share
        );
        b.applyTorqueImpulse({ x: t.tx * SIM_DT, y: t.ty * SIM_DT, z: t.tz * SIM_DT }, true);
        r.wristLoad = t.load;
        r.wristAngle = t.angle;
    }

    /**
     * Setting down: the hand steadies what hangs from it, slowing its swing about the grip (angular
     * damping alone barely slows a pendulum: its centre keeps going) while the grip itself moves
     * as it did. A damper, no spring, so it cannot rock the water.
     */
    private steadySwing(pb: PhysBody, anchor: Vec3Like): void {
        const b = pb.body;
        const com = b.worldCom();
        const va = b.velocityAtPoint(anchor);
        const w = b.angvel();
        rotate(b.rotation(), 0, 1, 0, _up);
        const along = w.x * _up.x + w.y * _up.y + w.z * _up.z;
        // the swing slowed (its spin about its own axis kept), as it turns about the grip
        const k = Math.exp(-SET_DOWN.damping * SIM_DT);
        const wx = along * _up.x + (w.x - along * _up.x) * k;
        const wy = along * _up.y + (w.y - along * _up.y) * k;
        const wz = along * _up.z + (w.z - along * _up.z) * k;
        const rx = com.x - anchor.x;
        const ry = com.y - anchor.y;
        const rz = com.z - anchor.z;
        const vx = va.x + wy * rz - wz * ry;
        const vy = va.y + wz * rx - wx * rz;
        const vz = va.z + wx * ry - wy * rx;
        if (!Number.isFinite(wx + wy + wz + vx + vy + vz)) return;
        b.setAngvel({ x: wx, y: wy, z: wz }, true);
        b.setLinvel({ x: vx, y: vy, z: vz }, true);
    }

    /** How fast a body swings (rad/s): its spin, less the part about its own up axis. */
    private swingRate(pb: PhysBody): number {
        rotate(pb.body.rotation(), 0, 1, 0, _up);
        const w = pb.body.angvel();
        const along = w.x * _up.x + w.y * _up.y + w.z * _up.z;
        return Math.hypot(w.x - along * _up.x, w.y - along * _up.y, w.z - along * _up.z);
    }

    /**
     * Setting down: does it hang within SET_DOWN.level of upright, swinging slower than
     * SET_DOWN.still, and moving over the ground slower than SET_DOWN.drift (carried at a walk it
     * hangs steady, but stopping will swing it)?
     */
    private standsStill(pb: PhysBody): boolean {
        rotate(pb.body.rotation(), 0, 1, 0, _up);
        const v = pb.body.linvel();
        return (
            _up.y > Math.cos(SET_DOWN.level) &&
            this.swingRate(pb) < SET_DOWN.still &&
            Math.hypot(v.x, v.z) < SET_DOWN.drift
        );
    }

    /**
     * Tips a hanging body forward about the player's right (yaw 0 looks along -z: the body's +y
     * turns towards -z and down by POUR_ANGLE), with one wrist's strength.
     */
    private applyPour(r: Rig, pb: PhysBody, yaw: number): void {
        const b = pb.body;
        // swing only: turn the body's up axis towards "forward and down by POUR_ANGLE from up",
        // whichever way the bucket happens to face about its own axis
        const sa = Math.sin(POUR_ANGLE);
        const ca = Math.cos(POUR_ANGLE);
        const wx = -Math.sin(yaw) * sa;
        const wy = ca;
        const wz = -Math.cos(yaw) * sa;
        rotate(b.rotation(), 0, 1, 0, _up);
        let ax = _up.y * wz - _up.z * wy;
        let ay = _up.z * wx - _up.x * wz;
        let az = _up.x * wy - _up.y * wx;
        const sn = Math.hypot(ax, ay, az);
        const angle = Math.atan2(sn, _up.x * wx + _up.y * wy + _up.z * wz);
        if (sn > 1e-9) {
            ax /= sn;
            ay /= sn;
            az /= sn;
        } else ax = ay = az = 0;
        // the swinging part of the spin (not about its own axis)
        const w = b.angvel();
        const along = w.x * _up.x + w.y * _up.y + w.z * _up.z;
        const sx = w.x - along * _up.x;
        const sy = w.y - along * _up.y;
        const sz = w.z - along * _up.z;
        // it turns about the hand, not its own centre: size the spring for that (parallel axis),
        // or gravity about the handle holds it short of the pour
        const invI = b.effectiveWorldInvInertia();
        const com = b.worldCom();
        const t0 = b.translation();
        rotate(b.rotation(), r.heldLocal.x, r.heldLocal.y, r.heldLocal.z, _v);
        const lever = Math.hypot(t0.x + _v.x - com.x, t0.y + _v.y - com.y, t0.z + _v.z - com.z);
        const inertia = 3 / Math.max(1e-9, invI.m11 + invI.m22 + invI.m33) + b.mass() * lever * lever;
        const w0 = 2 * Math.PI * GRAB.wristFrequency;
        const c = 2 * GRAB.wristDamping * w0;
        let tx = inertia * (w0 * w0 * angle * ax - c * sx);
        let ty = inertia * (w0 * w0 * angle * ay - c * sy);
        let tz = inertia * (w0 * w0 * angle * az - c * sz);
        const mag = Math.hypot(tx, ty, tz);
        if (mag > GRAB.maxTorque) {
            const k = GRAB.maxTorque / mag;
            tx *= k;
            ty *= k;
            tz *= k;
        }
        if (!Number.isFinite(tx + ty + tz)) tx = ty = tz = 0;
        b.applyTorqueImpulse({ x: tx * SIM_DT, y: ty * SIM_DT, z: tz * SIM_DT }, true);
        r.wristLoad = GRAB.maxTorque > 0 ? mag / GRAB.maxTorque : 0;
        r.wristAngle = angle;
    }

    /**
     * Wind drag on every awake dynamic body for one tick: F = 1/2 rho Cd A |dv| dv (horizontal, with
     * rho Cd / 2 ~ 0.6), capped at 0.6 g per body so gusts push things around but never launch them.
     * Sleeping and resting bodies (slower than 0.25 m/s, not held) are left alone, so props settle
     * and sleep. Returns the largest force applied (N).
     */
    applyWind(wx: number, wz: number, dt: number): number {
        let maxF = 0;
        for (const pb of this.bodies.values()) {
            if (pb.kind !== 'dynamic' || !pb.enabled || pb.windArea <= 0) continue;
            const b = pb.body;
            if (b.isSleeping()) continue;
            const v = b.linvel();
            // resting props are left alone, so they settle and sleep; wind acts on what moves, falls
            // or is carried
            if (Math.hypot(v.x, v.y, v.z) < 0.25 && this.holders(pb.id) === 0) continue;
            const rx = wx - v.x;
            const rz = wz - v.z;
            const rel = Math.hypot(rx, rz);
            if (rel < 1e-3) continue;
            let f = 0.6 * pb.windArea * rel * rel;
            const cap = 0.6 * b.mass() * GRAVITY;
            if (f > cap) f = cap;
            maxF = Math.max(maxF, f);
            b.applyImpulse({ x: (rx / rel) * f * dt, y: 0, z: (rz / rel) * f * dt }, false);
        }
        return maxF;
    }

    // ------------------------------------------------------------------------------- step

    /** Bodies the last step put back at their spawn (lost below LIMITS.killY or out of the box). */
    readonly lostLastStep: number[] = [];

    step(): void {
        const t0 = now();
        this.lostLastStep.length = 0;
        this.weighStanding();
        for (const h of this.stepHooks) h.before();
        this.world.step();
        for (const h of this.stepHooks) h.after();
        const t1 = now();
        // bound velocities and recover lost bodies
        let active = 0;
        let enabled = 0;
        const s = this.stats;
        for (const pb of this.bodies.values()) {
            if (pb.kind !== 'dynamic' || !pb.enabled) continue;
            enabled++;
            const b = pb.body;
            if (b.isSleeping()) continue;
            if (!pb.alwaysAwake) active++;
            const lv = b.linvel();
            const ls = Math.hypot(lv.x, lv.y, lv.z);
            if (ls > LIMITS.maxLinvel) {
                const k = LIMITS.maxLinvel / ls;
                b.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
                s.linClamps++;
                if (pb.nailed) s.jointedClamps++;
            }
            const w = b.angvel();
            const ws = Math.hypot(w.x, w.y, w.z);
            if (ws > LIMITS.maxAngvel) {
                const k = LIMITS.maxAngvel / ws;
                b.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true);
                s.angClamps++;
                if (pb.nailed) s.jointedClamps++;
            }
            const p = b.translation();
            const lost =
                !Number.isFinite(p.x + p.y + p.z) ||
                p.y < LIMITS.killY ||
                p.x < this.killBox.minX ||
                p.x > this.killBox.maxX ||
                p.z < this.killBox.minZ ||
                p.z > this.killBox.maxZ;
            if (lost) {
                this.place(pb.id, pb.spawn);
                this.lostLastStep.push(pb.id);
                s.recovered++;
            }
        }
        for (let i = this.releasedGuards.length - 1; i >= 0; i--) {
            const g = this.releasedGuards[i];
            const b = g.pb.body;
            const lv = b.linvel();
            const ls = Math.hypot(lv.x, lv.y, lv.z);
            if (ls > g.cap) {
                const k = g.cap / ls;
                b.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
                s.releaseClamps++;
            }
            if (--g.ticks <= 0 || this.holders(g.pb.id) > 0) {
                this.releasedGuards.splice(i, 1);
                // players collide with it again once its last release guard is over (it can be let
                // go again while an earlier guard runs)
                if (
                    g.noPlayers &&
                    this.holders(g.pb.id) === 0 &&
                    !this.releasedGuards.some((o) => o.pb === g.pb && o.noPlayers)
                )
                    for (const c of g.pb.colliders) c.setCollisionGroups(groups(LAYER.prop, ALL));
            }
        }
        s.activeBodies = active;
        s.enabledBodies = enabled;
        s.stepMs = t1 - t0;
        s.tickMs = now() - t0;
    }

    /** Debug wireframe of every collider except the terrain (lines as xyz pairs). */
    debugLines(): Float32Array {
        const th = this.terrainHandle;
        return this.world.debugRender(undefined, (c) => c.handle !== th).vertices;
    }

    /**
     * Height of what a player could stand on under (x, z), cast down from `fromY` at most `range`:
     * the ground, props, the ute (not players, nor anything held), or null if nothing is there.
     */
    supportY(x: number, z: number, fromY: number, range: number): number | null {
        const hit = this.world.castRay(
            new RAPIER.Ray({ x, y: fromY, z }, { x: 0, y: -1, z: 0 }),
            range,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            groups(ALL, LAYER.static | LAYER.prop | LAYER.kinematic)
        );
        return hit ? fromY - hit.timeOfImpact : null;
    }

    /** Raycast against static geometry only (used for placing things on the ground). */
    groundY(x: number, z: number, fromY = 50): number | null {
        const hit = this.world.castRay(
            new RAPIER.Ray({ x, y: fromY, z }, { x: 0, y: -1, z: 0 }),
            200,
            true,
            undefined,
            groups(ALL, LAYER.static)
        );
        return hit ? fromY - hit.timeOfImpact : null;
    }
}

function now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function rotate(
    q: { x: number; y: number; z: number; w: number },
    x: number,
    y: number,
    z: number,
    out: Vec3Like
): Vec3Like {
    // v' = v + 2w(q x v) + 2 q x (q x v)
    const tx = 2 * (q.y * z - q.z * y);
    const ty = 2 * (q.z * x - q.x * z);
    const tz = 2 * (q.x * y - q.y * x);
    out.x = x + q.w * tx + (q.y * tz - q.z * ty);
    out.y = y + q.w * ty + (q.z * tx - q.x * tz);
    out.z = z + q.w * tz + (q.x * ty - q.y * tx);
    return out;
}

function inverseRotate(
    q: { x: number; y: number; z: number; w: number },
    x: number,
    y: number,
    z: number,
    out: Vec3Like
): Vec3Like {
    return rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, x, y, z, out);
}

/** Average projected area of a convex shape: a quarter of its surface area. */
function windArea(s: ShapeSpec): number {
    switch (s.type) {
        case 'box':
            return 2 * (s.hx * s.hy + s.hy * s.hz + s.hz * s.hx);
        case 'ball':
            return Math.PI * s.r * s.r;
        case 'cylinder':
            return (2 * Math.PI * s.r * s.r + 4 * Math.PI * s.r * s.half) / 4;
        case 'capsule':
            return (4 * Math.PI * s.r * s.r + 4 * Math.PI * s.r * s.half) / 4;
    }
}
