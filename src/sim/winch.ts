/**
 * The hand winch (Epic 5, #52: a solo aid): a drum on a post staked into the yard, by the
 * sawmill's infeed, with a rope (src/sim/joints/rope.ts) to haul what one beaver cannot lift.
 *
 * - At the winch, with empty hands, grab: you take the rope's hook and walk it out (it pays out
 *   behind you, up to WINCH.maxLength).
 * - Carrying the hook, grab a piece (a log, a beam, a plank): the hook goes into it where you look.
 * - At the winch again, grab: you crank (grab again, or walk away, to stop). Cranking winds the
 *   rope in at WINCH.windSpeed. Its ratchet holds what it has wound. The gearing gives the crank's
 *   hand WINCH.gearing times its grip (GRAB.maxForce) on the rope: past that pull, winding stalls
 *   and the ratchet only clicks. The rope's own strength (ROPE.strength) is above it, so cranking
 *   alone never snaps the rope.
 * - At the winch, drop (Q): the ratchet's pawl is lifted and the hook comes back to the drum.
 *
 * The winch is scenery (its post and drum are static pieces of the level): it costs the snapshot
 * nothing. The rope is display data on the wire, sent when it changes (like the nails).
 * Deterministic, fixed ticks, host only.
 */

import type { Vec3 } from '../voxels/math.ts';

import { SIM_DT } from './clock.ts';
import { GROUND } from './joints/graph.ts';
import { ROPE } from './joints/rope.ts';
import type { RopeSystem } from './joints/rope.ts';
import { GRAB, viewDir } from './physics/grab.ts';
import type { PhysicsWorld } from './physics/world.ts';

export interface WinchSpot {
    x: number;
    z: number;
    /** Ground height at the post (m). */
    y: number;
    /** The crank's side: the winch faces this way (rad, like a player's yaw). */
    yaw: number;
    /**
     * The drum's height above the ground (m; default WINCH.drumHeight): the works' hoist frame (#86)
     * holds its drum up over the wall's lip, so the rope lifts what it hauls up the wall's face.
     */
    drumHeight?: number;
    /**
     * Where its hook lies at the start (world; default: on the drum). The works hoist's hook starts
     * lowered into the lower yard (#86, the owner's pace ruling): a beaver below takes it there.
     */
    hookRest?: Vec3;
    /** How fast cranking winds the rope in (m/s; default WINCH.windSpeed): the works hoist's is faster. */
    windSpeed?: number;
    /**
     * Its stop (m): the rope winds in no shorter than this (default: to the drum). The works hoist's
     * stops with the hauled skid's end just over the wall's lip, however fast it is cranked (#86).
     */
    minLength?: number;
}

/** How far in from the skid's very end its hook goes (m). */
export const SKID_HOOK_IN = 0.2;

/**
 * The hook point on a long piece hooked by its end (the works' skid, #86): wherever the view meets it,
 * the hook goes in at the nearer end (`half` out along its length, x), on the face the view met, in
 * the middle across. Hooked in the middle, the hauled skid would lean steeper than a beaver climbs.
 */
export function endHookPoint(local: Vec3, half: number): Vec3 {
    return { x: local.x < 0 ? -half : half, y: local.y, z: 0 };
}

/** A winch's drum height above its ground (m). */
export function drumHeightOf(s: WinchSpot): number {
    return s.drumHeight ?? WINCH.drumHeight;
}

export const WINCH = {
    /** The drum's height above the ground (m). */
    drumHeight: 0.55,
    /** How close (eye to drum) a beaver must be to take the hook or crank (m). */
    reach: 1.8,
    /** ...and how near the view must pass the drum (m). */
    aim: 0.4,
    /** Cranked, the rope winds in this fast (m/s). */
    windSpeed: 0.25,
    /**
     * Mechanical advantage of crank and gears over the drum: a hand on the crank pulls the rope
     * with this many times its grip. 6 x 650 N = 3.9 kN, under the rope's 10 kN.
     */
    gearing: 6,
    /** Rope on the drum (m): the hook goes no further. */
    maxLength: 25,
    /** Slack left when the hook goes in (m): hooking does not jerk the piece. */
    slack: 0.2,
    /** A stalled ratchet clicks this often (ticks). */
    clickTicks: 20
} as const;

