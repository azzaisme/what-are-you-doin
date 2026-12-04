/**
 * Ropes (Epic 5, #52; shared with Epic 8's hazards, #75): a line tied between two pieces, or a
 * piece and the ground, that pulls only when taut. A winch winds one in; a hazard can tie one
 * off. Each rope's tension is known exactly (it is the force this module applies), and a rope
 * snaps past its breaking load.
 *
 * Model: an elastic line, pulling with T = k x + c x' when stretched past its length (never
 * pushing), applied as equal and opposite impulses at its two ends before each physics step.
 * - k = EA / L, a 12 mm natural-fibre rope (EA about 110 kN: ~10 % stretch at its breaking load),
 *   held to what a 60 Hz step can follow for the masses at its ends (as the nails' anchor springs
 *   are): a heavy log on a short rope is stiffer than the step allows.
 * - It is a straight line between its ends: it does not wrap around what lies between them.
 * - Breaking load: ROPE.strength (12 mm manila, minimum breaking strength about 10 kN).
 *
 * Its pull is external to the stress meter's joints, so a rope tied to a nailed piece loads that
 * piece's joints, as it should.
 *
 * Knots (Epic 11, #176; ADR 0016): a rope can be tied onto another rope at a point. That splits the
 * rope into two at a knot: a massless point solved to static equilibrium before each step (Newton,
 * per group of knots joined by ropes), carrying the ropes' own weight lumped there so a slack cable
 * drapes. Only the ropes touching bodies push anything; the rest goes into the ground. A main cable
 * is a chain of segments between hanger knots.
 *
 * Stiffness is shared: a body feels the sum of its ropes' springs, so each rope's k is held to the
 * step's limit divided by the number of ropes on each body it pulls (with 12 or more short ropes on
 * one plank a per-rope limit rang itself apart).
 */

import type RAPIER from '@dimforge/rapier3d-compat';

import type { Vec3 } from '../../voxels/math.ts';
import { SIM_DT } from '../clock.ts';
import { GRAVITY } from '../physics/world.ts';
import type { PhysicsWorld } from '../physics/world.ts';

import { GROUND } from './graph.ts';

export const ROPE = {
    /** Axial stiffness E A (N): k = EA / L. */
    EA: 110_000,
    /** Damping ratio of the stretch (fraction of critical, for the masses at its ends). */
    damping: 0.4,
    /** Breaking load (N). */
    strength: 10_000,
    /** Shortest a rope can be wound to (m). */
    minLength: 0.3,
    /**
     * The step can follow a spring of at most m_eff (ring / dt)^2: a period of 2 pi / ring steps.
     * Shared among a body's ropes (see the header).
     */
    ring: 0.5,
    /** Longest a rope can be (m): a player's coil, or a winch's drum. */
    maxLength: 25,
    /** The rope's own mass (kg/m; 12 mm manila), lumped at knots so a slack cable drapes. */
    linearMass: 0.1,
    /** Player ropes in the world at most (segments, carried ones included): netcode's cap. */
    maxTotal: 64,
    /** Knots in the world at most. */
    maxKnots: 48,
    /** Knots in one group (joined by ropes) at most: its solve is dense. */
    maxGroupKnots: 32,
    /** Strain levels, as the nails': creaking past this share of the strength, groaning past the next. */
    creak: 0.6,
    groan: 0.85
};

/** A rope end on knot `k` (ends are body ids, GROUND, or these: -2 and below). */
export const knotEnd = (k: number): number => -2 - k;
/** The knot a rope end is on, or -1 (a body or the ground). */
export const knotOf = (end: number): number => (end <= -2 ? -2 - end : -1);

/** How hard a rope is working: 0 calm, 1 creaking, 2 groaning (as the nails' strain levels). */
export function ropeStrain(tension: number): number {
    return tension >= ROPE.groan * ROPE.strength ? 2 : tension >= ROPE.creak * ROPE.strength ? 1 : 0;
}

