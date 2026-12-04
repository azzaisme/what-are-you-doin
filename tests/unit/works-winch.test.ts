import { beforeAll, describe, expect, it } from 'vitest';

import { SKID_HALF } from '../../src/assets/props.ts';
import {
    CHECKPOINTS,
    FLAG_LITRES,
    ROUTE_YAW,
    VALLEY_STAGES,
    WALL,
    WORKS_HOOK_REST,
    WORKS_SKID,
    WORKS_STEPS,
    WORKS_STEP_RISER,
    WORKS_STEPS_T,
    WORKS_WINCH,
    routeT,
    routeToWorld,
    routeU,
    valleyLayout,
    valleyLevel
} from '../../src/levels/valley.ts';
import { GuestSession, HostSession, NET_PROTOCOL, listGames } from '../../src/net/session.ts';
import { MemoryHub } from '../../src/net/transport.ts';
import { ACTION_DROP, neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT, HEAVY_JUMP_TEXT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { SKID_HOOK_IN, WINCH_PULL, drumHeightOf } from '../../src/sim/winch.ts';
import type { Winch } from '../../src/sim/winch.ts';
import { pose, quatRotate, vec3 } from '../../src/voxels/math.ts';

beforeAll(() => initPhysics());

/**
 * The works winch (Epic 9, #86): a hoist frame over the retaining wall's lip, its rope down to a
 * heavy loading skid in the lower yard. Hooked and cranked, the skid's end rides up the wall's face
 * and the skid leans there as a ramp: beavers carry the bucket up it. Its hook starts lowered into
 * the lower yard; the operator climbs iron steps the bucket can't go up.
 * Players act by input (scripts of per-tick commands, below: two can act in the same ticks); set-up
 * places things (the bucket, a player).
 */

/** The lane the skid lies in and the ramp stands in (across the road). */
const LANE = WORKS_SKID.t;
/** The view's pitch carrying the bucket up the ramp: a little up the slope (rad). */
const RAMP_PITCH = 0.4;
/** ...and the pace up it, and carrying it on the level (0-1 of a walk): steady, so it keeps its water. */
const RAMP_SPEED = 0.7;
const CARRY_SPEED = 0.7;
/**
 * The fairness bar: the Works by its old crate stair, alone, by input from the stage start (2,386 ticks,
 * measured before the crates went, #86). The winch routes are measured against it.
 */
const CRATES_BAR = 2386;
/**
 * Time ceilings (ticks; measured: the winch route alone 3,704, as a pair 3,246, with its hook lowered
 * and its faster crank, the owner's pace ruling; before it 7,445 and 6,525; the crank to its stop 290;
 * about 25% over).
 */
const CEIL = { solo: 4700, duo: 4050, crank: 360 };

const drum = () => ({ x: WORKS_WINCH.x, y: WORKS_WINCH.y + drumHeightOf(WORKS_WINCH), z: WORKS_WINCH.z });

function run(): LabSim {
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = 4;
    return s;
}

const skidOf = (s: LabSim) => s.entities.find((e) => e.name === 'skid')!;
const worksWinch = (s: LabSim): Winch => s.winches.find((w) => w.spot === WORKS_WINCH)!;

/** The skid's wall-side end (world): its middle at the end. */
function skidEnd(s: LabSim): { x: number; y: number; z: number } {
    const k = skidOf(s);
    const o = quatRotate(k.pose.q, SKID_HALF.x, 0, 0, vec3());
    return { x: k.pose.p.x + o.x, y: k.pose.p.y + o.y, z: k.pose.p.z + o.z };
}

/** Set-up: the bucket full at the stage's start. */
function setUp(s: LabSim): void {
    const b = VALLEY_STAGES[4].bucket;
    s.physics.place(s.bucket.id, pose(b.x, b.y + 0.02, b.z));
    for (let i = 0; i < 60; i++) s.step(neutralCommand(s.tick));
}

// ---- players by input: scripts of per-tick commands, so two beavers can act in the same ticks

/** A script: the commands one player gives, tick by tick; it may return a result. */
type Script<T = void> = Generator<PlayerCommand, T, void>;
/** Steps the world one tick with each player's command (default: the sim itself, slots 0 and 1). */
type Stepper = (cs: PlayerCommand[]) => void;

/** One player's view and input (a script's state: where it looks). */
class Actor {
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
function play(actors: Actor[], scripts: (Script<unknown> | null)[], stepper?: Stepper, max = 30_000): void {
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
function act<T>(a: Actor, g: Script<T>, others: Actor[] = [], stepper?: Stepper): T {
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
function* standAt(a: Actor, u: number, t: number): Script {
    const w = routeToWorld(u, t);
    a.s.placePlayer(w.x, w.z, ROUTE_YAW, a.slot);
    a.yaw = ROUTE_YAW;
    a.pitch = 0;
    yield* a.step({}, 30);
}

/** The operator's steps' lane (across the road). */
const STEPS_T = WORKS_STEPS_T;

/** By input: up the hoist operator's iron steps, a hop onto each tread, and onto the upper yard. Whether it got up. */
function* climbSteps(a: Actor): Script<boolean> {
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
function* climbStair(a: Actor): Script {
    expect(yield* climbSteps(a), 'up the steps onto the wall').toBe(true);
}

/** By input: at the hoist (in front of its frame's posts, under its drum), look at the drum and grab. */
function* atHoist(a: Actor): Script {
    const st = routeToWorld(WALL.u + 0.85, LANE);
    expect(yield* a.walkTo(st.x, st.z, 0.25, 1200), 'to the hoist').toBe(true);
    const d = drum();
    yield* a.lookAt(d.x, d.y, d.z, 20);
    yield* a.step({ grab: true });
    yield* a.step();
}

/** By input: from the hoist, down the hoisted ramp in its lane (a hop up onto its top end) to the lower yard. */
function* downRamp(a: Actor): Script {
    for (let n = 0; n < 900 && !(a.p.y < WALL.low + 0.1 && routeU(a.p.x, a.p.z) < WALL.u - 4.5); n++) {
        const t = routeToWorld(Math.min(routeU(a.p.x, a.p.z) - 2, WALL.u - 5), LANE);
        a.yaw = Math.atan2(-(t.x - a.p.x), -(t.z - a.p.z));
        yield a.cmd({ moveZ: 1, jump: a.p.grounded && a.p.y > WALL.high - 0.1 && n % 20 === 0 });
    }
    expect(a.p.y, 'down the ramp').toBeLessThan(WALL.low + 0.1);
}

/** By input: in the lower yard, to the works hook where it lies lowered at the wall's foot, and take it. */
function* takeHook(a: Actor): Script {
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
function* hookSkid(a: Actor, along = SKID_HALF.x - 0.2): Script {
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
function* outOfTheWay(a: Actor): Script {
    const off = routeToWorld(WALL.u - 5, LANE + 2.4);
    expect(yield* a.walkTo(off.x, off.z, 0.3, 900), 'out of the skid’s way').toBe(true);
}

/** By input: at the hoist, grab its crank (it winds on by itself while the beaver stays there). */
function* startCrank(a: Actor): Script {
    yield* atHoist(a);
    expect(worksWinch(a.s).cranking, 'cranking').toBe(a.slot);
}

/**
 * By input: cranking on until the hoist stops (its rope wound in to its stop: the skid's end just over
 * the lip), then let go of the crank (grab) and let it settle, and lift the pawl (Q): the rope runs free and the skid comes to rest leaning on the wall's coping, a
 * ramp. Ticks cranked.
 */
function* finishCrank(a: Actor): Script<number> {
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
function* crankUp(a: Actor): Script<number> {
    yield* startCrank(a);
    return yield* finishCrank(a);
}

/** By input: with the bucket, to the ramp's foot and up it, onto the upper yard and on past the hoist. */
function* upRamp(a: Actor): Script {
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
function* pickUp(a: Actor): Script {
    const b = a.s.bucket.pose.p;
    const d = Math.hypot(b.x - a.p.x, b.z - a.p.z);
    const by = { x: b.x - ((b.x - a.p.x) / d) * 1.0, z: b.z - ((b.z - a.p.z) / d) * 1.0 };
    expect(yield* a.walkTo(by.x, by.z, 0.25, 1500), 'by the bucket').toBe(true);
    expect(yield* a.grabBucket(), 'picked up').toBe(true);
    a.pitch = 0;
    yield* a.step({}, 20);
}

/** Where a beaver sets the bucket down to wait while it works the winch: clear of the steps and the skid. */
const WAIT = { u: WALL.u - 5, t: -0.5 };

/** By input: carries the held bucket to WAIT and sets it down there (then, if `sidestep`, steps aside). */
function* setAside(a: Actor, sidestep = true): Script {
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
const START = { u: routeU(VALLEY_STAGES[4].bucket.x, VALLEY_STAGES[4].bucket.z) - 1.3, t: 1.8 };

/** By input: to the stage's flag with the bucket, set it down, and wait for the flag. */
function* toFlag(a: Actor): Script {
    // (inside the flag's square, clear of its post)
    const f = routeToWorld(CHECKPOINTS[4].u - 1.4, CHECKPOINTS[4].t + 0.8);
    yield* a.lookAt(f.x, a.p.y + EYE_HEIGHT, f.z, 20);
    expect(yield* a.walkTo(f.x, f.z, 0.5, 2400, 0.5), 'to the flag').toBe(true);
    yield* a.step({ grab: true });
    for (let i = 0; i < 300 && a.s.progress.step === 4; i++) yield a.cmd();
}

/** Waits (standing) until `cond`. */
function* until(a: Actor, cond: () => boolean, max = 6000): Script {
    for (let i = 0; i < max && !cond(); i++) yield a.cmd();
    expect(cond(), 'waited for it').toBe(true);
}

describe('the works winch hauls a loading skid up the wall as a ramp (#86)', () => {
    it('the hoist and the skid are level data: the skid lies in the lower yard in the hoist’s lane; the frame’s posts stand clear of it', () => {
        const pieces = valleyLayout(1).pieces;
        const posts = pieces.filter((p) => p.name === 'hoist-post');
        expect(posts).toHaveLength(2);
        for (const p of posts) expect(Math.abs(routeU(p.pose.p.x, p.pose.p.z) - WALL.u)).toBeGreaterThan(0.6);
        expect(valleyLevel.winches).toHaveLength(2);
        expect(valleyLevel.props.some((p) => p.name === 'skid')).toBe(true);
        const s = run();
        const k = skidOf(s);
        expect(routeU(k.pose.p.x, k.pose.p.z)).toBeLessThan(WALL.u - 3);
        expect(k.pose.p.y).toBeLessThan(WALL.low + 0.2);
    });

    it('the skid is too heavy for one grip: grabbed by its end and pulled for 3 s, it barely moves', () => {
        const s = run();
        const a = new Actor(s);
        const k = skidOf(s);
        const e = skidEnd(s);
        act(a, standAt(a, routeU(e.x, e.z) + 1.0, LANE));
        const o = quatRotate(k.pose.q, SKID_HALF.x - 0.2, SKID_HALF.y, 0, vec3());
        act(a, a.lookAt(k.pose.p.x + o.x, k.pose.p.y + o.y, k.pose.p.z + o.z, 20));
        act(a, a.step({ grab: true }));
        act(a, a.step({}, 5));
        expect(s.physics.heldIdOf(0), 'grabbed').toBe(k.id);
        const p0 = { ...k.pose.p };
        act(a, a.step({ moveZ: -1 }, 180));
        const moved = Math.hypot(k.pose.p.x - p0.x, k.pose.p.z - p0.z);
        console.log(
            `works skid: ${s.physics.bodies.get(k.id)!.body.mass().toFixed(0)} kg, moved ${moved.toFixed(3)} m by one grip in 3 s`
        );
        expect(moved).toBeLessThan(0.05);
    });

    it('cranked by input, the skid’s end rides up the wall and over the lip; the ratchet holds it there; let go, it rests on the coping as a ramp', () => {
        const s = run();
        setUp(s);
        const a = new Actor(s);
        const w = worksWinch(s);
        act(a, standAt(a, WALL.u - 4, LANE + 1.5));
        expect(w.atRest, 'the hook starts lowered').toBe(true);
        act(a, takeHook(a));
        act(a, hookSkid(a));
        expect(w.hooked, 'hooked into the skid').toBe(skidOf(s).id);
        // (set-up: up at the hoist; the climb is played in the routes below)
        act(a, standAt(a, WALL.u + 2.2, LANE));
        let peak = 0;
        const t0 = s.tick;
        act(a, atHoist(a));
        expect(w.cranking).toBe(0);
        // halfway up, stop cranking and walk off: the ratchet holds what is wound
        act(
            a,
            (function* () {
                for (let n = 0; n < 60 * 90 && skidEnd(s).y < WALL.low + 0.8; n++) {
                    yield a.cmd();
                    peak = Math.max(peak, w.tension);
                }
            })()
        );
        const d = drum();
        act(a, a.lookAt(d.x, d.y, d.z, 2));
        act(a, a.step({ grab: true }));
        act(a, a.step());
        expect(w.cranking, 'stopped').toBe(-1);
        const len = w.length;
        const mid = { ...skidEnd(s) };
        act(a, standAt(a, WALL.u + 6, 0));
        act(a, a.step({}, 300));
        expect(w.length, 'the ratchet holds the rope').toBe(len);
        expect(skidEnd(s).y, 'still hanging where it was').toBeGreaterThan(mid.y - 0.1);
        // on up to the hoist's stop: cranked on there for 2 s, it winds in no further (the skid only
        // settles under it)
        act(a, standAt(a, WALL.u + 2.2, LANE));
        act(a, startCrank(a));
        const c0 = s.tick;
        act(
            a,
            until(a, () => w.atStop)
        );
        const toStop = s.tick - c0;
        act(a, a.step({}, 120));
        expect(w.cranking, 'still at the crank').toBe(0);
        expect(w.length, 'at its stop, no shorter').toBe(WORKS_WINCH.minLength);
        // and let go
        act(a, finishCrank(a));
        const took = s.tick - t0;
        const e = skidEnd(s);
        const k = skidOf(s);
        const along = quatRotate(k.pose.q, 1, 0, 0, vec3());
        const angle = (Math.asin(along.y) * 180) / Math.PI;
        peak = Math.max(peak, w.tension);
        console.log(
            `works haul: ${toStop} ticks cranking on to the stop (${took} from the first turn, with the pause); peak tension ${peak.toFixed(0)} N (the gearing's ${WINCH_PULL} N); at rest the end at u ${routeU(e.x, e.z).toFixed(2)}, ${(e.y - WALL.high).toFixed(2)} m over the upper yard; the ramp at ${angle.toFixed(1)}°`
        );
        expect(routeU(e.x, e.z), 'its end over the wall').toBeGreaterThan(WALL.u - 0.05);
        expect(e.y, 'resting on the coping').toBeGreaterThan(WALL.high + 0.1);
        expect(angle).toBeGreaterThan(28);
        expect(angle).toBeLessThan(40);
        expect(peak, 'under the gearing: it never stalled').toBeLessThan(WINCH_PULL);
        // it rests there on its own: 5 s on, it has not moved
        const at = { ...skidEnd(s) };
        act(a, a.step({}, 300));
        const e2 = skidEnd(s);
        expect(Math.hypot(e2.x - at.x, e2.y - at.y, e2.z - at.z), 'at rest on the wall').toBeLessThan(0.01);
    }, 180_000);

    it('the hook goes into the skid at its nearer end: aimed at its middle, by input, it goes in at the end, and the hauled ramp leans as from the end', () => {
        const s = run();
        setUp(s);
        const a = new Actor(s);
        const w = worksWinch(s);
        act(a, standAt(a, WALL.u - 4, LANE + 1.5));
        act(a, takeHook(a));
        // looking at the skid's middle (5 cm towards the wall, so the nearer end is the wall-side one)
        act(a, hookSkid(a, 0.05));
        expect(w.hooked, 'hooked into the skid').toBe(skidOf(s).id);
        const v = w.view();
        expect(v.body).toBe(skidOf(s).id);
        expect(v.local.x, 'the hook in at the wall-side end').toBeCloseTo(SKID_HALF.x - SKID_HOOK_IN, 6);
        expect(v.local.z, 'in the middle across').toBe(0);
        // cranked by input to the stop and let go: a ramp a beaver climbs
        act(a, outOfTheWay(a));
        act(a, standAt(a, WALL.u + 2.2, LANE));
        act(a, crankUp(a));
        act(a, a.step({}, 120));
        const along = quatRotate(skidOf(s).pose.q, 1, 0, 0, vec3());
        const angle = (Math.asin(along.y) * 180) / Math.PI;
        const e = skidEnd(s);
        console.log(
            `works hook: aimed at the skid's middle, hooked at local x ${v.local.x.toFixed(2)}; hauled, the ramp at ${angle.toFixed(1)}°`
        );
        expect(routeU(e.x, e.z), 'its end over the wall').toBeGreaterThan(WALL.u - 0.05);
        expect(angle).toBeGreaterThan(28);
        expect(angle).toBeLessThan(40);
    }, 180_000);

    it('the hook starts lowered: at the drum there is none to take; below, a beaver takes it where it lies', () => {
        const s = run();
        setUp(s);
        const a = new Actor(s);
        const w = worksWinch(s);
        expect(w.atRest).toBe(true);
        // up at the hoist, by input: a grab at the drum hands out no hook
        act(a, standAt(a, WALL.u + 2.2, LANE));
        act(a, atHoist(a));
        expect(w.carrying, 'no hook at the drum').toBe(-1);
        expect(w.atRest).toBe(true);
        // below, by input: taken where it lies
        act(a, standAt(a, WALL.u - 4, LANE + 1.5));
        act(a, takeHook(a));
        expect(w.atRest).toBe(false);
        // let go of (Q), it goes back up to the drum, as any winch's hook does
        act(a, a.step({ action: ACTION_DROP }));
        act(a, a.step());
        expect(w.carrying).toBe(-1);
        expect(w.atRest, 'back on the drum, not lowered again').toBe(false);
    }, 120_000);

    it('carrying the works hook, a grab at another winch goes to the works hook alone: that winch hands out no second hook, and is not cranked', () => {
        // (the Valley's two winches are further apart than a hook's rope reaches: a copy of it with the
        // yard's winch set down in the lower yard, by the works hook)
        const near = routeToWorld(WALL.u - 7, LANE - 3);
        const level = {
            ...valleyLevel,
            winches: [{ x: near.x, z: near.z, y: WALL.low, yaw: ROUTE_YAW }, WORKS_WINCH]
        };
        const s = new LabSim({ level, hazards: false });
        s.step(neutralCommand(0));
        s.fpActive = true;
        s.progress.step = 4;
        setUp(s);
        const a = new Actor(s);
        const w = worksWinch(s);
        const other = s.winches.find((x) => x !== w)!;
        act(a, standAt(a, WALL.u - 4, LANE + 1.5));
        act(a, takeHook(a));
        expect(w.carrying).toBe(0);
        // by input: to the other winch, a metre off its drum; look at the drum and grab
        const d = other.drum;
        const by = routeToWorld(WALL.u - 7 + 1, LANE - 3);
        expect(act(a, a.walkTo(by.x, by.z, 0.25, 1200)), 'to the other winch').toBe(true);
        act(a, a.lookAt(d.x, d.y, d.z, 20));
        expect(other.looksAt(vec3(a.p.x, a.p.y + EYE_HEIGHT, a.p.z), a.yaw, a.pitch), 'its drum in view').toBe(true);
        expect(w.carrying, 'still carrying the works hook there').toBe(0);
        act(a, a.step({ grab: true }));
        act(a, a.step({}, 5));
        expect(other.carrying, 'no hook from the other winch').toBe(-1);
        expect(other.cranking, 'not cranking it').toBe(-1);
        expect(w.carrying, 'still carrying the works hook').toBe(0);
        // (with empty hands, the same grab takes that winch's hook: it was in reach)
        act(a, a.step({ action: ACTION_DROP }));
        act(a, a.step({}, 5));
        expect(w.carrying, 'the works hook back to its drum').toBe(-1);
        act(a, a.step({ grab: true }));
        act(a, a.step({}, 5));
        expect(other.carrying, 'empty-handed, the other winch’s hook').toBe(0);
    }, 60_000);

    it('Restart level: the works hook lies lowered again, the skid back where it lay, no rope out', () => {
        const s = run();
        setUp(s);
        const a = new Actor(s);
        const k0 = { ...skidOf(s).pose.p };
        act(a, standAt(a, WALL.u - 4, LANE + 1.5));
        act(a, takeHook(a));
        act(a, hookSkid(a));
        act(a, outOfTheWay(a));
        act(a, standAt(a, WALL.u + 2.2, LANE));
        act(a, startCrank(a));
        act(
            a,
            until(a, () => skidEnd(s).y > WALL.low + 0.8)
        );
        expect(worksWinch(s).hooked).toBe(skidOf(s).id);
        // the menu's Restart level
        s.reset();
        s.step(neutralCommand(0));
        const w = worksWinch(s);
        expect(w.atRest, 'the hook lowered again').toBe(true);
        expect(w.hooked, 'no rope out').toBe(-1);
        expect(w.carrying).toBe(-1);
        expect(w.cranking).toBe(-1);
        expect(w.view().rest, 'drawn lying at its rest').toBe(true);
        const k = skidOf(s).pose.p;
        expect(Math.hypot(k.x - k0.x, k.y - k0.y, k.z - k0.z), 'the skid back where it lay').toBeLessThan(0.05);
        // and by input, a beaver below takes it there again
        const b = new Actor(s);
        s.fpActive = true;
        act(b, standAt(b, WALL.u - 4, LANE + 1.5));
        act(b, takeHook(b));
    }, 180_000);

    it('the bucket: the works hook won’t go into it', () => {
        const s = run();
        setUp(s);
        const a = new Actor(s);
        const w = worksWinch(s);
        act(a, standAt(a, WALL.u - 4, LANE + 1.5));
        act(a, takeHook(a));
        const b = s.bucket.pose.p;
        const by = routeToWorld(routeU(b.x, b.z) - 1.0, routeT(b.x, b.z));
        act(a, a.walkTo(by.x, by.z, 0.25, 2400));
        act(a, a.lookAt(b.x, b.y + 0.2, b.z, 20));
        act(a, a.step({ grab: true }));
        act(a, a.step());
        expect(w.hooked).toBe(-1);
        expect(w.carrying, 'still carrying the hook').toBe(0);
    }, 120_000);

    it('solo, by input: the winch route from the stage start, counted at the flag with the bucket’s water; against the old crate time', () => {
        const s = run();
        setUp(s);
        const a = new Actor(s);
        act(a, standAt(a, START.u, START.t));
        const t0 = s.tick;
        const ph: string[] = [];
        let tp = s.tick;
        let crank = 0;
        act(
            a,
            (function* () {
                const mark = (n: string) => {
                    ph.push(`${n} ${s.tick - tp}`);
                    tp = s.tick;
                };
                // the bucket set aside by the works, the lowered hook taken and hooked into the skid,
                // up the steps, crank it up and let it go, down the ramp, the bucket up it, to the flag
                yield* pickUp(a);
                yield* setAside(a);
                mark('carry and set aside');
                yield* takeHook(a);
                yield* hookSkid(a);
                mark('hook');
                yield* climbStair(a);
                mark('steps');
                crank = yield* crankUp(a);
                mark('crank');
                yield* downRamp(a);
                yield* pickUp(a);
                mark('down and pick up');
                yield* upRamp(a);
                mark('up the ramp');
                yield* toFlag(a);
                mark('to the flag');
            })()
        );
        const took = s.tick - t0;
        console.log(
            `works solo: the winch route ${took} ticks (${ph.join(', ')}), ${crank} of them cranking, ${s.water.volume.toFixed(2)} L at the flag; the old crate stair took ${CRATES_BAR}`
        );
        expect(s.progress.step, 'the flag counted it').toBe(5);
        expect(s.water.volume).toBeGreaterThanOrEqual(FLAG_LITRES);
        expect(s.progress.falls).toBe(0);
        expect(took).toBeLessThan(CEIL.solo);
        // (the hoist's faster crank: measured 290 ticks to its stop)
        expect(crank).toBeLessThan(CEIL.crank);
    }, 300_000);

    it('a pair, by input, at the same time: one carries the bucket and hooks the skid below, the other climbs and cranks; up the ramp to the flag', () => {
        const s = run();
        setUp(s);
        s.setSlotActive(1, true);
        const below = new Actor(s, 0);
        const above = new Actor(s, 1);
        play([below, above], [standAt(below, START.u, START.t), standAt(above, START.u, START.t - 1.6)]);
        const t0 = s.tick;
        let crank = 0;
        const w = worksWinch(s);
        play(
            [below, above],
            [
                (function* () {
                    // below: the bucket to the works, the lowered hook into the skid, out of its way;
                    // once it rests as a ramp, the bucket up it to the flag
                    yield* pickUp(below);
                    yield* setAside(below);
                    yield* takeHook(below);
                    yield* hookSkid(below);
                    yield* outOfTheWay(below);
                    yield* until(below, () => w.hooked < 0 && !w.atRest && w.carrying < 0);
                    yield* below.step({}, 30);
                    yield* pickUp(below);
                    yield* upRamp(below);
                    yield* toFlag(below);
                })(),
                (function* () {
                    // above: to the steps and up them, to the hoist; once the skid is hooked, crank it
                    // up, let it go, and step out of the ramp's way at the top
                    yield* climbStair(above);
                    yield* until(above, () => w.hooked === skidOf(s).id);
                    crank = yield* crankUp(above);
                    const aside = routeToWorld(WALL.u + 3, -2);
                    expect(yield* above.walkTo(aside.x, aside.z, 0.3, 900), 'out of the way').toBe(true);
                })()
            ]
        );
        const took = s.tick - t0;
        console.log(
            `works duo: ${took} ticks, ${crank} of them cranking (${s.water.volume.toFixed(2)} L at the flag); the old crate stair took ${CRATES_BAR}`
        );
        expect(s.progress.step).toBe(5);
        expect(s.water.volume).toBeGreaterThanOrEqual(FLAG_LITRES);
        expect(s.progress.falls).toBe(0);
        expect(took).toBeLessThan(CEIL.duo);
    }, 300_000);

    it('the operator’s steps: an empty-handed beaver hops up them; carrying the bucket it can’t (no hop), and a bucket set on a tread slides off', () => {
        // every riser (the yard onto the first tread's front, a tread's back onto the next one's front,
        // the last tread's back onto the coping) at least 0.45 m: well over a beaver's step-up
        const coping = valleyLayout(1).pieces.find((p) => p.name === 'wall-coping')!;
        const copingTop = coping.pose.p.y + 0.08;
        const risers = [
            WORKS_STEPS[0].front - WALL.low,
            ...WORKS_STEPS.slice(1).map((k, i) => k.front - WORKS_STEPS[i].back),
            copingTop - WORKS_STEPS[WORKS_STEPS.length - 1].back
        ];
        console.log(`works steps: risers ${risers.map((r) => r.toFixed(3)).join(', ')} m`);
        for (const r of risers) expect(r, 'a riser').toBeGreaterThanOrEqual(0.45);
        expect(WORKS_STEP_RISER).toBeGreaterThanOrEqual(0.45);
        const s = run();
        setUp(s);
        const a = new Actor(s);
        // empty-handed, by input (a hop onto each): up
        act(a, standAt(a, WORKS_STEPS[0].u - 2, STEPS_T));
        expect(act(a, climbSteps(a)), 'empty-handed: up the steps').toBe(true);
        // with the bucket, by input: the same presses get it nowhere (and the hint says why)
        const c = run();
        setUp(c);
        const ac = new Actor(c);
        const bw = routeToWorld(WORKS_STEPS[0].u - 2.2, STEPS_T);
        c.physics.place(c.bucket.id, pose(bw.x, WALL.low + 0.02, bw.z));
        act(ac, standAt(ac, WORKS_STEPS[0].u - 3.3, STEPS_T));
        expect(act(ac, ac.grabBucket())).toBe(true);
        ac.pitch = 0;
        act(ac, ac.step({}, 20));
        expect(act(ac, climbSteps(ac)), 'with the bucket: not up').toBe(false);
        expect(ac.p.y, 'still in the lower yard').toBeLessThan(WALL.low + 0.2);
        expect(c.physics.heldIdOf(0), 'still holding it').toBe(c.bucket.id);
        expect(c.events.some((e) => e.text === HEAVY_JUMP_TEXT)).toBe(true);
        // a bucket let go over any tread (set-up: just over its middle; a fresh run: no one holding it,
        // no one under the steps) tips off it ...
        const d = run();
        for (const k of WORKS_STEPS) {
            const w = routeToWorld(k.u, STEPS_T);
            d.physics.place(d.bucket.id, pose(w.x, k.y + 0.25, w.z));
            for (let i = 0; i < 180; i++) d.step(neutralCommand(d.tick));
            const b = d.bucket.pose.p;
            const up = quatRotate(d.bucket.pose.q, 0, 1, 0, vec3());
            console.log(
                `works steps: a bucket let go over the tread at ${(k.y - WALL.low).toFixed(2)} m ends ${(b.y - WALL.low).toFixed(2)} m over the yard floor, ${((Math.acos(Math.max(-1, Math.min(1, up.y))) * 180) / Math.PI).toFixed(0)}° from upright, ${d.water.volume.toFixed(2)} L in it`
            );
            expect(up.y, 'tipped over, not standing on the tread').toBeLessThan(0.7);
            expect(b.y, 'below the tread').toBeLessThan(k.y - 0.05);
        }
        // ... so from the top of the wall, by input, there is nothing within reach to lift
        const ad = new Actor(d);
        act(ad, standAt(ad, WALL.u + 0.6, STEPS_T));
        expect(act(ad, ad.grabBucket()), 'out of reach from the top').toBe(false);
    }, 180_000);

    it('guard: holding the bucket, no approach gets a beaver above the steps’ first tread (sprint or walk, weaving, with and without jumps)', () => {
        // the steps' first tread's top at its back (its highest point), over the lower yard
        const top0 = WORKS_STEPS[0].back - WALL.low;
        const s = run();
        const a = new Actor(s);
        let worst = -Infinity;
        let worstAt = '';
        let runs = 0;
        for (const ang of [-30, -20, -10, 0, 10, 20, 30])
            for (const amp of [0, 0.3, 0.5])
                for (const sprint of [true, false])
                    for (const jump of [false, true]) {
                        // set-up: the full bucket on the yard floor, the beaver behind it, 2.5 m out from the
                        // steps at the angle; then by input: it grabs the bucket and runs at the steps
                        const rad = (ang * Math.PI) / 180;
                        const bu = WORKS_STEPS[0].u - Math.cos(rad) * 2.5;
                        const bt = STEPS_T + Math.sin(rad) * 2.5;
                        const bw = routeToWorld(bu, bt);
                        const pw = routeToWorld(bu - Math.cos(rad) * 1.1, bt + Math.sin(rad) * 1.1);
                        s.physics.place(s.bucket.id, pose(bw.x, WALL.low + 0.02, bw.z));
                        s.placePlayer(pw.x, pw.z, ROUTE_YAW, 0);
                        a.yaw = ROUTE_YAW;
                        a.pitch = 0;
                        act(a, a.step({}, 20));
                        expect(act(a, a.grabBucket()), `grabbed (ang ${ang})`).toBe(true);
                        a.pitch = 0;
                        let hi = -Infinity;
                        act(
                            a,
                            (function* () {
                                for (let n = 0; n < 420; n++) {
                                    const tgt =
                                        n < 200
                                            ? routeToWorld(WORKS_STEPS[0].u, STEPS_T)
                                            : routeToWorld(WALL.u + 0.6, STEPS_T);
                                    a.yaw =
                                        Math.atan2(-(tgt.x - a.p.x), -(tgt.z - a.p.z)) +
                                        (n % 200 < 100 ? Math.sin(n * 0.07) * amp : 0);
                                    yield a.cmd({ moveZ: 1, sprint, jump: jump && a.p.grounded && n % 10 === 0 });
                                    if (s.physics.heldIdOf(0) === s.bucket.id) hi = Math.max(hi, a.p.y - WALL.low);
                                }
                            })()
                        );
                        runs++;
                        if (hi > worst) {
                            worst = hi;
                            worstAt = `ang ${ang} amp ${amp} ${sprint ? 'sprint' : 'walk'}${jump ? ' jumping' : ''}`;
                        }
                        expect(
                            hi,
                            `holding the bucket, never above the first tread (ang ${ang} amp ${amp} ${sprint ? 'sprint' : 'walk'}${jump ? ' jumping' : ''})`
                        ).toBeLessThan(top0 + 0.05);
                        act(a, a.step({ action: ACTION_DROP }));
                        act(a, a.step({}, 30));
                    }
        console.log(
            `works steps guard: ${runs} approaches; the highest a beaver holding the bucket got: ${worst.toFixed(3)} m over the yard (${worstAt}); the first tread's top at its back ${top0.toFixed(3)} m, the risers ${WORKS_STEP_RISER.toFixed(3)} m`
        );
    }, 600_000);

    it('deterministic: the same haul twice gives the same skid, tick by tick', () => {
        const trace = () => {
            const s = run();
            setUp(s);
            const a = new Actor(s);
            act(a, standAt(a, WALL.u - 4, LANE + 1.5));
            act(a, takeHook(a));
            act(a, hookSkid(a));
            act(a, standAt(a, WALL.u + 2.2, LANE));
            act(a, atHoist(a));
            const out: number[] = [];
            act(
                a,
                (function* () {
                    for (let n = 0; n < 600; n++) {
                        yield a.cmd();
                        const k = skidOf(s).pose;
                        out.push(k.p.x, k.p.y, k.p.z, k.q.x, k.q.y, k.q.z, k.q.w);
                    }
                })()
            );
            return out;
        };
        expect(trace()).toEqual(trace());
    }, 180_000);

    /** A host and one guest (slot 1) in the Valley's Works: an Actor for each, and a stepper through the session. */
    async function online(code: string) {
        const hub = new MemoryHub();
        const host = run();
        setUp(host);
        const hs = await HostSession.start(hub.transport('host'), host, 'valley', code);
        const ad = listGames(hub.channel('lobby', 'watcher'))[0];
        let clock = 0;
        const gsim = new LabSim({ level: valleyLevel, hazards: false });
        const gs = await GuestSession.join(hub.transport('guest'), gsim, ad, { now: () => clock });
        const stepper: Stepper = (cs) => {
            gs.sendInput(cs[1]);
            host.step(cs[0], hs.commandFor(1), [hs.commandFor(2), hs.commandFor(3)]);
            hs.afterStep((slot) => host.interactionIds(slot));
            clock += 1000 / 60;
        };
        const h = new Actor(host, 0);
        const g = new Actor(host, 1);
        play([h, g], [h.step({}, 10), g.step({}, 10)], stepper);
        expect(host.isSlotActive(1)).toBe(true);
        const skidIndex = host.entities.findIndex((e) => e.name === 'skid');
        return { host, hs, gs, h, g, stepper, skidIndex };
    }

    for (const role of ['cranks', 'hooks'] as const)
        it(`online: a guest ${role}, the host does the rest; the guest sees the works rope (and only it) as the host has it`, async () => {
            const { host, hs, gs, h, g, stepper, skidIndex } = await online(role === 'cranks' ? 'wkcr' : 'wkhk');
            const hooker = role === 'hooks' ? g : h;
            const cranker = role === 'cranks' ? g : h;
            const both = [h, g];
            const one = (a: Actor, script: Script<unknown>) =>
                play(
                    both,
                    both.map((x) => (x === a ? script : null)),
                    stepper
                );
            // (the hooker below, the cranker up on the wall: the steps are played above)
            play(
                both,
                both.map((x) =>
                    x === hooker ? standAt(x, WALL.u - 4, LANE + 1.5) : standAt(x, WALL.u + 2.6, LANE - 2)
                ),
                stepper
            );
            one(hooker, hooker.step({}, 20));
            // the guest sees the works hook lying lowered, the yard's on its drum
            expect(gs.winchRopes).toEqual([null, { rest: true }]);
            one(hooker, takeHook(hooker));
            one(hooker, hookSkid(hooker));
            expect(worksWinch(host).hooked).toBe(skidOf(host).id);
            one(hooker, outOfTheWay(hooker));
            // the guest's view: the yard winch's rope on its drum, the works rope hooked into the skid
            expect(gs.winchRopes).toHaveLength(2);
            expect(gs.winchRopes[0]).toBeNull();
            expect(gs.winchRopes[1]).toMatchObject({ index: skidIndex });
            let crank = 0;
            one(
                cranker,
                (function* () {
                    crank = yield* crankUp(cranker);
                    yield* cranker.step({}, 20);
                })()
            );
            const e = skidEnd(host);
            console.log(
                `works online (a guest ${role}): ${crank} ticks cranking; the end at rest ${(e.y - WALL.high).toFixed(2)} m over the upper yard`
            );
            expect(routeU(e.x, e.z)).toBeGreaterThan(WALL.u - 0.05);
            expect(e.y).toBeGreaterThan(WALL.high + 0.1);
            // the pawl lifted: back on its drum for the guest too
            expect(gs.winchRopes[1]).toBeNull();
            gs.leave();
            hs.stop();
        }, 240_000);

    it('online: a guest of protocol 4 (before the winch ropes went on the wire as a list) is not seated (the protocol is 6 since #105b)', async () => {
        const hub = new MemoryHub();
        const host = run();
        const hs = await HostSession.start(hub.transport('host'), host, 'valley', 'wkv4');
        expect(NET_PROTOCOL).toBe(6);
        const old = await hub.transport('old-guest').join('ue-wkv4');
        old.setState({ role: 'guest', v: 4, in: {} });
        for (let i = 0; i < 30; i++) {
            host.step(neutralCommand(host.tick), hs.commandFor(1), [hs.commandFor(2), hs.commandFor(3)]);
            hs.afterStep((slot) => host.interactionIds(slot));
        }
        expect(hs.slots.has('old-guest')).toBe(false);
        expect(host.isSlotActive(1)).toBe(false);
        hs.stop();
    });
});
