/**
 * The rope tool (Epic 11, #176; ADR 0016): every beaver carries rope, as it carries nails. Aimed
 * like the hammer (the view ray, NAIL.reach), a tap ties the first end to a piece, the ground or a
 * player rope (a knot), and the rope pays out from the hand as the beaver walks; a second tap ties
 * the other end tight (its length the distance now), a hold ties it slack (the length paid out: the
 * furthest the hand got from the first end). With nothing carried, a hold on a player rope cuts it.
 * Drop lets go of a carried rope. Ropes are capped (ROPE.maxTotal, carried ones included).
 */

import RAPIER from '@dimforge/rapier3d-compat';

import type { Vec3 } from '../voxels/math.ts';
import { quatRotate } from '../voxels/math.ts';

import { GROUND, NAIL } from './joints/graph.ts';
import { ROPE, knotEnd, knotOf, ropePoints } from './joints/rope.ts';
import type { RopeSystem } from './joints/rope.ts';
import { viewDir } from './physics/grab.ts';
import { LAYER, groups } from './physics/world.ts';
import type { PhysicsWorld } from './physics/world.ts';

/** Who owns the ropes players tie (RopeSystem's owner tag, and its events). */
export const PLAYER_ROPE = 'player';

/** How near the view ray a rope must pass to be aimed at (m). */
export const ROPE_AIM = 0.15;
/** Shortest rope worth tying (m): two ends closer than this are the same place. */
export const ROPE_MIN_SPAN = 0.4;

/** What the crosshair would do with the rope, in wire order (the HUD's rope code is the index). */
export const ROPE_AIMS = [
    'none',
    'tie-first',
    'tie',
    'cut',
    'limit',
    'too-far',
    'same-piece',
    'knots',
    'not-player-rope',
    'too-short'
] as const;
export type RopeAimKind = (typeof ROPE_AIMS)[number];

export const ROPE_AIM_TEXT: Record<RopeAimKind, string> = {
    none: '',
    'tie-first': 'tie a rope',
    tie: 'tie it',
    cut: 'cut the rope',
    limit: 'out of rope',
    'too-far': 'the rope won’t reach',
    'same-piece': 'that’s where it starts',
    knots: 'too many knots',
    'not-player-rope': 'not your rope',
    'too-short': 'too close'
};

/** The rope's prompt for a player: what a tap or a hold would do, and how much rope is out. */
export interface RopeHud {
    /** What a tap would do. */
    tap: RopeAimKind;
    /** What a hold would do. */
    hold: RopeAimKind;
    /** Rope paid out (m) while carrying one, or -1. */
    out: number;
}

const kindIndex = (k: RopeAimKind) => Math.max(0, ROPE_AIMS.indexOf(k));

/** One number: tap + 10 hold + 100 (decimetres out + 1); 0 when the rope has nothing to say. */
export function packRopeHud(h: RopeHud): number {
    const out = h.out < 0 ? 0 : Math.min(9999, Math.round(h.out * 10) + 1);
    return kindIndex(h.tap) + 10 * kindIndex(h.hold) + 100 * out;
}

/** Unpacks a HUD number (from the wire: anything out of range reads as nothing to say). */
export function unpackRopeHud(v: number): RopeHud {
    const n = Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0;
    const tap = ROPE_AIMS[n % 10] ?? 'none';
    const hold = ROPE_AIMS[Math.trunc(n / 10) % 10] ?? 'none';
    const out = Math.trunc(n / 100);
    return { tap, hold, out: out > 0 ? (out - 1) / 10 : -1 };
}

/** The rope a beaver is carrying: tied at one end, paying out from its hand. */
export interface CarriedRope {
    /** Its tied end: a body id, GROUND, or knotEnd(k). */
    end: number;
    /** The tie point (the body's frame, or world for the ground; unused on a knot). */
    local: Vec3;
    /** The length paid out so far (m): the furthest the hand has been from the tied end. */
    paidOut: number;
}

export interface RopeAim {
    kind: RopeAimKind;
    /** What it is on: a body id or GROUND (a piece or the ground), or a rope id (on a rope). */
    target: 'none' | 'piece' | 'ground' | 'rope';
    id: number;
    /** Where (world). */
    at: Vec3;
    /** On a rope: how far along it (0..1 from its end a). */
    t: number;
    /** The tie point in the target's frame (a piece's; world for the ground). */
    local: Vec3;
}