/**
 * How far below the chord a rope of `length` between points `d` apart hangs at its middle (m; 0
 * when taut). A parabola for a little slack (L = d + 8 s^2 / 3 d), blending to a rope hanging
 * doubled (s = L / 2) as its ends meet. Display only (guests draw it; the aim uses it).
 */
export function ropeSag(d: number, length: number): number {
    if (length <= d) return 0;
    const v = 0.5 * Math.sqrt(length * length - d * d);
    return v * (0.866 + 0.134 * (1 - d / length));
}

/** Points along a rope from p to q of `length`, hanging (ropeSag), as `n` pieces (n + 1 points). */
export function ropePoints(p: Vec3, q: Vec3, length: number, n = 8): Vec3[] {
    const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    const s = ropeSag(d, length);
    const out: Vec3[] = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        out.push({
            x: p.x + (q.x - p.x) * t,
            y: p.y + (q.y - p.y) * t - 4 * s * t * (1 - t),
            z: p.z + (q.z - p.z) * t
        });
    }
    return out;
}

export interface Knot {
    id: number;
    /** Where it is (world), solved before each step. */
    p: Vec3;
    /** The ropes tied to it. */
    ropes: Set<number>;
}

export interface Rope {
    id: number;
    /** Body id at one end (or knotEnd(k)), and its tie point in that body's frame. */
    a: number;
    la: Vec3;
    /**
     * Body id at the other end (GROUND: a fixed point; knotEnd(k): a knot), and its tie point (b's
     * frame, or world; unused on a knot).
     */
    b: number;
    lb: Vec3;
    /** Unstretched length (m). */
    length: number;
    /** Tension last step (N). */
    tension: number;
    /** Its stretch last step (m; 0 slack), for the rate it is stretching at. */
    stretch: number;
    /** Who tied it (the winch, a hazard...), so each can tell its own ropes' events from others'. */
    owner: string;
}

export interface RopeEvent {
    /**
     * 'snap': it parted past its strength; 'loose': a body it was tied to left the world, or the
     * knot it was tied to lost its last other rope.
     */
    kind: 'snap' | 'loose';
    id: number;
    /** Its owner (see Rope.owner). */
    owner: string;
    /** Where it parted (the middle of the line, world). */
    x: number;
    y: number;
    z: number;
}

/** Ropes in a physics world. Construct once per world: it adds itself to the world's step hooks. */
export class RopeSystem {
    private readonly pw: PhysicsWorld;
    private readonly list = new Map<number, Rope>();
    private readonly knotList = new Map<number, Knot>();
    private nextId = 1;
    private readonly snapped: RopeEvent[] = [];
    /** Newton iterations over the last step's knot solves (for tests and the cost row). */
    knotIterations = 0;

    constructor(pw: PhysicsWorld) {
        this.pw = pw;
        pw.stepHooks.unshift({ before: () => this.pull(), after: () => undefined });
    }