/** The winch's ropes' owner tag (RopeSystem.tie): its events are the winch's, no one else's. */
export const WINCH_ROPE = 'winch';

/** The most the winch pulls the rope with (N). */
export const WINCH_PULL = WINCH.gearing * GRAB.maxForce;

export type WinchEventKind = 'take' | 'hook' | 'crank' | 'stop' | 'click' | 'release' | 'drop';

export interface WinchEvent {
    kind: WinchEventKind;
    player: number;
}

/** What the rope is doing, for drawing it (here and on guests). */
export interface WinchRopeView {
    /** The drum (world). */
    from: Vec3;
    /** Hooked into body `body` at `local` (its frame); -1: in a player's hand (`player`), or on the drum. */
    body: number;
    local: Vec3;
    player: number;
    /** The hook lying where it rests at the start (WinchSpot.hookRest). */
    rest?: boolean;
}

export class Winch {
    readonly spot: WinchSpot;
    private readonly pw: PhysicsWorld;
    private readonly ropes: RopeSystem;
    /** The rope, when hooked into a piece (-1: on the drum, or in a hand). */
    private ropeId = -1;
    /** The player carrying the hook (-1: nobody). */
    private carrier = -1;
    /** The player cranking (-1: nobody). */
    private cranker = -1;
    private stalled = 0;
    /** The hook lies at its rest (WinchSpot.hookRest), lowered, until a beaver takes it. */
    private resting: boolean;
    /**
     * Where the hook goes into body `id`, given where the view met it (its frame): null, it won't go in
     * (the bucket: it crosses only over what is built, #132); or a point of the body's own (the skid's
     * ends, #86); by default where the view met it.
     */
    private readonly hookAt: (id: number, local: Vec3) => Vec3 | null;

    constructor(
        pw: PhysicsWorld,
        ropes: RopeSystem,
        spot: WinchSpot,
        hookAt: (id: number, local: Vec3) => Vec3 | null = (_id, local) => local
    ) {
        this.pw = pw;
        this.ropes = ropes;
        this.spot = spot;
        this.hookAt = hookAt;
        this.resting = !!spot.hookRest;
    }

    /** Is the hook lying at its rest, not yet taken? */
    get atRest(): boolean {
        return this.resting;
    }

    /** Is a player's view on the resting hook (close enough, aimed at it)? */
    looksAtHook(eye: Vec3, yaw: number, pitch: number): boolean {
        return !!this.spot.hookRest && this.resting && looksAtPoint(this.spot.hookRest, eye, yaw, pitch);
    }

    /** The drum's centre (world): where the rope leaves the winch. */
    get drum(): Vec3 {
        return { x: this.spot.x, y: this.spot.y + drumHeightOf(this.spot), z: this.spot.z };
    }

    get hooked(): number {
        const r = this.ropeId >= 0 ? this.ropes.get(this.ropeId) : undefined;
        return r ? r.a : -1;
    }

    get cranking(): number {
        return this.cranker;
    }

    get carrying(): number {
        return this.carrier;
    }

    /** The rope's tension now (N; 0 when slack or not hooked). */
    get tension(): number {
        return this.ropeId >= 0 ? this.ropes.tension(this.ropeId) : 0;
    }

    /** Is the rope wound in to the winch's stop (WinchSpot.minLength)? */
    get atStop(): boolean {
        return this.ropeId >= 0 && this.length <= (this.spot.minLength ?? 0) + 1e-9;
    }

    /** Its unstretched length now (m; 0 when not hooked). */
    get length(): number {
        return this.ropeId >= 0 ? (this.ropes.get(this.ropeId)?.length ?? 0) : 0;
    }

    /** Is a player's view on the winch (close enough, aimed at the drum)? */
    looksAt(eye: Vec3, yaw: number, pitch: number): boolean {
        return looksAtPoint(this.drum, eye, yaw, pitch);
    }