export interface RopeToolEvent {
    slot: number;
    kind: 'tied-first' | 'tied' | 'cut' | 'let-go' | 'ran-out';
    /** The rope tied or cut (-1 for the others). */
    id: number;
    at: Vec3;
}

const emptyAim = (): RopeAim => ({
    kind: 'none',
    target: 'none',
    id: -1,
    at: { x: 0, y: 0, z: 0 },
    t: 0,
    local: { x: 0, y: 0, z: 0 }
});

const _dir = { x: 0, y: 0, z: 0 };

/** Where a beaver's hand is for the rope it carries: a little in front of and below the eye. */
export function ropeHand(eye: Vec3, yaw: number): Vec3 {
    return { x: eye.x - Math.sin(yaw) * 0.3, y: eye.y - 0.45, z: eye.z - Math.cos(yaw) * 0.3 };
}

export class RopeTool {
    private readonly pw: PhysicsWorld;
    readonly ropes: RopeSystem;
    /** The rope each player slot carries (null: none). */
    readonly carried: (CarriedRope | null)[] = [];
    /** Where each carrier's hand was last tick (for drawing; world). */
    readonly hands: (Vec3 | null)[] = [];
    readonly events: RopeToolEvent[] = [];

    constructor(pw: PhysicsWorld, ropes: RopeSystem) {
        this.pw = pw;
        this.ropes = ropes;
    }

    /** Player ropes in the world (segments), carried ones included: what the cap counts. */
    count(): number {
        let n = 0;
        for (const r of this.ropes.ropes()) if (r.owner === PLAYER_ROPE) n++;
        for (const c of this.carried) if (c) n++;
        return n;
    }

    /** Where a carried rope's tied end is now (world), or null. */
    carriedFrom(slot: number): Vec3 | null {
        const c = this.carried[slot];
        return c ? this.ropes.endAt(c.end, c.local) : null;
    }

    /** What a tap (or, `alt`, a hold) of the rope button would do from this eye and view (read-only). */
    preview(eye: Vec3, yaw: number, pitch: number, slot: number, alt: boolean, out: RopeAim = emptyAim()): RopeAim {
        out.kind = 'none';
        out.target = 'none';
        out.id = -1;
        out.t = 0;
        this.aim(eye, yaw, pitch, slot, out);
        if (out.target === 'none') return out;
        const c = this.carried[slot];
        if (!c) {
            if (alt) {
                // a hold with nothing carried: cut the rope aimed at (only a player's)
                if (out.target !== 'rope') {
                    out.kind = 'none';
                    return out;
                }
                out.kind = this.ropes.get(out.id)!.owner === PLAYER_ROPE ? 'cut' : 'not-player-rope';
                return out;
            }
            if (out.target === 'rope' && this.ropes.get(out.id)!.owner !== PLAYER_ROPE) {
                out.kind = 'not-player-rope';
                return out;
            }
            // starting a rope (a knot onto a rope makes it one more segment as well)
            const more = out.target === 'rope' ? 2 : 1;
            if (this.count() + more > ROPE.maxTotal) out.kind = 'limit';
            else if (out.target === 'rope' && !this.canKnot(out.id)) out.kind = 'knots';
            else out.kind = 'tie-first';
            return out;
        }
        // carrying: tie the other end
        if (out.target === 'rope' && this.ropes.get(out.id)!.owner !== PLAYER_ROPE) {
            out.kind = 'not-player-rope';
            return out;
        }
        const from = this.ropes.endAt(c.end, c.local);
        const d = Math.hypot(out.at.x - from.x, out.at.y - from.y, out.at.z - from.z);
        const onSame =
            (out.target === 'piece' && out.id === c.end) || (out.target === 'rope' && this.touchesEnd(out.id, c.end));
        if (onSame) out.kind = 'same-piece';
        else if (d < ROPE_MIN_SPAN) out.kind = 'too-short';
        else if (d > ROPE.maxLength) out.kind = 'too-far';
        else if (out.target === 'rope' && this.count() + 1 > ROPE.maxTotal) out.kind = 'limit';
        // (the carried end's knot group joins the rope's: both count)
        else if (out.target === 'rope' && !this.canKnot(out.id, c.end)) out.kind = 'knots';
        else out.kind = 'tie';
        return out;
    }

