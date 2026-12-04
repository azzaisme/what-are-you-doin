/** The Valley's works (Epic 9, #86) by input: players as scripts of per-tick commands, and the winch route's steps. Shared by works-winch.test and the release playthrough. */
import { expect } from 'vitest';

import { SKID_HALF } from '../../src/assets/props.ts';
import {
    CHECKPOINTS,
    ROUTE_YAW,
    VALLEY_STAGES,
    WALL,
    WORKS_HOOK_REST,
    WORKS_SKID,
    WORKS_STEPS,
    WORKS_STEPS_T,
    WORKS_WINCH,
    routeT,
    routeToWorld,
    routeU
} from '../../src/levels/valley.ts';
import { ACTION_DROP, neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT } from '../../src/sim/lab-sim.ts';
import type { LabSim } from '../../src/sim/lab-sim.ts';
import { drumHeightOf } from '../../src/sim/winch.ts';
import type { Winch } from '../../src/sim/winch.ts';
import { quatRotate, vec3 } from '../../src/voxels/math.ts';

/** The lane the skid lies in and the ramp stands in (across the road). */
export const LANE = WORKS_SKID.t;
/** The view's pitch carrying the bucket up the ramp: a little up the slope (rad). */
export const RAMP_PITCH = 0.4;
/** ...and the pace up it, and carrying it on the level (0-1 of a walk): steady, so it keeps its water. */
export const RAMP_SPEED = 0.7;
export const CARRY_SPEED = 0.7;

export const drum = () => ({ x: WORKS_WINCH.x, y: WORKS_WINCH.y + drumHeightOf(WORKS_WINCH), z: WORKS_WINCH.z });

export const skidOf = (s: LabSim) => s.entities.find((e) => e.name === 'skid')!;
export const worksWinch = (s: LabSim): Winch => s.winches.find((w) => w.spot === WORKS_WINCH)!;

/** The skid's wall-side end (world): its middle at the end. */
export function skidEnd(s: LabSim): { x: number; y: number; z: number } {
    const k = skidOf(s);
    const o = quatRotate(k.pose.q, SKID_HALF.x, 0, 0, vec3());
    return { x: k.pose.p.x + o.x, y: k.pose.p.y + o.y, z: k.pose.p.z + o.z };
}

// ---- players by input: scripts of per-tick commands, so two beavers can act in the same ticks

/** A script: the commands one player gives, tick by tick; it may return a result. */
export type Script<T = void> = Generator<PlayerCommand, T, void>;
/** Steps the world one tick with each player's command (default: the sim itself, slots 0 and 1). */
export type Stepper = (cs: PlayerCommand[]) => void;

/** One player's view and input (a script's state: where it looks). */
export class Actor {
    yaw: number;
    pitch = 0;
    private n = 1;
    constructor(
        readonly s: LabSim,
        readonly slot = 0
    ) {
        this.yaw = s.players[slot].yaw;
    }
    get p() {
        return this.s.players[this.slot];
    }
    /** This tick's command: the actor's view, and what it does. */
    cmd(c: Partial<PlayerCommand> = {}): PlayerCommand {
        return { ...neutralCommand(this.n++, this.yaw, this.pitch), ...c };
    }
    *step(c: Partial<PlayerCommand> = {}, k = 1): Script {
        for (let i = 0; i < k; i++) yield this.cmd(c);
    }
    /** Turns to look at a point over `ticks` (smoothly, as a mouse would). */
    *lookAt(x: number, y: number, z: number, ticks = 20): Script {
        const p = this.p;
        const yaw = Math.atan2(-(x - p.x), -(z - p.z));
        const pitch = Math.atan2(y - (p.y + EYE_HEIGHT), Math.hypot(x - p.x, z - p.z));
        let d = yaw - this.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const y0 = this.yaw;
        const p0 = this.pitch;
        for (let i = 1; i <= ticks; i++) {
            this.yaw = y0 + (d * i) / ticks;
            this.pitch = p0 + ((pitch - p0) * i) / ticks;
            yield this.cmd();
        }
    }
    /** Walks to (x, z) at `speed` (0-1 of a walk), turning as it goes; whether it got within `near`. */
    *walkTo(x: number, z: number, near = 0.3, maxTicks = 3000, speed = 1): Script<boolean> {
        for (let i = 0; i < maxTicks; i++) {
            const p = this.p;
            const dx = x - p.x;
            const dz = z - p.z;
            const dist = Math.hypot(dx, dz);
            if (dist < near) break;
            let d = Math.atan2(-dx, -dz) - this.yaw;
            d = Math.atan2(Math.sin(d), Math.cos(d));
            // turn at most ~3 rad/s, and walk only once roughly facing the way
            this.yaw += Math.max(-0.05, Math.min(0.05, d));
            yield this.cmd({ moveZ: Math.abs(d) < 0.6 ? Math.min(speed, dist) : 0 });
        }
        yield* this.step({}, 30);
        return Math.hypot(x - this.p.x, z - this.p.z) < near + 0.1;
    }
    /** Looks at the bucket and grabs it; whether it is now held. */
    *grabBucket(): Script<boolean> {
        const b = this.s.bucket.pose.p;
        yield* this.lookAt(b.x, b.y + 0.2, b.z);
        yield* this.step({ grab: true });
        yield* this.step({}, 5);
        return this.s.physics.heldIdOf(this.slot) === this.s.bucket.id;
    }
}