    /**
     * Ties a rope from body `a` (at `la`, its local frame) to body `b` (at `lb`, local), or to a
     * fixed point `lb` (world) when b is GROUND, or to a knot (knotEnd(k); its tie point unused).
     * Either end can be a knot, and both can be the ground (a cable slung rock to rock: it pulls
     * nothing until something is knotted onto it). Its length defaults to the distance now (just taut). `owner` tags it
     * and its events. Returns its id, or -1 if a body is missing or out of the world, or a knot is
     * missing.
     */
    tie(a: number, la: Vec3, b: number, lb: Vec3, length?: number, owner = ''): number {
        if (!this.endOk(a) || !this.endOk(b)) return -1;
        // knot to knot: the two groups become one, which the solve must still take
        if (this.joinedSize([a, b]) > ROPE.maxGroupKnots) return -1;
        const id = this.nextId++;
        const r: Rope = { id, a, la: { ...la }, b, lb: { ...lb }, length: 0, tension: 0, stretch: 0, owner };
        const [p, q] = this.ends(r);
        r.length = Math.max(ROPE.minLength, length ?? Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z));
        this.list.set(id, r);
        for (const e of [a, b]) this.knotList.get(knotOf(e))?.ropes.add(id);
        return id;
    }

    /**
     * Ties a knot onto rope `id` at `t` (0..1 of its way from end a to end b): the rope becomes two,
     * a to the knot (it keeps its id) and the knot to b (a new rope, same owner), their lengths its
     * length shared at t. Returns the knot's id, or -1 (no such rope, t at an end, or out of knots).
     */
    tieOnto(id: number, t: number): number {
        const r = this.list.get(id);
        if (!r || !(t > 0.02 && t < 0.98) || this.knotList.size >= ROPE.maxKnots) return -1;
        // the knots it would join (those at the rope's ends, and theirs) stay a group the solve can take
        if (this.joinedSize([r.a, r.b]) + 1 > ROPE.maxGroupKnots) return -1;
        const [p, q] = this.ends(r);
        const s = ropeSag(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), r.length);
        // the lowest free id: knot ids stay below ROPE.maxKnots (they go on the wire)
        let k = 0;
        while (this.knotList.has(k)) k++;
        const knot: Knot = {
            id: k,
            p: {
                x: p.x + (q.x - p.x) * t,
                y: p.y + (q.y - p.y) * t - 4 * s * t * (1 - t),
                z: p.z + (q.z - p.z) * t
            },
            ropes: new Set([id])
        };
        this.knotList.set(k, knot);
        const second: Rope = {
            id: this.nextId++,
            a: knotEnd(k),
            la: { x: 0, y: 0, z: 0 },
            b: r.b,
            lb: { ...r.lb },
            length: Math.max(ROPE.minLength, r.length * (1 - t)),
            tension: 0,
            stretch: 0,
            owner: r.owner
        };
        this.knotList.get(knotOf(r.b))?.ropes.delete(id);
        this.knotList.get(knotOf(r.b))?.ropes.add(second.id);
        r.b = knotEnd(k);
        r.lb = { x: 0, y: 0, z: 0 };
        r.length = Math.max(ROPE.minLength, r.length * t);
        r.stretch = 0;
        this.list.set(second.id, second);
        knot.ropes.add(second.id);
        return k;
    }

    get(id: number): Rope | undefined {
        return this.list.get(id);
    }

    ropes(): IterableIterator<Rope> {
        return this.list.values();
    }

    get size(): number {
        return this.list.size;
    }

    knot(k: number): Knot | undefined {
        return this.knotList.get(k);
    }

    knots(): IterableIterator<Knot> {
        return this.knotList.values();
    }

    get knotCount(): number {
        return this.knotList.size;
    }

    /** The number of knots in the group joined to knot `k` by ropes (0 if none). */
    groupSize(k: number): number {
        return this.knotList.has(k) ? this.group(k).length : 0;
    }

    /**
     * The knots in one group if ends `ends` were joined (each a knot end, or a body or the ground,
     * which join nothing): the union of their knots' groups, each counted once.
     */
    joinedSize(ends: readonly number[]): number {
        const seen = new Set<number>();
        for (const e of ends) {
            const k = knotOf(e);
            if (k < 0 || seen.has(k) || !this.knotList.has(k)) continue;
            for (const j of this.group(k)) seen.add(j);
        }
        return seen.size;
    }

    /** Sets a rope's unstretched length (m; at least ROPE.minLength). A winch changes it a little each step. */
    setLength(id: number, length: number): void {
        const r = this.list.get(id);
        if (r) r.length = Math.max(ROPE.minLength, length);
    }

    /** Tension (N) last step; 0 when slack or gone. */
    tension(id: number): number {
        return this.list.get(id)?.tension ?? 0;
    }

    /** The distance between its two ends now (m). */
    span(id: number): number {
        const r = this.list.get(id);
        if (!r) return 0;
        const [p, q] = this.ends(r);
        return Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    }

    /**
     * Cuts a rope (no event). A knot it leaves with one rope lets that rope go too (and so on along
     * a cable); a knot left with none is gone. Returns whether the rope was there.
     */
    cut(id: number): boolean {
        return this.remove(id, null);
    }

    /**
     * Ropes that snapped or came loose since the last call, of one owner (the others' stay queued
     * for theirs), or of every owner.
     */
    events(owner?: string): RopeEvent[] {
        if (owner === undefined) return this.snapped.splice(0);
        const mine = this.snapped.filter((e) => e.owner === owner);
        const rest = this.snapped.filter((e) => e.owner !== owner);
        this.snapped.length = 0;
        this.snapped.push(...rest);
        return mine;
    }

    /** Its two ends in the world now: [a's tie point, b's]. */
    ends(r: Rope): [Vec3, Vec3] {
        return [this.endAt(r.a, r.la), this.endAt(r.b, r.lb)];
    }

    /** Where an end is in the world: a body's tie point, a ground point, or a knot. */
    endAt(end: number, l: Vec3): Vec3 {
        if (end === GROUND) return { ...l };
        const k = knotOf(end);
        if (k >= 0) return { ...this.knotList.get(k)!.p };
        return this.world(end, l);
    }

    /** Whether an end can be tied to: the ground, a knot that exists, or a body in the world. */
    private endOk(end: number): boolean {
        if (end === GROUND) return true;
        const k = knotOf(end);
        return k >= 0 ? this.knotList.has(k) : this.inWorld(end);
    }

    /** Whether a body is in the world (there, and not taken out of it: by the sawmill, a respawn...). */
    private inWorld(id: number): boolean {
        const b = this.pw.bodies.get(id);
        return !!b && b.enabled;
    }

    /**
     * Takes a rope out, with `kind`'s event (none for a cut). A knot it leaves with a single rope
     * lets that one go ('loose'); a knot left with none is gone.
     */
    private remove(id: number, kind: RopeEvent['kind'] | null, at?: Vec3): boolean {
        const r = this.list.get(id);
        if (!r) return false;
        this.list.delete(id);
        if (kind) {
            const p = at ?? { x: 0, y: 0, z: 0 };
            this.snapped.push({ kind, id, owner: r.owner, x: p.x, y: p.y, z: p.z });
        }
        for (const e of [r.a, r.b]) {
            const k = knotOf(e);
            const knot = this.knotList.get(k);
            if (!knot) continue;
            knot.ropes.delete(id);
            if (knot.ropes.size === 1) {
                const [last] = knot.ropes;
                // the loose end falls: an event only if this one parted on its own
                this.remove(last, kind ? 'loose' : null, knot.p);
            }
            if (knot.ropes.size === 0) this.knotList.delete(k);
        }
        return true;
    }

    /**
     * Drops ropes tied to a body that has left the world (gone, or disabled: the sawmill taking a
     * hooked log, a piece put away), with a 'loose' event where it was tied.
     */
    private prune(): void {
        for (const r of [...this.list.values()]) {
            if (!this.list.has(r.id)) continue;
            const okA = r.a === GROUND || knotOf(r.a) >= 0 || this.inWorld(r.a);
            const okB = r.b === GROUND || knotOf(r.b) >= 0 || this.inWorld(r.b);
            if (okA && okB) continue;
            this.remove(r.id, 'loose', r.b === GROUND ? r.lb : undefined);
        }
        this.pruneLoose();
    }

    /**
     * Takes out knot groups with nothing left to hang from: no rope of theirs ends on the ground or
     * a body (cut free on both sides, a braced group would fall for ever, still on the wire and
     * counted against the caps). Each of its ropes comes loose, from where its first knot was.
     */
    private pruneLoose(): void {
        const done = new Set<number>();
        for (const k of [...this.knotList.keys()]) {
            if (done.has(k) || !this.knotList.has(k)) continue;
            const g = this.group(k);
            const ids = new Set<number>();
            let held = false;
            for (const j of g) {
                done.add(j);
                for (const id of this.knotList.get(j)!.ropes) {
                    ids.add(id);
                    const r = this.list.get(id)!;
                    if (knotOf(r.a) < 0 || knotOf(r.b) < 0) held = true;
                }
            }
            if (held) continue;
            const at = { ...this.knotList.get(k)!.p };
            for (const id of ids) this.remove(id, 'loose', at);
        }
    }

    /**
     * A knot left non-finite (a degenerate step) starts again where its ropes' other ends are, on
     * average (the finite ones; the world's origin if none is), and the next solve settles it.
     */
    private healKnots(): void {
        const finite = (p: Vec3) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
        for (const knot of this.knotList.values()) {
            if (finite(knot.p)) continue;
            const sum = { x: 0, y: 0, z: 0 };
            let n = 0;
            for (const id of knot.ropes) {
                const r = this.list.get(id)!;
                const [e, l] = r.a === knotEnd(knot.id) ? [r.b, r.lb] : [r.a, r.la];
                const q = this.endAt(e, l);
                if (!finite(q)) continue;
                sum.x += q.x;
                sum.y += q.y;
                sum.z += q.z;
                n++;
            }
            knot.p = n > 0 ? { x: sum.x / n, y: sum.y / n, z: sum.z / n } : { x: 0, y: 0, z: 0 };
        }
    }

    /** The knots joined to knot `k` by ropes between knots (k first). */
    private group(k: number): number[] {
        const seen = new Set([k]);
        const out = [k];
        for (let i = 0; i < out.length; i++) {
            for (const id of this.knotList.get(out[i])!.ropes) {
                const r = this.list.get(id)!;
                for (const e of [r.a, r.b]) {
                    const j = knotOf(e);
                    if (j >= 0 && !seen.has(j)) {
                        seen.add(j);
                        out.push(j);
                    }
                }
            }
        }
        return out;
    }

    /** Before each physics step: knots settle, every taut rope pulls its ends together; past its strength it snaps. */
    private pull(): void {
        this.knotIterations = 0;
        if (this.list.size === 0) return;
        this.prune();
        this.healKnots();
        const dt = SIM_DT;
        // ropes on each body, of every owner: they share its stiffness limit
        const onBody = new Map<number, number>();
        for (const r of this.list.values())
            for (const e of [r.a, r.b]) if (e >= 0) onBody.set(e, (onBody.get(e) ?? 0) + 1);
        // each rope's spring for this step (its direction from where the knots were last step)
        const springs = new Map<number, Spring>();
        for (const r of this.list.values()) springs.set(r.id, this.spring(r, onBody, dt));
        this.solveKnots(springs);
        for (const r of [...this.list.values()]) {
            if (!this.list.has(r.id)) continue;
            const sp = springs.get(r.id)!;
            const [p, q] = this.ends(r);
            const dx = q.x - p.x;
            const dy = q.y - p.y;
            const dz = q.z - p.z;
            const d = Math.hypot(dx, dy, dz);
            const stretch = d - r.length;
            const prev = r.stretch;
            r.stretch = Math.max(0, stretch);
            if (stretch <= 0 || d < 1e-6 || sp.k <= 0) {
                r.tension = 0;
                continue;
            }
            const n = { x: dx / d, y: dy / d, z: dz / d };
            // how fast it is stretching, over the last step (not the ends' velocities now: those
            // hold the step's gravity, which this pull is about to take out, and damped it read as
            // stretching: a hanging block sat 12 % short of its stretch)
            const rate = (r.stretch - prev) / dt;
            const T = Math.max(0, sp.k * stretch + sp.c * rate);
            r.tension = T;
            if (T > ROPE.strength) {
                this.remove(r.id, 'snap', { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 });
                continue;
            }
            const A = r.a >= 0 ? this.pw.bodies.get(r.a)! : null;
            const B = r.b >= 0 ? this.pw.bodies.get(r.b)! : null;
            const pushA = A && A.kind === 'dynamic';
            const pushB = B && B.kind === 'dynamic';
            // (an impulse on a sleeping body is lost: pieces spawn asleep, and a still one sleeps)
            if (pushA && A.body.isSleeping()) A.body.wakeUp();
            if (pushB && B.body.isSleeping()) B.body.wakeUp();
            const j = T * dt;
            if (pushA) A.body.applyImpulseAtPoint({ x: n.x * j, y: n.y * j, z: n.z * j }, p, true);
            if (pushB) B.body.applyImpulseAtPoint({ x: -n.x * j, y: -n.y * j, z: -n.z * j }, q, true);
        }
    }

    /**
     * A rope's spring this step: k = EA / L, held to what the step can follow for the masses it moves
     * at its ends (along it, a body's turn included), each body's share split among its ropes:
     * k <= (ring / dt)^2 / (n_a / m_a + n_b / m_b). A knot or the ground moves nothing. Damping is
     * a share of critical for those masses (none between knots: they have no mass to ring).
     */
    private spring(r: Rope, onBody: Map<number, number>, dt: number): Spring {
        const [p, q] = this.ends(r);
        const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
        const n = d > 1e-6 ? { x: (q.x - p.x) / d, y: (q.y - p.y) / d, z: (q.z - p.z) / d } : { x: 0, y: 1, z: 0 };
        const inv = (end: number, at: Vec3) => {
            if (end < 0) return 0;
            const b = this.pw.bodies.get(end)!;
            return b.kind === 'dynamic' ? invMassAt(b.body, at, n) : 0;
        };
        const invA = inv(r.a, p);
        const invB = inv(r.b, q);
        const kEA = ROPE.EA / r.length;
        const knotted = knotOf(r.a) >= 0 || knotOf(r.b) >= 0;
        if (invA + invB <= 0) return { k: knotted ? kEA : 0, c: 0 };
        const shared = invA * (onBody.get(r.a) ?? 1) + invB * (onBody.get(r.b) ?? 1);
        const k = Math.min(kEA, (ROPE.ring / dt) ** 2 / shared);
        const m = 1 / (invA + invB);
        return { k, c: 2 * ROPE.damping * Math.sqrt(k * m) };
    }

    /**
     * Settles every knot to static equilibrium: the ropes' springs (as they will pull this step) and
     * the ropes' weight lumped at the knots (settleKnots). Returns the Newton iterations it took.
     */
    private solveKnots(springs: Map<number, Spring>): void {
        if (this.knotList.size === 0) return;
        const pos = new Map<number, Vec3>();
        for (const k of this.knotList.values()) pos.set(k.id, k.p);
        const segs: KnotSeg[] = [];
        for (const r of this.list.values()) {
            const ka = knotOf(r.a);
            const kb = knotOf(r.b);
            if (ka < 0 && kb < 0) continue;
            segs.push({
                ka,
                kb,
                pa: ka >= 0 ? null : this.endAt(r.a, r.la),
                pb: kb >= 0 ? null : this.endAt(r.b, r.lb),
                length: r.length,
                k: springs.get(r.id)!.k
            });
        }
        this.knotIterations += settleKnots(pos, segs);
        this.healKnots();
    }

    private world(id: number, l: Vec3): Vec3 {
        const b = this.pw.bodies.get(id)!.body;
        const t = b.translation();
        const q = b.rotation();
        // v' = v + 2 w (u x v) + 2 u x (u x v)
        const cx = q.y * l.z - q.z * l.y;
        const cy = q.z * l.x - q.x * l.z;
        const cz = q.x * l.y - q.y * l.x;
        return {
            x: t.x + l.x + 2 * (q.w * cx + (q.y * cz - q.z * cy)),
            y: t.y + l.y + 2 * (q.w * cy + (q.z * cx - q.x * cz)),
            z: t.z + l.z + 2 * (q.w * cz + (q.x * cy - q.y * cx))
        };
    }
}