    /**
     * A tap (`alt` false) or hold (`alt` true) of the rope button: starts a rope, ties its other end
     * (tight, or slack at the length paid out), or cuts a player rope. Returns what it did, or null.
     */
    act(eye: Vec3, yaw: number, pitch: number, slot: number, alt: boolean): RopeToolEvent | null {
        const a = this.preview(eye, yaw, pitch, slot, alt);
        const c = this.carried[slot];
        let ev: RopeToolEvent | null = null;
        if (a.kind === 'cut') {
            this.ropes.cut(a.id);
            ev = { slot, kind: 'cut', id: a.id, at: { ...a.at } };
        } else if (a.kind === 'tie-first') {
            const end = this.endFor(a);
            if (end === null) return null;
            this.carried[slot] = { end: end.end, local: end.local, paidOut: 0 };
            this.hands[slot] = ropeHand(eye, yaw);
            ev = { slot, kind: 'tied-first', id: -1, at: { ...a.at } };
        } else if (a.kind === 'tie' && c) {
            const end = this.endFor(a);
            if (end === null) return null;
            const from = this.ropes.endAt(c.end, c.local);
            const d = Math.hypot(a.at.x - from.x, a.at.y - from.y, a.at.z - from.z);
            const length = alt ? Math.min(ROPE.maxLength, Math.max(c.paidOut, d)) : d;
            const id = this.ropes.tie(c.end, c.local, end.end, end.local, length, PLAYER_ROPE);
            if (id < 0) return null;
            this.carried[slot] = null;
            this.hands[slot] = null;
            ev = { slot, kind: 'tied', id, at: { ...a.at } };
        }
        if (ev) this.events.push(ev);
        return ev;
    }

    /** Lets go of a carried rope (Drop). Returns whether one was carried. */
    letGo(slot: number, at?: Vec3): boolean {
        const c = this.carried[slot];
        if (!c) return false;
        const p = at ?? this.ropes.endAt(c.end, c.local);
        this.carried[slot] = null;
        this.hands[slot] = null;
        this.events.push({ slot, kind: 'let-go', id: -1, at: p });
        return true;
    }

    /**
     * Each tick, for each player: the rope pays out to its hand (the furthest it has been), and runs
     * out past ROPE.maxLength (it is let go). A carried rope whose tied end is gone is let go.
     */
    update(slot: number, eye: Vec3 | null, yaw: number): void {
        const c = this.carried[slot];
        if (!c) return;
        if (!eye || !this.endExists(c.end)) {
            this.carried[slot] = null;
            this.hands[slot] = null;
            return;
        }
        const hand = ropeHand(eye, yaw);
        this.hands[slot] = hand;
        const from = this.ropes.endAt(c.end, c.local);
        const d = Math.hypot(hand.x - from.x, hand.y - from.y, hand.z - from.z);
        c.paidOut = Math.max(c.paidOut, d);
        if (d > ROPE.maxLength) {
            this.carried[slot] = null;
            this.hands[slot] = null;
            this.events.push({ slot, kind: 'ran-out', id: -1, at: hand });
        }
    }

    /** Takes back every carried rope (a reset, a level change). */
    clear(): void {
        this.carried.length = 0;
        this.hands.length = 0;
        this.events.length = 0;
    }

    /** What the ray from the eye meets first within reach: a rope near it, a piece, or anchor ground. */
    private aim(eye: Vec3, yaw: number, pitch: number, slot: number, out: RopeAim): void {
        const pw = this.pw;
        const d = viewDir(yaw, pitch, _dir) as Vec3;
        const rig = pw.rigs[slot];
        const hit = pw.world.castRay(
            new RAPIER.Ray({ x: eye.x, y: eye.y, z: eye.z }, { x: d.x, y: d.y, z: d.z }),
            NAIL.reach,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            groups(0xffff, 0xffff & ~LAYER.player),
            rig?.collider
        );
        const tHit = hit ? hit.timeOfImpact : Infinity;
        // a rope passing near the ray, nearer than what it hits
        const rope = this.ropeNear(eye, d, Math.min(tHit, NAIL.reach));
        if (rope) {
            out.target = 'rope';
            out.id = rope.id;
            out.t = rope.t;
            out.at = rope.at;
            out.local = { x: 0, y: 0, z: 0 };
            return;
        }
        if (!hit) return;
        const at = { x: eye.x + d.x * tHit, y: eye.y + d.y * tHit, z: eye.z + d.z * tHit };
        const B = pw.bodyOfCollider(hit.collider.handle);
        if (B) {
            if (B.kind !== 'dynamic' || !B.enabled || !B.grabbable) return;
            out.target = 'piece';
            out.id = B.id;
            out.at = at;
            out.local = toLocal(B.body, at);
            return;
        }
        if (!pw.isAnchor(hit.collider.handle)) return;
        out.target = 'ground';
        out.id = GROUND;
        out.at = at;
        out.local = { ...at };
    }