/** Runs scripts side by side, a tick at a time (a finished script's player stands still), until all end. */
export function play(actors: Actor[], scripts: (Script<unknown> | null)[], stepper?: Stepper, max = 30_000): void {
    const s = actors[0].s;
    const step: Stepper = stepper ?? ((cs) => s.step(cs[0], cs[1]));
    const live = [...scripts];
    for (let t = 0; t < max && live.some((g) => g !== null); t++) {
        const cs = actors.map((a, i) => {
            const g = live[i];
            if (!g) return a.cmd();
            const r = g.next();
            if (r.done) {
                live[i] = null;
                return a.cmd();
            }
            return r.value;
        });
        step(cs);
    }
    expect(
        live.every((g) => g === null),
        'every script ended'
    ).toBe(true);
}

/** Runs one player's script (any others standing still) and returns its result. */
export function act<T>(a: Actor, g: Script<T>, others: Actor[] = [], stepper?: Stepper): T {
    const s = a.s;
    const all = [a, ...others].sort((x, y) => x.slot - y.slot);
    const step: Stepper = stepper ?? ((cs) => s.step(cs[0], cs[1]));
    for (let t = 0; t < 30_000; t++) {
        const r = g.next();
        if (r.done) return r.value;
        step(all.map((x) => (x === a ? r.value : x.cmd())));
    }
    throw new Error('script ran on');
}

/** Set-up: puts a player at a route-frame spot, facing up the road; it stands there half a second. */
export function* standAt(a: Actor, u: number, t: number): Script {
    const w = routeToWorld(u, t);
    a.s.placePlayer(w.x, w.z, ROUTE_YAW, a.slot);
    a.yaw = ROUTE_YAW;
    a.pitch = 0;
    yield* a.step({}, 30);
}

/** The operator's steps' lane (across the road). */
export const STEPS_T = WORKS_STEPS_T;

/** By input: up the hoist operator's iron steps, a hop onto each tread, and onto the upper yard. Whether it got up. */
export function* climbSteps(a: Actor): Script<boolean> {
    const foot = routeToWorld(WORKS_STEPS[0].u - 1.2, STEPS_T);
    expect(yield* a.walkTo(foot.x, foot.z, 0.3, 2400, 0.6), 'to the foot of the steps').toBe(true);
    for (const [u, y] of [...WORKS_STEPS.map((k) => [k.u, k.y] as const), [WALL.u + 0.5, WALL.high] as const]) {
        const w = routeToWorld(u, STEPS_T);
        for (
            let i = 0;
            i < 240 && !(a.p.y > y - 0.1 && a.p.grounded && Math.abs(routeU(a.p.x, a.p.z) - u) < 0.3);
            i++
        ) {
            const dx = w.x - a.p.x;
            const dz = w.z - a.p.z;
            a.yaw = Math.atan2(-dx, -dz);
            yield a.cmd({
                moveZ: Math.min(0.6, Math.hypot(dx, dz) * 2),
                jump: a.p.grounded && a.p.y < y - 0.2 && i % 10 === 0
            });
        }
        yield* a.step({}, 20);
    }
    return a.p.y > WALL.high - 0.05;
}

/** By input: up the steps; it must get there. */
export function* climbStair(a: Actor): Script {
    expect(yield* climbSteps(a), 'up the steps onto the wall').toBe(true);
}

