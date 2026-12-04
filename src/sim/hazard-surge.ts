/**
 * Hazard (Epic 9, #88): the gorge surge. The works' outfall, the waterfall in the gorge's far wall,
 * surges: a burst of water runs down the gorge's channel past the crossing and takes whatever loose
 * timber lies over it.
 *
 * - **Trigger:** a piece resting unheld over the gap at deck height (`SurgeSpec.span`) for
 *   SURGE.restS, then a seeded SURGE.delayS (+ up to delayJitterS). Through the director's budget
 *   (one hazard at a time, the quiet start and spells, the weather), SURGE.max a run, a cooldown
 *   between; not once the bucket is over.
 * - **Tell (SURGE.tellS):** a rumble from the outfall and its spray building (guests: the phase in
 *   the hazard state), and a toast.
 * - **The surge (SURGE.pushS):** every unheld dynamic piece with any of it inside the channel
 *   (`zone`, below `top`) is pushed downstream and borne up, at each of its sample points
 *   inside, SURGE.accel and SURGE.lift per kilogram: more than a loose beam's friction holds. Nailed
 *   pieces take the same push; their nails hold it (a nail's force stays far under its break,
 *   measured in tests/unit/gorge-surge.test.ts). A loose piece jammed between nailed work is held
 *   by it (the #88 ruling: nails hold first). The beavers and the bucket are not pushed (nor is
 *   anything held).
 * - **Washup:** when it has gone, timber it took into the gorge is left on the near bank downstream
 *   (`washup`, in order), a nailed group together as it lies, so a surge costs time, never the run.
 *
 * Host only, like the rest of the director: guests get its phase in the hazard state.
 */

import { SIM_HZ } from './clock.ts';
import type { PhysicsWorld } from './physics/world.ts';

export interface SurgeSpec {
    /** Over the gap at deck height, where a resting piece sets the surge off (world x, z, and y). */
    span: (x: number, y: number, z: number) => boolean;
    /** Inside the gorge's channel, where the surge runs (world x, z). */
    zone: (x: number, z: number) => boolean;
    /** The surge's top (m): deck height and a little over. */
    top: number;
    /** Downstream (unit, world XZ). */
    dir: { x: number; z: number };
    /** Below this (m), a piece is down in the gorge: washed up when the surge has gone. */
    downY: number;
    /** Where timber the surge took is left (in order). */
    washup: { x: number; y: number; z: number }[];
    /** Where its spray shows (drawn only): the outfall's mouth, and over the crossing. */
    fx?: { outfall: { x: number; y: number; z: number }; crossing: { x: number; y: number; z: number } };
    /** The far side's line: the bucket past it (its `over` test) means the crossing is done with. */
    over: (x: number, z: number) => boolean;
}

/** Timings (s) and the push. */
export const SURGE = {
    /** A piece resting over the gap this long sets it off. */
    restS: 3,
    delayS: 3,
    /** Up to this much more delay, from the game's seed. */
    delayJitterS: 2,
    tellS: 8,
    /** The push comes in and goes over this long, at each end of pushS. */
    rampS: 0.5,
    pushS: 4,
    /** After the push, the water drains away before the washup. */
    recedeS: 3,
    cooldownS: 75,
    max: 2,
    /**
     * The push downstream and the lift (m/s^2 on each kilogram inside). The lift (the water bearing
     * timber up) leaves a beam's friction (0.75) holding 0.75 x (9.81 - 6.5) = 2.5 m/s^2, so a loose
     * one slides at 2.5 more and is gone well within the push: 180 N downstream on a 36 kg beam, far
     * under one nail's 4 kN. Measured at the gorge (tests/unit/gorge-surge.test.ts), the nailed
     * cantilevers' nails peak at 0.22 of their break with 3 nails each, 0.38 with 2.
     * A loose beam jammed between nailed work (the pier beam between two nailed cantilevers' tips)
     * is held by them: the #88 ruling, nails hold first. Pushing harder to free it costs the nails:
     * at 9, 3-nail cantilevers peak at 0.35 and 2-nail ones at 1.02; at 12, 2-nail ones free it at
     * 1.29; at 15, 3-nail ones free it at 0.84, and 2-nail ones break and are swept away.
     */
    accel: 5,
    lift: 6.5,
    /** Sample points along a piece's longest side (each takes its share of the mass). */
    samples: 8,
    /** Resting: slower than this (m/s). */
    restSpeed: 0.3
} as const;

export const SURGE_PHASE = { idle: 0, tell: 1, active: 2, recede: 3 } as const;