interface Spring {
    /** Stiffness this step (N/m; 0: it pulls nothing). */
    k: number;
    /** Damping (N s/m). */
    c: number;
}

/** A knot is settled when no force on it is out of balance by more than this (N). */
const KNOT_TOLERANCE = 0.5;
/** Most a knot moves in one Newton iteration (m): a slack knot falls toward its ropes' reach. */
const KNOT_STEP = 0.25;

/** A rope as the knot solve sees it: each end a knot (ka, kb >= 0) or a fixed point (pa, pb). */
export interface KnotSeg {
    ka: number;
    kb: number;
    pa: Vec3 | null;
    pb: Vec3 | null;
    /** Unstretched length (m). */
    length: number;
    /** Stiffness (N/m; 0 pulls nothing). */
    k: number;
}

/**
 * Settles knots (`pos`: knot id -> where it is, moved in place) to static equilibrium under taut
 * ropes' springs and the ropes' own weight lumped at the knots: Newton on each group of knots
 * joined by ropes, from where they are (a warm start: settled, it takes none). The host runs it on
 * its ropes before each step; a guest on the ropes it was sent, to draw them. Returns the
 * iterations taken.
 */
export function settleKnots(pos: Map<number, Vec3>, segs: readonly KnotSeg[]): number {
    // groups: knots joined by ropes between knots
    const parent = new Map<number, number>();
    const find = (k: number): number => {
        let r = k;
        while (parent.get(r) !== r) r = parent.get(r)!;
        parent.set(k, r);
        return r;
    };
    for (const k of pos.keys()) parent.set(k, k);
    for (const s of segs)
        if (s.ka >= 0 && s.kb >= 0 && pos.has(s.ka) && pos.has(s.kb)) parent.set(find(s.ka), find(s.kb));
    const groups = new Map<number, number[]>();
    for (const k of pos.keys()) {
        const r = find(k);
        const g = groups.get(r);
        if (g) g.push(k);
        else groups.set(r, [k]);
    }
    const byGroup = new Map<number, KnotSeg[]>();
    for (const s of segs) {
        const k = s.ka >= 0 && pos.has(s.ka) ? s.ka : s.kb >= 0 && pos.has(s.kb) ? s.kb : -1;
        if (k < 0) continue;
        const r = find(k);
        const l = byGroup.get(r);
        if (l) l.push(s);
        else byGroup.set(r, [s]);
    }
    let iterations = 0;
    for (const [r, g] of groups) iterations += settleGroup(pos, g, byGroup.get(r) ?? []);
    return iterations;
}