/** By input: at the hoist (in front of its frame's posts, under its drum), look at the drum and grab. */
export function* atHoist(a: Actor): Script {
    const st = routeToWorld(WALL.u + 0.85, LANE);
    expect(yield* a.walkTo(st.x, st.z, 0.25, 1200), 'to the hoist').toBe(true);
    const d = drum();
    yield* a.lookAt(d.x, d.y, d.z, 20);
    yield* a.step({ grab: true });
    yield* a.step();
}

/** By input: from the hoist, down the hoisted ramp in its lane (a hop up onto its top end) to the lower yard. */
export function* downRamp(a: Actor): Script {
    for (let n = 0; n < 900 && !(a.p.y < WALL.low + 0.1 && routeU(a.p.x, a.p.z) < WALL.u - 4.5); n++) {
        const t = routeToWorld(Math.min(routeU(a.p.x, a.p.z) - 2, WALL.u - 5), LANE);
        a.yaw = Math.atan2(-(t.x - a.p.x), -(t.z - a.p.z));
        yield a.cmd({ moveZ: 1, jump: a.p.grounded && a.p.y > WALL.high - 0.1 && n % 20 === 0 });
    }
    expect(a.p.y, 'down the ramp').toBeLessThan(WALL.low + 0.1);
}

/** By input: in the lower yard, to the works hook where it lies lowered at the wall's foot, and take it. */
export function* takeHook(a: Actor): Script {
    const r = WORKS_WINCH.hookRest!;
    const by = routeToWorld(WORKS_HOOK_REST.u - 1.0, WORKS_HOOK_REST.t);
    expect(yield* a.walkTo(by.x, by.z, 0.25, 2400), 'to the lowered hook').toBe(true);
    yield* a.lookAt(r.x, r.y, r.z, 20);
    yield* a.step({ grab: true });
    yield* a.step();
    expect(worksWinch(a.s).carrying, 'took the lowered hook').toBe(a.slot);
}

/**
 * By input: carrying the hook, to the skid's wall-side end; look at it (at `along` m out from the
 * skid's middle, towards the wall; default near its end) and grab (the hook goes in).
 */
export function* hookSkid(a: Actor, along = SKID_HALF.x - 0.2): Script {
    const e = skidEnd(a.s);
    // (stood 1.1 m from the point looked at, along the skid's line)
    const by = routeToWorld(routeU(e.x, e.z) + 0.9 - (SKID_HALF.x - 0.2 - along), LANE);
    expect(yield* a.walkTo(by.x, by.z, 0.25, 1200), 'by the skid').toBe(true);
    const k = skidOf(a.s);
    const o = quatRotate(k.pose.q, along, SKID_HALF.y, 0, vec3());
    yield* a.lookAt(k.pose.p.x + o.x, k.pose.p.y + o.y, k.pose.p.z + o.z, 20);
    yield* a.step({ grab: true });
    yield* a.step();
}

/** By input: off the skid's way, out in the lower yard (standing on it as it is hauled, its weight pins it under the lip). */
export function* outOfTheWay(a: Actor): Script {
    const off = routeToWorld(WALL.u - 5, LANE + 2.4);
    expect(yield* a.walkTo(off.x, off.z, 0.3, 900), 'out of the skid’s way').toBe(true);
}

/** By input: at the hoist, grab its crank (it winds on by itself while the beaver stays there). */
export function* startCrank(a: Actor): Script {
    yield* atHoist(a);
    expect(worksWinch(a.s).cranking, 'cranking').toBe(a.slot);
}

/**
 * By input: cranking on until the hoist stops (its rope wound in to its stop: the skid's end just over
 * the lip), then let go of the crank (grab) and let it settle, and lift the pawl (Q): the rope runs free and the skid comes to rest leaning on the wall's coping, a
 * ramp. Ticks cranked.
 */
export function* finishCrank(a: Actor): Script<number> {
    const w = worksWinch(a.s);
    let n = 0;
    for (; n < 60 * 90 && !w.atStop; n++) yield a.cmd();
    const d = drum();
    yield* a.lookAt(d.x, d.y, d.z, 2);
    yield* a.step({ grab: true });
    yield* a.step({}, 20);
    yield* a.step({ action: ACTION_DROP });
    yield* a.step({}, 30);
    expect(w.hooked, 'the pawl lifted: the hook back on the drum').toBe(-1);
    return n;
}

/** By input: crank it up and let it go (startCrank, finishCrank). Ticks cranked. */
export function* crankUp(a: Actor): Script<number> {
    yield* startCrank(a);
    return yield* finishCrank(a);
}

