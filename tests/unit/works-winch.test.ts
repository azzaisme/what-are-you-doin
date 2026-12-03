import { beforeAll, describe, expect, it } from 'vitest';

import { SKID_HALF } from '../../src/assets/props.ts';
import {
    CHECKPOINTS,
    FLAG_LITRES,
    ROUTE_YAW,
    VALLEY_STAGES,
    WALL,
    WORKS_SKID,
    WORKS_WINCH,
    routeT,
    routeToWorld,
    routeU,
    valleyLayout,
    valleyLevel
} from '../../src/levels/valley.ts';
import { ACTION_DROP, neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { WINCH_PULL, drumHeightOf } from '../../src/sim/winch.ts';
import type { Winch } from '../../src/sim/winch.ts';
import { pose, quatRotate, vec3 } from '../../src/voxels/math.ts';

import { Player } from './play.ts';

beforeAll(() => initPhysics());

/**
 * The works winch (Epic 9, #86): a hoist frame over the retaining wall's lip, its rope down to a
 * heavy loading skid in the lower yard. Hooked and cranked, the skid's end rides up the wall's face
 * and the skid leans there as a ramp: beavers carry the bucket up it. The crate stair still works.
 * Players act by input (the Player helper); set-up places things (the crate stair, the bucket).
 */

/** The lane the skid lies in and the ramp stands in (across the road). */
const LANE = WORKS_SKID.t;
/** Off the hoist frame's side: where a beaver walks off the upper yard's edge (t). */
const SIDE = LANE + 2.6;
/** Over the lip: the skid's end past the wall's face and this far above the upper yard (m). */
const OVER_LIP = 0.2;
const overLip = (s: LabSim) => {
    const e = skidEnd(s);
    return routeU(e.x, e.z) > WALL.u && e.y > WALL.high + OVER_LIP;
};
/** Time ceilings (ticks; measured: crates 2,386, ramp alone 6,221, ramp as a pair 5,265; about 25% over). */
const CEIL = { crates: 3000, solo: 7800, duo: 6600 };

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

/** Set-up: the stage's crate stair against the wall (as the crates route builds it), the bucket full at the stage's start. */
function setUp(s: LabSim): void {
    const crate = (n: number, u: number, t: number, level: number) => {
        const w = routeToWorld(u, t);
        const e = s.entities.find((x) => x.name === `crate-${n}`)!;
        s.physics.place(e.id, pose(w.x, WALL.low + 0.26 + level * 0.5, w.z));
    };
    const su = WALL.u - 0.42;
    crate(0, su - 0.5, 0, 0);
    crate(1, su, 0, 0);
    crate(2, su, 0, 1);
    crate(3, su, 1, 0);
    const b = VALLEY_STAGES[4].bucket;
    s.physics.place(s.bucket.id, pose(b.x, b.y + 0.02, b.z));
    for (let i = 0; i < 60; i++) s.step(neutralCommand(s.tick));
}

function standAt(pl: Player, u: number, t: number): void {
    const w = routeToWorld(u, t);
    pl.s.placePlayer(w.x, w.z, ROUTE_YAW, pl.slot);
    pl.yaw = ROUTE_YAW;
    pl.pitch = 0;
    pl.step({}, 30);
}

/** By input: up the crate stair (hopping each step) onto the wall's coping. */
function climbStair(pl: Player): void {
    const s = pl.s;
    const su = WALL.u - 0.42;
    const start = routeToWorld(su - 1.4, 0);
    expect(pl.walkTo(start.x, start.z, 0.3, 1200), 'to the foot of the stair').toBe(true);
    for (const [u, y] of [
        [su - 0.5, WALL.low + 0.5],
        [su, WALL.low + 1],
        [WALL.u + 0.3, WALL.high]
    ] as const) {
        const w = routeToWorld(u, 0);
        for (
            let i = 0;
            i < 200 && !(Math.abs(routeU(pl.p.x, pl.p.z) - u) < 0.15 && pl.p.y > y - 0.05 && pl.p.grounded);
            i++
        ) {
            const dx = w.x - pl.p.x;
            const dz = w.z - pl.p.z;
            pl.yaw = Math.atan2(-dx, -dz);
            pl.step({
                moveZ: Math.min(0.6, Math.hypot(dx, dz) * 2),
                jump: pl.p.grounded && pl.p.y < y - 0.2 && i % 10 === 0
            });
        }
        pl.step({}, 20);
    }
    expect(pl.p.y, 'up on the wall').toBeGreaterThan(WALL.high - 0.05);
    void s;
}

/** By input: from the upper yard, at the hoist, look at its drum and grab (take the hook, or crank, or stop). */
function atHoist(pl: Player): void {
    const st = routeToWorld(WALL.u + 1.3, LANE);
    expect(pl.walkTo(st.x, st.z, 0.25, 1200), 'to the hoist').toBe(true);
    const d = drum();
    pl.lookAt(d.x, d.y, d.z, 20);
    pl.step({ grab: true });
    pl.step();
}

/** By input: off the upper yard's edge beside the hoist frame, down to the lower yard. */
function goDown(pl: Player): void {
    for (const [u, t] of [
        [WALL.u + 2.0, LANE],
        [WALL.u + 2.0, SIDE],
        [WALL.u - 1.4, SIDE]
    ] as const) {
        const w = routeToWorld(u, t);
        expect(pl.walkTo(w.x, w.z, 0.3, 1200), `down to u ${u}`).toBe(true);
    }
    expect(pl.p.y, 'in the lower yard').toBeLessThan(WALL.low + 0.1);
}

/** By input: carrying the hook, to the skid's wall-side end; look at it and grab (the hook goes in). */
function hookSkid(pl: Player): void {
    const e = skidEnd(pl.s);
    const by = routeToWorld(routeU(e.x, e.z) + 0.9, LANE);
    expect(pl.walkTo(by.x, by.z, 0.25, 1200), 'by the skid').toBe(true);
    const k = skidOf(pl.s);
    const o = quatRotate(k.pose.q, SKID_HALF.x - 0.2, SKID_HALF.y, 0, vec3());
    pl.lookAt(k.pose.p.x + o.x, k.pose.p.y + o.y, k.pose.p.z + o.z, 20);
    pl.step({ grab: true });
    pl.step();
}

/**
 * By input: at the hoist, crank until the skid's end is over the lip, then lift the pawl (Q): the rope
 * runs free and the skid comes to rest leaning on the wall's coping, a ramp. Ticks cranked.
 */
function crankUp(pl: Player): number {
    startCrank(pl);
    return finishCrank(pl);
}

/** By input: at the hoist, grab its crank (it winds on by itself while the beaver stays there). */
function startCrank(pl: Player): void {
    atHoist(pl);
    expect(worksWinch(pl.s).cranking, 'cranking').toBe(pl.slot);
}

/** By input: cranking on until the skid's end is over the lip, then the pawl lifted (Q). Ticks it took. */
function finishCrank(pl: Player): number {
    const w = worksWinch(pl.s);
    let n = 0;
    for (; n < 60 * 90 && !overLip(pl.s); n++) pl.step();
    const d = drum();
    pl.lookAt(d.x, d.y, d.z, 2);
    pl.step({ action: ACTION_DROP });
    pl.step({}, 60);
    expect(w.hooked, 'the pawl lifted: the hook back on the drum').toBe(-1);
    return n;
}

/** By input: with the bucket, to the ramp's foot and up it along its own line, onto the upper yard. */
function upRamp(pl: Player): void {
    // the ramp as it lies: its foot, and its line (level part) up towards the wall
    const k = skidOf(pl.s);
    const ax = quatRotate(k.pose.q, 1, 0, 0, vec3());
    const h = Math.hypot(ax.x, ax.z);
    const dir = { x: ax.x / h, z: ax.z / h };
    const lowEnd = { x: k.pose.p.x - ax.x * SKID_HALF.x, z: k.pose.p.z - ax.z * SKID_HALF.x };
    const foot = { x: lowEnd.x - dir.x * 1.0, z: lowEnd.z - dir.z * 1.0 };
    expect(pl.walkTo(foot.x, foot.z, 0.25, 1500), 'to the ramp’s foot').toBe(true);
    // (on past the hoist frame's posts, the way it faces, before turning anywhere)
    for (let n = 0; n < 900 && !(routeU(pl.p.x, pl.p.z) > WALL.u + 2.4 && pl.p.y > WALL.high - 0.1); n++) {
        // steer at the ramp's top end, then on up the road from there
        const top = skidEnd(pl.s);
        const tu = routeU(top.x, top.z);
        const u = routeU(pl.p.x, pl.p.z);
        const a = u < tu - 0.3 ? top : routeToWorld(u + 2, routeT(top.x, top.z));
        pl.yaw = Math.atan2(-(a.x - pl.p.x), -(a.z - pl.p.z));
        pl.step({ moveZ: 0.5 });
    }
    expect(pl.p.y, 'up the ramp').toBeGreaterThan(WALL.high - 0.1);
}

/** By input: picks up the bucket (standing a metre short of it, looking at it), then looks ahead. */
function pickUp(pl: Player): void {
    const b = pl.s.bucket.pose.p;
    const by = routeToWorld(routeU(b.x, b.z) - 1.0, routeT(b.x, b.z));
    expect(pl.walkTo(by.x, by.z, 0.25, 1500), 'by the bucket').toBe(true);
    expect(pl.grabBucket(), 'picked up').toBe(true);
    pl.pitch = 0;
    pl.step({}, 20);
}

/** Where a beaver sets the bucket down to wait while it works the winch: clear of the stair and the skid. */
const WAIT = { u: WALL.u - 7, t: -1.5 };

/** By input: carries the held bucket to WAIT and sets it down there. */
function setAside(pl: Player): void {
    const w = routeToWorld(WAIT.u, WAIT.t);
    expect(pl.walkTo(w.x, w.z, 0.4, 2400, 0.5), 'to set it aside').toBe(true);
    pl.step({ grab: true });
    for (let i = 0; i < 150 && pl.s.physics.heldIdOf(pl.slot) >= 0; i++) pl.step();
    pl.step({}, 30);
    expect(pl.s.physics.heldIdOf(pl.slot), 'set down').toBe(-1);
}

/** The stage's start, by the bucket. */
const START = { u: routeU(VALLEY_STAGES[4].bucket.x, VALLEY_STAGES[4].bucket.z) - 1.3, t: 1.8 };

/** By input: to the stage's flag with the bucket, set it down, and wait for the flag. */
function toFlag(pl: Player): void {
    const s = pl.s;
    // (inside the flag's square, clear of its post)
    const f = routeToWorld(CHECKPOINTS[4].u - 1.4, CHECKPOINTS[4].t + 0.8);
    pl.lookAt(f.x, pl.p.y + EYE_HEIGHT, f.z, 20);
    expect(pl.walkTo(f.x, f.z, 0.5, 2400, 0.5), 'to the flag').toBe(true);
    pl.step({ grab: true });
    for (let i = 0; i < 300 && s.progress.step === 4; i++) pl.step();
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
        const pl = new Player(s);
        const k = skidOf(s);
        const e = skidEnd(s);
        standAt(pl, routeU(e.x, e.z) + 1.0, LANE);
        const o = quatRotate(k.pose.q, SKID_HALF.x - 0.2, SKID_HALF.y, 0, vec3());
        pl.lookAt(k.pose.p.x + o.x, k.pose.p.y + o.y, k.pose.p.z + o.z, 20);
        pl.step({ grab: true });
        pl.step({}, 5);
        expect(s.physics.heldIdOf(0), 'grabbed').toBe(k.id);
        const p0 = { ...k.pose.p };
        for (let i = 0; i < 180; i++) pl.step({ moveZ: -1 });
        const moved = Math.hypot(k.pose.p.x - p0.x, k.pose.p.z - p0.z);
        console.log(
            `works skid: ${s.physics.bodies.get(k.id)!.body.mass().toFixed(0)} kg, moved ${moved.toFixed(3)} m by one grip in 3 s`
        );
        expect(moved).toBeLessThan(0.05);
    });

    it('cranked by input, the skid’s end rides up the wall and over the lip; the ratchet holds it there; let go, it rests on the coping as a ramp', () => {
        const s = run();
        setUp(s);
        const pl = new Player(s);
        const w = worksWinch(s);
        standAt(pl, WALL.u + 2.2, LANE);
        atHoist(pl);
        expect(w.carrying, 'took the hook').toBe(0);
        goDown(pl);
        hookSkid(pl);
        expect(w.hooked, 'hooked into the skid').toBe(skidOf(s).id);
        // (set-up: back up at the hoist; the climb is played in the routes below)
        standAt(pl, WALL.u + 2.2, LANE);
        let peak = 0;
        const t0 = s.tick;
        atHoist(pl);
        // halfway up, stop cranking and walk off: the ratchet holds what is wound
        for (let n = 0; n < 60 * 90 && skidEnd(s).y < WALL.low + 0.8; n++) {
            pl.step();
            peak = Math.max(peak, w.tension);
        }
        const d = drum();
        pl.lookAt(d.x, d.y, d.z, 2);
        pl.step({ grab: true });
        pl.step();
        expect(w.cranking, 'stopped').toBe(-1);
        const len = w.length;
        const mid = { ...skidEnd(s) };
        standAt(pl, WALL.u + 6, 0);
        pl.step({}, 300);
        expect(w.length, 'the ratchet holds the rope').toBe(len);
        expect(skidEnd(s).y, 'still hanging where it was').toBeGreaterThan(mid.y - 0.1);
        // on up, over the lip, and let go
        standAt(pl, WALL.u + 2.2, LANE);
        const crank = crankUp(pl);
        const took = s.tick - t0;
        const e = skidEnd(s);
        const k = skidOf(s);
        const along = quatRotate(k.pose.q, 1, 0, 0, vec3());
        const angle = (Math.asin(along.y) * 180) / Math.PI;
        peak = Math.max(peak, w.tension);
        console.log(
            `works haul: ${crank} ticks cranking to the lip (${took} with the pause); peak tension ${peak.toFixed(0)} N (the gearing's ${WINCH_PULL} N); at rest the end at u ${routeU(e.x, e.z).toFixed(2)}, ${(e.y - WALL.high).toFixed(2)} m over the upper yard; the ramp at ${angle.toFixed(1)}°`
        );
        expect(routeU(e.x, e.z), 'its end over the wall').toBeGreaterThan(WALL.u - 0.05);
        expect(e.y, 'resting on the coping').toBeGreaterThan(WALL.high + 0.1);
        expect(angle).toBeGreaterThan(28);
        expect(angle).toBeLessThan(40);
        expect(peak, 'under the gearing: it never stalled').toBeLessThan(WINCH_PULL);
        // it rests there on its own: 5 s on, it has not moved
        const at = { ...skidEnd(s) };
        pl.step({}, 300);
        const e2 = skidEnd(s);
        expect(Math.hypot(e2.x - at.x, e2.y - at.y, e2.z - at.z), 'at rest on the wall').toBeLessThan(0.01);
    }, 180_000);

    it('the bucket: the works hook won’t go into it', () => {
        const s = run();
        setUp(s);
        const pl = new Player(s);
        const w = worksWinch(s);
        standAt(pl, WALL.u + 2.2, LANE);
        atHoist(pl);
        goDown(pl);
        const b = s.bucket.pose.p;
        const by = routeToWorld(routeU(b.x, b.z) - 1.0, routeU(b.x, b.z) > 0 ? 1 : 0);
        pl.walkTo(by.x, by.z, 0.25, 1500);
        pl.lookAt(b.x, b.y + 0.2, b.z, 20);
        pl.step({ grab: true });
        pl.step();
        expect(w.hooked).toBe(-1);
        expect(w.carrying, 'still carrying the hook').toBe(0);
    }, 120_000);

    it('solo, by input: the crate route against the ramp route, both counted at the flag with the bucket’s water', () => {
        // the crates route: set on a crate, climb, lift it from the top, carry it to the flag
        const a = run();
        setUp(a);
        const pa = new Player(a);
        standAt(pa, START.u, START.t);
        const ta = a.tick;
        pickUp(pa);
        const ap = routeToWorld(WALL.u - 2.52, 1);
        expect(pa.walkTo(ap.x, ap.z, 0.3, 2400, 0.5), 'by the stair').toBe(true);
        const su = WALL.u - 0.42;
        const cw = routeToWorld(su, 1);
        pa.lookAt(cw.x, WALL.low + 1, cw.z, 20);
        const by = routeToWorld(su - 0.95, 1);
        pa.walkTo(by.x, by.z, 0.15, 600, 0.3);
        pa.lookAt(cw.x, WALL.low + 1, cw.z, 20);
        pa.step({}, 40);
        pa.step({ grab: true });
        for (let i = 0; i < 150 && a.physics.heldIdOf(0) >= 0; i++) pa.step();
        pa.step({}, 30);
        climbStair(pa);
        const edge = routeToWorld(WALL.u + 0.2, 0.8);
        pa.walkTo(edge.x, edge.z, 0.15, 600, 0.3);
        expect(pa.grabBucket(), 'reached from the top').toBe(true);
        pa.step({}, 30);
        toFlag(pa);
        const crates = { took: a.tick - ta, step: a.progress.step, litres: a.water.volume };
        // the ramp route: up the stair, take the hook, down, hook the skid, up the stair, crank, down,
        // pick up the bucket, up the ramp, to the flag
        const b = run();
        setUp(b);
        const pb = new Player(b);
        standAt(pb, START.u, START.t);
        const tb = b.tick;
        pickUp(pb);
        setAside(pb);
        climbStair(pb);
        atHoist(pb);
        expect(worksWinch(b).carrying).toBe(0);
        goDown(pb);
        hookSkid(pb);
        expect(worksWinch(b).hooked).toBe(skidOf(b).id);
        climbStair(pb);
        const crank = crankUp(pb);
        goDown(pb);
        pickUp(pb);
        upRamp(pb);
        toFlag(pb);
        const solo = { took: b.tick - tb, step: b.progress.step, litres: b.water.volume, crank };
        console.log(
            `works solo: crates ${crates.took} ticks (${crates.litres.toFixed(2)} L at the flag); ramp ${solo.took} ticks, ${solo.crank} of them cranking (${solo.litres.toFixed(2)} L)`
        );
        for (const r of [crates, solo]) {
            expect(r.step, 'the flag counted it').toBe(5);
            expect(r.litres).toBeGreaterThanOrEqual(FLAG_LITRES);
        }
        expect(crates.took).toBeLessThan(CEIL.crates);
        expect(solo.took).toBeLessThan(CEIL.solo);
        expect(a.progress.falls + b.progress.falls).toBe(0);
    }, 300_000);

    it('a pair, by input: one hooks the skid and fetches the bucket below while the other cranks above; up the ramp to the flag', () => {
        const s = run();
        setUp(s);
        // (each helper steps the world with the other standing still, looking where it looked)
        s.setSlotActive(1, true);
        const pls: Player[] = [];
        const send = (slot: number) => (c: PlayerCommand) => {
            const cs = pls.map((p) => neutralCommand(0, p.yaw, p.pitch));
            cs[slot] = c;
            s.step(cs[0], cs[1]);
        };
        for (let i = 0; i < 2; i++) pls.push(new Player(s, i, send(i)));
        const [below, above] = pls;
        standAt(below, START.u, START.t);
        standAt(above, START.u, START.t - 1.6);
        const t0 = s.tick;
        // above climbs the stair, takes the hook, walks it down and hooks the skid, climbs back and
        // starts cranking (the helpers step in turn: below stands still meanwhile)
        climbStair(above);
        atHoist(above);
        expect(worksWinch(s).carrying).toBe(1);
        goDown(above);
        hookSkid(above);
        expect(worksWinch(s).hooked).toBe(skidOf(s).id);
        climbStair(above);
        startCrank(above);
        const c0 = s.tick;
        // while the crank winds on, below brings the bucket up to wait by the ramp's foot
        pickUp(below);
        setAside(below);
        expect(overLip(s), 'still cranking when below is ready').toBe(false);
        expect(worksWinch(s).cranking).toBe(1);
        finishCrank(above);
        const crank = s.tick - c0;
        // (and steps aside, out of the ramp's way at the top)
        const aside = routeToWorld(WALL.u + 3, -2);
        expect(above.walkTo(aside.x, aside.z, 0.3, 900), 'out of the way').toBe(true);
        // below takes the bucket up the ramp
        pickUp(below);
        upRamp(below);
        toFlag(below);
        const took = s.tick - t0;
        console.log(`works duo: ${took} ticks, ${crank} cranking (${s.water.volume.toFixed(2)} L at the flag)`);
        expect(s.progress.step).toBe(5);
        expect(s.water.volume).toBeGreaterThanOrEqual(FLAG_LITRES);
        expect(took).toBeLessThan(CEIL.duo);
    }, 300_000);

    it('deterministic: the same haul twice gives the same skid, tick by tick', () => {
        const trace = () => {
            const s = run();
            setUp(s);
            const pl = new Player(s);
            standAt(pl, WALL.u + 2.2, LANE);
            atHoist(pl);
            goDown(pl);
            hookSkid(pl);
            standAt(pl, WALL.u + 2.2, LANE);
            atHoist(pl);
            const out: number[] = [];
            for (let n = 0; n < 600; n++) {
                pl.step();
                const k = skidOf(s).pose;
                out.push(k.p.x, k.p.y, k.p.z, k.q.x, k.q.y, k.q.z, k.q.w);
            }
            return out;
        };
        expect(trace()).toEqual(trace());
    }, 180_000);
});