function settleGroup(pos: Map<number, Vec3>, g: number[], segs: readonly KnotSeg[]): number {
    const n = g.length;
    const N = 3 * n;
    const index = new Map(g.map((k, i) => [k, i]));
    const weight = new Float64Array(n);
    for (const s of segs) {
        const w = 0.5 * s.length * ROPE.linearMass * GRAVITY;
        const ia = index.get(s.ka);
        const ib = index.get(s.kb);
        if (ia !== undefined) weight[ia] += w;
        if (ib !== undefined) weight[ib] += w;
    }
    const J = new Float64Array(N * N);
    const f = new Float64Array(N);
    const K = new Float64Array(9);
    let iterations = 0;
    for (let it = 0; it < 12; it++) {
        J.fill(0);
        f.fill(0);
        for (let i = 0; i < n; i++) {
            f[3 * i + 1] = -weight[i];
            // a little stiffness everywhere: a knot all of whose ropes are slack still moves
            // (toward where its weight takes it) instead of the system going singular
            for (let c = 0; c < 3; c++) J[(3 * i + c) * N + 3 * i + c] = 1;
        }
        for (const s of segs) {
            const ia = index.get(s.ka) ?? -1;
            const ib = index.get(s.kb) ?? -1;
            const p = s.pa ?? pos.get(s.ka);
            const q = s.pb ?? pos.get(s.kb);
            if (!p || !q) continue;
            const dx = q.x - p.x;
            const dy = q.y - p.y;
            const dz = q.z - p.z;
            const d = Math.hypot(dx, dy, dz);
            if (d <= s.length || d < 1e-9 || s.k <= 0) continue;
            const T = s.k * (d - s.length);
            const u = [dx / d, dy / d, dz / d];
            const a = s.k * (1 - s.length / d);
            const b = (s.k * s.length) / d;
            for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) K[x * 3 + y] = (x === y ? a : 0) + b * u[x] * u[y];
            for (let x = 0; x < 3; x++) {
                if (ia >= 0) f[3 * ia + x] += T * u[x];
                if (ib >= 0) f[3 * ib + x] -= T * u[x];
                for (let y = 0; y < 3; y++) {
                    const kv = K[x * 3 + y];
                    if (ia >= 0) J[(3 * ia + x) * N + 3 * ia + y] += kv;
                    if (ib >= 0) J[(3 * ib + x) * N + 3 * ib + y] += kv;
                    if (ia >= 0 && ib >= 0) {
                        J[(3 * ia + x) * N + 3 * ib + y] -= kv;
                        J[(3 * ib + x) * N + 3 * ia + y] -= kv;
                    }
                }
            }
        }
        let worst = 0;
        for (let i = 0; i < N; i++) worst = Math.max(worst, Math.abs(f[i]));
        if (worst < KNOT_TOLERANCE) break;
        iterations++;
        const dx = solveDense(J, f, N);
        let most = 0;
        for (let i = 0; i < n; i++) most = Math.max(most, Math.hypot(dx[3 * i], dx[3 * i + 1], dx[3 * i + 2]));
        const sc = most > KNOT_STEP ? KNOT_STEP / most : 1;
        for (let i = 0; i < n; i++) {
            const p = pos.get(g[i])!;
            p.x += dx[3 * i] * sc;
            p.y += dx[3 * i + 1] * sc;
            p.z += dx[3 * i + 2] * sc;
        }
    }
    return iterations;
}