/** By input: with the bucket, to the ramp's foot and up it, onto the upper yard and on past the hoist. */
export function* upRamp(a: Actor): Script {
    // the ramp as it lies: its foot, and its line (level part) up towards the wall
    const k = skidOf(a.s);
    const ax = quatRotate(k.pose.q, 1, 0, 0, vec3());
    const h = Math.hypot(ax.x, ax.z);
    const dir = { x: ax.x / h, z: ax.z / h };
    const lowEnd = { x: k.pose.p.x - ax.x * SKID_HALF.x, z: k.pose.p.z - ax.z * SKID_HALF.x };
    const foot = { x: lowEnd.x - dir.x * 1.0, z: lowEnd.z - dir.z * 1.0 };
    expect(yield* a.walkTo(foot.x, foot.z, 0.25, 1500, CARRY_SPEED), 'to the ramp’s foot').toBe(true);
    // (looking a little up the slope, so the bucket swings clear of the ramp ahead)
    a.pitch = RAMP_PITCH;
    for (let n = 0; n < 900 && !(routeU(a.p.x, a.p.z) > WALL.u + 2.4 && a.p.y > WALL.high - 0.1); n++) {
        // steer at the ramp's top end, then on up the road from there
        const top = skidEnd(a.s);
        const u = routeU(a.p.x, a.p.z);
        const t = u < routeU(top.x, top.z) - 0.3 ? top : routeToWorld(u + 2, routeT(top.x, top.z));
        a.yaw = Math.atan2(-(t.x - a.p.x), -(t.z - a.p.z));
        yield a.cmd({ moveZ: RAMP_SPEED });
    }
    a.pitch = 0;
    expect(a.p.y, 'up the ramp').toBeGreaterThan(WALL.high - 0.1);
}

/** By input: picks up the bucket (a metre short of it, on the side the beaver comes from), then looks ahead. */
export function* pickUp(a: Actor): Script {
    const b = a.s.bucket.pose.p;
    const d = Math.hypot(b.x - a.p.x, b.z - a.p.z);
    const by = { x: b.x - ((b.x - a.p.x) / d) * 1.0, z: b.z - ((b.z - a.p.z) / d) * 1.0 };
    expect(yield* a.walkTo(by.x, by.z, 0.25, 1500), 'by the bucket').toBe(true);
    expect(yield* a.grabBucket(), 'picked up').toBe(true);
    a.pitch = 0;
    yield* a.step({}, 20);
}

/** Where a beaver sets the bucket down to wait while it works the winch: clear of the steps and the skid. */
export const WAIT = { u: WALL.u - 5, t: -0.5 };

/** By input: carries the held bucket to WAIT and sets it down there (then, if `sidestep`, steps aside). */
export function* setAside(a: Actor, sidestep = true): Script {
    const w = routeToWorld(WAIT.u, WAIT.t);
    expect(yield* a.walkTo(w.x, w.z, 0.4, 2400, CARRY_SPEED), 'to set it aside').toBe(true);
    yield* a.step({ grab: true });
    for (let i = 0; i < 150 && a.s.physics.heldIdOf(a.slot) >= 0; i++) yield a.cmd();
    yield* a.step({}, 30);
    expect(a.s.physics.heldIdOf(a.slot), 'set down').toBe(-1);
    if (!sidestep) return;
    const off = routeToWorld(WAIT.u - 1, WAIT.t - 1.4);
    expect(yield* a.walkTo(off.x, off.z, 0.3, 600), 'stepped aside').toBe(true);
}

/** The stage's start, by the bucket. */
export const START = { u: routeU(VALLEY_STAGES[4].bucket.x, VALLEY_STAGES[4].bucket.z) - 1.3, t: 1.8 };

/** By input: to the stage's flag with the bucket, set it down, and wait for the flag. */
export function* toFlag(a: Actor): Script {
    // (inside the flag's square, clear of its post)
    const f = routeToWorld(CHECKPOINTS[4].u - 1.4, CHECKPOINTS[4].t + 0.8);
    yield* a.lookAt(f.x, a.p.y + EYE_HEIGHT, f.z, 20);
    expect(yield* a.walkTo(f.x, f.z, 0.5, 2400, 0.5), 'to the flag').toBe(true);
    yield* a.step({ grab: true });
    for (let i = 0; i < 300 && a.s.progress.step === 4; i++) yield a.cmd();
}

/** Waits (standing) until `cond`. */
export function* until(a: Actor, cond: () => boolean, max = 6000): Script {
    for (let i = 0; i < max && !cond(); i++) yield a.cmd();
    expect(cond(), 'waited for it').toBe(true);
}