    /**
     * A grab by player `i` (hands empty unless `held` >= 0). Returns whether the winch took it
     * (otherwise it goes on to the rest of the grab: picking things up, the sawmill, the ute...).
     */
    grab(i: number, eye: Vec3, yaw: number, pitch: number, held: number, out: WinchEvent[]): boolean {
        // the lowered hook, lying at its rest: a beaver with empty hands takes it there
        if (this.carrier < 0 && held < 0 && this.looksAtHook(eye, yaw, pitch)) {
            this.resting = false;
            this.carrier = i;
            out.push({ kind: 'take', player: i });
            return true;
        }
        // carrying the hook: it goes into the piece you look at
        if (this.carrier === i) {
            const hit = this.pw.viewHit(eye, yaw, pitch, i);
            if (!hit) return true; // (nothing it can go into: you keep the hook)
            const b = hit.pb.body;
            const t = b.translation();
            const q = b.rotation();
            const local = this.hookAt(
                hit.pb.id,
                inverseRotate(q, hit.point.x - t.x, hit.point.y - t.y, hit.point.z - t.z)
            );
            if (!local) return true;
            const at = inverseRotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, local.x, local.y, local.z);
            const d = this.drum;
            const span = Math.hypot(t.x + at.x - d.x, t.y + at.y - d.y, t.z + at.z - d.z);
            const id = this.ropes.tie(hit.pb.id, local, GROUND, d, span + WINCH.slack, WINCH_ROPE);
            if (id < 0) return true;
            this.ropeId = id;
            this.carrier = -1;
            out.push({ kind: 'hook', player: i });
            return true;
        }
        if (!this.looksAt(eye, yaw, pitch) || held >= 0) return false;
        if (this.cranker === i) {
            this.cranker = -1;
            out.push({ kind: 'stop', player: i });
        } else if (this.ropeId >= 0 && this.ropes.get(this.ropeId)) {
            if (this.cranker >= 0) return true; // (someone else is cranking)
            this.cranker = i;
            this.stalled = 0;
            out.push({ kind: 'crank', player: i });
        } else if (this.carrier < 0 && !this.resting) {
            this.ropeId = -1;
            this.carrier = i;
            out.push({ kind: 'take', player: i });
        }
        return true;
    }

    /**
     * A drop (Q) by player `i`: carrying the hook, it goes back to the drum; at the winch with empty
     * hands (`held` < 0), it lifts the pawl and the rope runs back. Holding something, Q drops that,
     * wherever you look (returns false: the rest of the drop goes on).
     */
    drop(i: number, eye: Vec3, yaw: number, pitch: number, held: number, out: WinchEvent[]): boolean {
        if (this.carrier === i) {
            this.carrier = -1;
            out.push({ kind: 'drop', player: i });
            return true;
        }
        if (held >= 0 || !this.looksAt(eye, yaw, pitch) || this.ropeId < 0) return false;
        this.ropes.cut(this.ropeId);
        this.ropeId = -1;
        this.cranker = -1;
        out.push({ kind: 'release', player: i });
        return true;
    }

    /**
     * Each tick, after the players' commands: winds the rope in while someone cranks at the winch,
     * stalls (with a click) past the gearing's pull, and drops the hook if its carrier walks off
     * further than the rope reaches. `where(i)` is player i's eye (null: not playing).
     */
    step(where: (i: number) => Vec3 | null, out: WinchEvent[]): void {
        if (this.ropeId >= 0 && !this.ropes.get(this.ropeId)) {
            // snapped, or its piece is gone: the drum keeps what is left
            this.ropeId = -1;
            this.cranker = -1;
        }
        if (this.carrier >= 0) {
            const e = where(this.carrier);
            const d = this.drum;
            if (!e || Math.hypot(e.x - d.x, e.z - d.z) > WINCH.maxLength) {
                out.push({ kind: 'drop', player: this.carrier });
                this.carrier = -1;
            }
        }
        if (this.cranker < 0 || this.ropeId < 0) return;
        const e = where(this.cranker);
        const d = this.drum;
        if (!e || Math.hypot(e.x - d.x, e.y - d.y, e.z - d.z) > WINCH.reach) {
            out.push({ kind: 'stop', player: this.cranker });
            this.cranker = -1;
            return;
        }
        if (this.ropes.tension(this.ropeId) >= WINCH_PULL) {
            // the ratchet holds; the crank goes no further
            if (this.stalled++ % WINCH.clickTicks === 0) out.push({ kind: 'click', player: this.cranker });
            return;
        }
        const r = this.ropes.get(this.ropeId)!;
        const stop = this.spot.minLength ?? 0;
        if (r.length <= stop) {
            // at its stop: the crank turns no further (the ratchet clicks)
            if (this.stalled++ % WINCH.clickTicks === 0) out.push({ kind: 'click', player: this.cranker });
            return;
        }
        this.stalled = 0;
        this.ropes.setLength(this.ropeId, Math.max(stop, r.length - (this.spot.windSpeed ?? WINCH.windSpeed) * SIM_DT));
    }

    /** The rope as it is now, for drawing it; null: wound on the drum. */
    view(): WinchRopeView | null {
        const r = this.ropeId >= 0 ? this.ropes.get(this.ropeId) : undefined;
        if (r) return { from: this.drum, body: r.a, local: { ...r.la }, player: -1 };
        if (this.carrier >= 0) return { from: this.drum, body: -1, local: { x: 0, y: 0, z: 0 }, player: this.carrier };
        if (this.resting && this.spot.hookRest)
            return { from: this.drum, body: -1, local: { ...this.spot.hookRest }, player: -1, rest: true };
        return null;
    }
}