const S = (s: number) => Math.round(s * SIM_HZ);
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export interface SurgeContext {
    tick: number;
    physics: PhysicsWorld;
    bucketId: number;
    bucketPos: { x: number; y: number; z: number };
    say: (text: string) => void;
    outcome: (what: string) => void;
    /** The game's seed (the delay varies with it). */
    seed: number;
    /** Entity names (the washup toast). */
    nameOf: (id: number) => string;
    /**
     * The pieces nailed together with `id` (itself included), and whether any of them is nailed to
     * the ground: a nailed group is washed up together, as it lies (default: alone, not anchored).
     */
    group?: (id: number) => { ids: number[]; anchored: boolean };
}

export const SURGE_TELL_TEXT =
    '🌊 A rumble from the works’ outfall: the gorge is about to surge. Nail the timber down, or get it off the gap!';
export const SURGE_ACTIVE_TEXT = 'The outfall surges! Loose timber over the gorge is swept downstream.';

export class SurgeHazard {
    phase: number = SURGE_PHASE.idle;
    /** Ticks into this surge (from the tell). */
    t = 0;
    count = 0;
    /** Telemetry: pieces it washed up, all runs. */
    moved = 0;
    private ended = -1e9;
    private pending = -1;
    private restTicks = 0;
    private readonly touched = new Set<number>();

    readonly spec: SurgeSpec;

    constructor(spec: SurgeSpec) {
        this.spec = spec;
    }

    reset(): void {
        this.phase = SURGE_PHASE.idle;
        this.t = this.count = this.moved = this.restTicks = 0;
        this.ended = -1e9;
        this.pending = -1;
        this.touched.clear();
    }

    /** Telling or running (or about to). */
    get busy(): boolean {
        return this.phase !== SURGE_PHASE.idle || this.pending >= 0;
    }

    /** 0..1: the push's strength now. */
    get strength(): number {
        if (this.phase !== SURGE_PHASE.active) return 0;
        const into = this.t - S(SURGE.tellS);
        const ramp = S(SURGE.rampS);
        return smooth(Math.min(into / ramp, (S(SURGE.pushS) - into) / ramp));
    }

    /** How many unheld pieces rest over the gap now. */
    resting(pw: PhysicsWorld, bucketId: number): number {
        let n = 0;
        for (const pb of pw.bodies.values()) {
            if (pb.kind !== 'dynamic' || !pb.enabled || !pb.grabbable || pb.id === bucketId) continue;
            const p = pb.body.translation();
            if (!this.spec.span(p.x, p.y, p.z)) continue;
            const v = pb.body.linvel();
            if (Math.hypot(v.x, v.y, v.z) > SURGE.restSpeed || pw.holders(pb.id) > 0) continue;
            n++;
        }
        return n;
    }

    step(c: SurgeContext, canStart: boolean): void {
        const pw = c.physics;
        if (this.phase === SURGE_PHASE.idle && this.pending < 0) {
            this.restTicks = this.resting(pw, c.bucketId) > 0 ? this.restTicks + 1 : 0;
            if (
                this.restTicks >= S(SURGE.restS) &&
                this.count < SURGE.max &&
                c.tick - this.ended >= S(SURGE.cooldownS) &&
                !this.spec.over(c.bucketPos.x, c.bucketPos.z) &&
                canStart
            ) {
                this.pending = c.tick + S(SURGE.delayS + SURGE.delayJitterS * rand(c.seed, 301 + this.count));
                this.restTicks = 0;
            }
        }
        if (this.pending >= 0 && c.tick >= this.pending) {
            this.pending = -1;
            this.phase = SURGE_PHASE.tell;
            this.t = 0;
            this.count++;
            this.touched.clear();
            c.say(SURGE_TELL_TEXT);
        }
        if (this.phase === SURGE_PHASE.idle) return;
        this.t++;
        const tell = S(SURGE.tellS);
        const push = S(SURGE.pushS);
        const recede = S(SURGE.recedeS);
        if (this.t >= tell && this.phase === SURGE_PHASE.tell) {
            this.phase = SURGE_PHASE.active;
            c.say(SURGE_ACTIVE_TEXT);
        }
        if (this.t >= tell + push && this.phase === SURGE_PHASE.active) this.phase = SURGE_PHASE.recede;
        if (this.phase === SURGE_PHASE.active) this.push(pw, c.bucketId);
        if (this.t >= tell + push + recede) {
            this.phase = SURGE_PHASE.idle;
            this.ended = c.tick;
            this.washUp(c);
        }
    }