    /** The rope (as it hangs) passing nearest the ray within ROPE_AIM, before `far` along it. */
    private ropeNear(eye: Vec3, d: Vec3, far: number): { id: number; t: number; at: Vec3 } | null {
        let best: { id: number; t: number; at: Vec3 } | null = null;
        let bestS = far;
        for (const r of this.ropes.ropes()) {
            const [p, q] = this.ropes.ends(r);
            const pts = ropePoints(p, q, r.length);
            const n = pts.length - 1;
            for (let i = 0; i < n; i++) {
                const m = closestRaySegment(eye, d, pts[i], pts[i + 1]);
                if (m.dist > ROPE_AIM || m.s < 0 || m.s > bestS) continue;
                bestS = m.s;
                best = { id: r.id, t: (i + m.u) / n, at: m.at };
            }
        }
        return best;
    }

    /** The end to tie for an aim: a piece, the ground, or a knot tied onto the rope aimed at. */
    private endFor(a: RopeAim): { end: number; local: Vec3 } | null {
        if (a.target === 'piece' || a.target === 'ground') return { end: a.id, local: { ...a.local } };
        if (a.target !== 'rope') return null;
        const k = this.ropes.tieOnto(a.id, a.t);
        return k < 0 ? null : { end: knotEnd(k), local: { x: 0, y: 0, z: 0 } };
    }

    /**
     * Whether a knot can be tied onto rope `id` (the world's knots, and the group it would make: the
     * rope's ends' groups, joined to `from`'s, the carried end, when the knot is a rope's second end;
     * each group counted once).
     */
    private canKnot(id: number, from?: number): boolean {
        if (this.ropes.knotCount >= ROPE.maxKnots) return false;
        const r = this.ropes.get(id);
        if (!r) return false;
        const ends = from === undefined ? [r.a, r.b] : [r.a, r.b, from];
        return this.ropes.joinedSize(ends) + 1 <= ROPE.maxGroupKnots;
    }

    /** Whether rope `id` is tied to `end` (the knot or piece a carried rope starts from). */
    private touchesEnd(id: number, end: number): boolean {
        const r = this.ropes.get(id);
        return !!r && (r.a === end || r.b === end) && end !== GROUND;
    }

    private endExists(end: number): boolean {
        if (end === GROUND) return true;
        const k = knotOf(end);
        if (k >= 0) return !!this.ropes.knot(k);
        const b = this.pw.bodies.get(end);
        return !!b && b.enabled;
    }
}

/** A world point in a body's frame. */
function toLocal(body: RAPIER.RigidBody, p: Vec3): Vec3 {
    const t = body.translation();
    const q = body.rotation();
    const out = { x: 0, y: 0, z: 0 };
    // rotate by the inverse rotation
    quatRotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, p.x - t.x, p.y - t.y, p.z - t.z, out);
    return out;
}

/**
 * The closest approach of a ray (o + s d, d unit) and a segment a-b: s along the ray, u along the
 * segment (0..1), the distance between them, and the segment's point.
 */
export function closestRaySegment(
    o: Vec3,
    d: Vec3,
    a: Vec3,
    b: Vec3
): { s: number; u: number; dist: number; at: Vec3 } {
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const ez = b.z - a.z;
    const wx = o.x - a.x;
    const wy = o.y - a.y;
    const wz = o.z - a.z;
    const ee = ex * ex + ey * ey + ez * ez;
    const de = d.x * ex + d.y * ey + d.z * ez;
    const dw = d.x * wx + d.y * wy + d.z * wz;
    const ew = ex * wx + ey * wy + ez * wz;
    const den = ee - de * de;
    let u = den > 1e-12 ? (ew - de * dw) / den : 0;
    u = Math.max(0, Math.min(1, u));
    const at = { x: a.x + ex * u, y: a.y + ey * u, z: a.z + ez * u };
    const s = (at.x - o.x) * d.x + (at.y - o.y) * d.y + (at.z - o.z) * d.z;
    const px = o.x + d.x * s - at.x;
    const py = o.y + d.y * s - at.y;
    const pz = o.z + d.z * s - at.z;
    return { s, u, dist: Math.hypot(px, py, pz), at };
}