/** Is `p` within a winch's reach of `eye`, and the view aimed at it (within WINCH.aim)? */
function looksAtPoint(p: Vec3, eye: Vec3, yaw: number, pitch: number): boolean {
    const dx = p.x - eye.x;
    const dy = p.y - eye.y;
    const dz = p.z - eye.z;
    if (Math.hypot(dx, dy, dz) > WINCH.reach) return false;
    const v = viewDir(yaw, pitch, { x: 0, y: 0, z: 0 });
    const along = dx * v.x + dy * v.y + dz * v.z;
    if (along <= 0) return false;
    return Math.hypot(dx - v.x * along, dy - v.y * along, dz - v.z * along) <= WINCH.aim;
}

/**
 * The rope on the wire (and for the host's own drawing), by entity index: [] wound on the drum;
 * [1, slot] the hook in that player's hand; [2, index, x, y, z] hooked into entity `index` at a
 * point of its frame (cm); [3] the hook lying at its rest (the level's WinchSpot.hookRest, #86). Sent only when it changes (the presence keeps the last value).
 */
export function encodeWinchRope(v: WinchRopeView | null, indexOf: (id: number) => number): number[] {
    if (!v) return [];
    if (v.rest) return [3];
    if (v.body < 0) return [1, v.player];
    const k = indexOf(v.body);
    if (k < 0) return [];
    const cm = (x: number) => Math.round(x * 100);
    return [2, k, cm(v.local.x), cm(v.local.y), cm(v.local.z)];
}

export type WinchRopeEnd = { hand: number } | { index: number; local: Vec3 } | { rest: true };

/** A rope off the wire, checked (null: on the drum, or not a rope). */
export function decodeWinchRope(a: unknown, entityCount: number, players: number): WinchRopeEnd | null {
    if (!Array.isArray(a) || !a.every((x) => typeof x === 'number' && Number.isFinite(x))) return null;
    const n = a as number[];
    if (n[0] === 3 && n.length === 1) return { rest: true };
    if (n[0] === 1 && n.length === 2 && Number.isInteger(n[1]) && n[1] >= 0 && n[1] < players) return { hand: n[1] };
    if (n[0] === 2 && n.length === 5 && Number.isInteger(n[1]) && n[1] >= 0 && n[1] < entityCount) {
        const ok = n.slice(2).every((c) => Math.abs(c) <= 1000);
        if (ok) return { index: n[1], local: { x: n[2] / 100, y: n[3] / 100, z: n[4] / 100 } };
    }
    return null;
}

/** v by the inverse of q. */
function inverseRotate(q: { x: number; y: number; z: number; w: number }, x: number, y: number, z: number): Vec3 {
    const qx = -q.x;
    const qy = -q.y;
    const qz = -q.z;
    const cx = qy * z - qz * y;
    const cy = qz * x - qx * z;
    const cz = qx * y - qy * x;
    return {
        x: x + 2 * (q.w * cx + (qy * cz - qz * cy)),
        y: y + 2 * (q.w * cy + (qz * cx - qx * cz)),
        z: z + 2 * (q.w * cz + (qx * cy - qy * cx))
    };
}

/** (ROPE is re-exported for the winch's tests: its strength is above the winch's pull.) */
export { ROPE };