    /** The push: each unheld piece's sample points inside the channel, below the surge's top. */
    private push(pw: PhysicsWorld, bucketId: number): void {
        const k = this.strength;
        if (k <= 0) return;
        const { zone, top, dir } = this.spec;
        const dt = 1 / SIM_HZ;
        for (const pb of pw.bodies.values()) {
            const s = pb.shape;
            if (pb.kind !== 'dynamic' || !pb.enabled || !s || pb.id === bucketId || pw.holders(pb.id) > 0) continue;
            const b = pb.body;
            const t = b.translation();
            if (t.y - 4 > top) continue;
            // sample points along the piece's longest side
            const ext =
                s.type === 'box'
                    ? { x: s.hx, y: s.hy, z: s.hz }
                    : s.type === 'cylinder'
                      ? s.axis === 'x'
                          ? { x: s.half, y: s.r, z: s.r }
                          : s.axis === 'y'
                            ? { x: s.r, y: s.half, z: s.r }
                            : { x: s.r, y: s.r, z: s.half }
                      : { x: 0.3, y: 0.3, z: 0.3 };
            const long = Math.max(ext.x, ext.y, ext.z);
            const ax = { x: long === ext.x ? 1 : 0, y: long === ext.y && long !== ext.x ? 1 : 0, z: 0 };
            if (!ax.x && !ax.y) ax.z = 1;
            const q = b.rotation();
            const a = rotate(q, ax.x, ax.y, ax.z);
            const n = SURGE.samples;
            const share = (b.mass() * k * dt) / n;
            let any = false;
            for (let i = 0; i < n; i++) {
                const f = ((i + 0.5) / n) * 2 - 1;
                const px = t.x + a.x * long * f;
                const py = t.y + a.y * long * f;
                const pz = t.z + a.z * long * f;
                if (py > top || !zone(px, pz)) continue;
                b.applyImpulseAtPoint(
                    { x: dir.x * SURGE.accel * share, y: SURGE.lift * share, z: dir.z * SURGE.accel * share },
                    { x: px, y: py, z: pz },
                    true
                );
                any = true;
            }
            if (any) this.touched.add(pb.id);
        }
    }

    /**
     * It has gone: timber it took down into the gorge is left on the near bank downstream, a nailed
     * group together as it lies (moved, not turned: its nails stay as they were).
     */
    private washUp(c: SurgeContext): void {
        const pw = c.physics;
        const names: string[] = [];
        const done = new Set<number>();
        let n = 0;
        for (const id of [...this.touched].sort((x, y) => x - y)) {
            if (done.has(id)) continue;
            const g = c.group?.(id) ?? { ids: [id], anchored: false };
            for (const m of g.ids) done.add(m);
            const bodies = g.ids.map((m) => pw.bodies.get(m)).filter((b) => b !== undefined);
            if (g.anchored || bodies.length === 0 || bodies.some((b) => pw.holders(b.id) > 0)) continue;
            // down in the gorge: all of it below the line
            if (bodies.some((b) => b.body.translation().y > this.spec.downY)) continue;
            const spot = this.spec.washup[n % this.spec.washup.length];
            const layer = Math.floor(n / this.spec.washup.length);
            n++;
            const lead = bodies[0].body.translation();
            const low = Math.min(...bodies.map((b) => b.body.translation().y));
            const dx = spot.x - lead.x;
            const dy = spot.y + 0.25 * layer - low;
            const dz = spot.z - lead.z;
            if (bodies.length === 1) {
                const p = bodies[0].body.translation();
                pw.place(bodies[0].id, { p: { x: p.x + dx, y: p.y + dy, z: p.z + dz }, q: { ...bodies[0].spawn.q } });
            } else
                // a nailed group: shifted as it lies (place() unfastens what it moves; these stay nailed)
                for (const b of bodies) {
                    const p = b.body.translation();
                    b.body.setTranslation({ x: p.x + dx, y: p.y + dy, z: p.z + dz }, true);
                    b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
                    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
                }
            names.push(bodies.length === 1 ? c.nameOf(bodies[0].id) : `${bodies.length} nailed pieces`);
        }
        this.touched.clear();
        this.moved += n;
        if (n > 0) {
            const what = n === 1 ? `the ${names[0]}` : `${n} lots of timber`;
            c.say(`The surge left ${what} on the near bank, downstream of the crossing.`);
            c.outcome(`washed up ${n}`);
        } else c.outcome('held');
    }
}

/** v by q. */
function rotate(
    q: { x: number; y: number; z: number; w: number },
    x: number,
    y: number,
    z: number
): { x: number; y: number; z: number } {
    const cx = q.y * z - q.z * y;
    const cy = q.z * x - q.x * z;
    const cz = q.x * y - q.y * x;
    return {
        x: x + 2 * (q.w * cx + (q.y * cz - q.z * cy)),
        y: y + 2 * (q.w * cy + (q.z * cx - q.x * cz)),
        z: z + 2 * (q.w * cz + (q.x * cy - q.y * cx))
    };
}

/** Seeded 0..1 (deterministic). */
function rand(seed: number, n: number): number {
    let x = (seed * 374761393 + n * 668265263) >>> 0;
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
    return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}