/** Solves J x = f (J is N x N, row-major; Gaussian elimination with partial pivoting). */
function solveDense(J: Float64Array, f: Float64Array, N: number): Float64Array {
    const M = Float64Array.from(J);
    const x = Float64Array.from(f);
    for (let c = 0; c < N; c++) {
        let piv = c;
        for (let r = c + 1; r < N; r++) if (Math.abs(M[r * N + c]) > Math.abs(M[piv * N + c])) piv = r;
        if (piv !== c) {
            for (let k = 0; k < N; k++) {
                const t = M[c * N + k];
                M[c * N + k] = M[piv * N + k];
                M[piv * N + k] = t;
            }
            const t = x[c];
            x[c] = x[piv];
            x[piv] = t;
        }
        const d = M[c * N + c];
        if (Math.abs(d) < 1e-12) continue;
        for (let r = c + 1; r < N; r++) {
            const m = M[r * N + c] / d;
            if (m === 0) continue;
            for (let k = c; k < N; k++) M[r * N + k] -= m * M[c * N + k];
            x[r] -= m * x[c];
        }
    }
    for (let c = N - 1; c >= 0; c--) {
        let s = x[c];
        for (let k = c + 1; k < N; k++) s -= M[c * N + k] * x[k];
        const d = M[c * N + c];
        x[c] = Math.abs(d) < 1e-12 ? 0 : s / d;
    }
    return x;
}

/** 1 / (the mass a push along n at p moves): 1/m + (r x n) . I^-1 (r x n). */
function invMassAt(b: RAPIER.RigidBody, p: Vec3, n: Vec3): number {
    const m = b.mass();
    if (!(m > 0)) return 0;
    const c = b.worldCom();
    const rx = p.x - c.x;
    const ry = p.y - c.y;
    const rz = p.z - c.z;
    const ux = ry * n.z - rz * n.y;
    const uy = rz * n.x - rx * n.z;
    const uz = rx * n.y - ry * n.x;
    const u2 = ux * ux + uy * uy + uz * uz;
    if (u2 < 1e-12) return 1 / m;
    // inertia about the axis r x n: u.I.u / |u|^2; its share of the push is |u|^2 / I_u
    const I = b.effectiveAngularInertia();
    const Iu =
        (ux * (I.m11 * ux + I.m12 * uy + I.m13 * uz) +
            uy * (I.m12 * ux + I.m22 * uy + I.m23 * uz) +
            uz * (I.m13 * ux + I.m23 * uy + I.m33 * uz)) /
        u2;
    return 1 / m + (Iu > 0 ? u2 / Iu : 0);
}
