/**
 * Release playthroughs (#105): each level played solo from first step to last in one simulation,
 * by player commands (look, walk, jump, grab, let go), the way the tests in play.ts play. The only
 * placing is where a player starts (the spawn).
 *
 * - The tutorial: from the spawn, all eight steps.
 * - The timber yard: from the spawn, both beams carried over the creek, then the bucket. (The deck,
 *   nails and the ute over it are played by input in yard-bridge.test.ts.)
 * - The Valley: from the spawn, the one bucket carried through all seven stages to the flower, with
 *   the game's hazards on. Every beam over every crossing is fetched from its pile and laid by
 *   input (`layBeam` in valley-play.ts, its gaps from the terrain); the rain is waited out and the
 *   creek's flood beaten by having the bucket ready before the bridge is finished.
 * - Set PLAYTHROUGH_TRACE=1 to log each step of the Valley run.
 *
 * docs/releasing.md lists every release check.
 */

import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF, LONG_PLANK_HALF } from '../../src/assets/props.ts';
import { dataHeight } from '../../src/levels/data.ts';
import { tutorialLevel } from '../../src/levels/index.ts';
import { BRIDGE, BRIDGE_X, BUCKET_STUMP, YARD_GOAL, YARD_Y, timberYardLevel } from '../../src/levels/timber-yard.ts';
import { TUTORIAL_DATA } from '../../src/levels/tutorial.ts';
import {
    CHECKPOINTS,
    CREVASSE,
    DITCH,
    GORGE,
    SUMMIT_U,
    VALLEY_STAGES,
    roadT,
    routeToWorld,
    valleyLevel,
    yardToWorld
} from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import type { SimEntity } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { WATER } from '../../src/sim/water.ts';

import { Player } from './play.ts';
import {
    CREVASSE_AT,
    CULVERT,
    GORGE_AT,
    crevasseTwoCantilevers,
    gapsAt,
    gorgeByInput,
    layBeam,
    ut,
    walkUpRoad
} from './valley-play.ts';
import type { LaidBeam } from './valley-play.ts';
import {
    Actor,
    WAIT,
    act,
    climbStair,
    crankUp,
    downRamp,
    hookSkid,
    pickUp as worksPickUp,
    setAside,
    takeHook,
    toFlag,
    upRamp
} from './works-play.ts';

beforeAll(() => initPhysics());

/**
 * Time ceilings (seconds of game time) and water, set from measured runs. Each ceiling is the
 * measured time plus a quarter, rounded up to 5 s. In the Valley each stage may lose at most its
 * measured loss plus 0.5 L, counted from the litres in the bucket when it was picked up for that
 * stage; at the summit at most 0.5 L of what was carried is not poured. The tutorial and the yard,
 * one carry each from a full bucket, keep at least the litres measured less 1.5 L. The route is
 * changing (Epic 5's culvert, gorge and crevasse; Epic 9's winch-only Works), so these are
 * re-measured when it does.
 */
const MEASURED = {
    tutorial: { s: 98, litres: 7.96 },
    yard: { s: 55, litres: 10 },
    /** The Valley, stage by stage: game time and litres lost from pickup to flag (the summit: poured). */
    valley: [
        { s: 34, lost: 1.21 }, // spilt as it is lifted off the stump and walked down to the flag
        { s: 91, lost: 0 },
        { s: 209, lost: 0 },
        { s: 219, lost: 0 }, // the gorge built by input and nailed (gorgeByInput)
        { s: 74, lost: 0 }, // the works by its winch (works-play.ts), for the crate stair's 57 s
        { s: 248, lost: 0.04 }, // the crevasse as designed: two cantilevers, beam-10 carried round (D2)
        { s: 43, lost: 0 }
    ]
};
const LOSS_MARGIN = 0.5;
const ceiling = (s: number) => Math.ceil((s * 1.25) / 5) * 5;
const floor = (litres: number) => litres - 1.5;

/**
 * Carries what the player holds until it hangs over (x, z), steering with small steps (a held
 * thing swings if you hurry it); returns how far off it ended.
 */
function carryOver(p: Player, e: SimEntity, x: number, z: number, maxTicks = 1200): number {
    for (let i = 0; i < maxTicks; i++) {
        const b = e.pose.p;
        const ex = x - b.x;
        const ez = z - b.z;
        if (Math.hypot(ex, ez) < 0.12) break;
        const fx = -Math.sin(p.yaw);
        const fz = -Math.cos(p.yaw);
        const rx = Math.cos(p.yaw);
        const rz = -Math.sin(p.yaw);
        const clamp = (v: number) => Math.max(-0.35, Math.min(0.35, v));
        p.step({ moveX: clamp((ex * rx + ez * rz) * 0.8), moveZ: clamp((ex * fx + ez * fz) * 0.8) });
    }
    p.step({}, 20);
    return Math.hypot(x - e.pose.p.x, z - e.pose.p.z);
}

describe('release playthroughs, solo, by input', () => {
    it('the tutorial: from the spawn, all eight steps by input alone', () => {
        const s = new LabSim({ level: tutorialLevel });
        s.step(neutralCommand(0));
        s.fpActive = true;
        // where a player starts (the only placing in this run)
        s.placePlayer(TUTORIAL_DATA.spawn.x, TUTORIAL_DATA.spawn.z, TUTORIAL_DATA.spawn.yaw);
        const p = new Player(s);
        p.step({}, 20);
        const step = () => s.progress.step;
        const height = dataHeight(TUTORIAL_DATA);
        const named = (n: string) => s.entities.find((e) => e.name === n)!;

        // 1 look around
        p.lookAt(5, 1.5, 10.5, 40);
        p.lookAt(0, 1.2, 0, 40);
        expect(step(), 'looked around').toBe(1);
        // 2 walk to the sign
        expect(p.walkTo(0, 5.5)).toBe(true);
        expect(step(), 'at the sign').toBe(2);
        // 3 over the log (z 3): run at it and jump
        p.yaw = 0;
        for (let i = 0; i < 240 && p.p.z > 1.5; i++) p.step({ moveZ: 1, jump: p.p.z < 4 && p.p.grounded });
        expect(p.p.z, 'over the log').toBeLessThan(2.5);
        expect(step(), 'jumped').toBe(3);
        // 4 grab the crate
        const crate = s.cube;
        expect(p.walkTo(crate.pose.p.x, crate.pose.p.z + 1.4)).toBe(true);
        p.lookAt(crate.pose.p.x, crate.pose.p.y, crate.pose.p.z);
        p.step({ grab: true });
        p.step({}, 10);
        expect(s.physics.heldId, 'holding the crate').toBe(crate.id);
        expect(step(), 'grabbed').toBe(4);
        // 5 onto the pad, let go
        p.lookAt(-2.35, 0.3, -0.75, 40);
        const off5 = carryOver(p, crate, -2.35, -0.75);
        p.step({ grab: true });
        p.step({}, 120);
        expect(step(), `crate on the pad (carried to ${off5.toFixed(2)} m)`).toBe(5);
        // 6 the ball into the bin
        const ball = s.sphere;
        expect(p.walkTo(ball.pose.p.x + 1.2, ball.pose.p.z)).toBe(true);
        p.lookAt(ball.pose.p.x, ball.pose.p.y, ball.pose.p.z);
        p.step({ grab: true });
        p.step({}, 10);
        expect(s.physics.heldId, 'holding the ball').toBe(ball.id);
        p.lookAt(-2.3, 0.6, -5.8, 40);
        const off6 = carryOver(p, ball, -2.3, -5.8);
        p.step({ grab: true });
        p.step({}, 150);
        expect(step(), `ball in the bin (carried to ${off6.toFixed(2)} m)`).toBe(6);
        // 7 the plank across the ditch, then over it
        const plank = named('long-plank');
        const pk = plank.pose.p;
        expect(p.walkTo(pk.x, pk.z + LONG_PLANK_HALF.x + 0.4)).toBe(true);
        p.lookAt(pk.x, pk.y + 0.05, pk.z, 20);
        p.step({ grab: true });
        p.step({}, 30);
        expect(s.physics.heldId, 'holding the plank').toBe(plank.id);
        const ditch = TUTORIAL_DATA.features.find((f) => f.type === 'ditch') as { z1: number; width: number };
        const lipNear = ditch.z1 + ditch.width / 2 + 0.25;
        const lipFar = ditch.z1 - ditch.width / 2 - 0.25;
        p.lookAt(pk.x, height(0, lipNear + 1), lipFar - 3, 30);
        for (let i = 0; i < 900 && p.p.z > lipNear + 0.7 + 0.3; i++) p.step({ moveZ: 0.3 });
        p.step({}, 30);
        p.step({ grab: true });
        p.step({}, 120);
        p.pitch = 0;
        expect(p.walkTo(plank.pose.p.x, lipFar - 1.5, 0.3, 900, 0.5)).toBe(true);
        expect(step(), 'over the ditch').toBe(7);
        // 8 back over for the bucket, and carry it to the flag
        expect(p.walkTo(plank.pose.p.x, lipNear + 1, 0.3, 900, 0.5)).toBe(true);
        const bk = s.bucket.pose.p;
        expect(p.walkTo(bk.x, bk.z + 1)).toBe(true);
        expect(p.grabBucket(), 'holding the bucket').toBe(true);
        p.pitch = -0.35;
        expect(p.walkTo(plank.pose.p.x, lipNear + 1, 0.3, 900, 0.5)).toBe(true);
        expect(p.walkTo(plank.pose.p.x, lipFar - 1.5, 0.3, 900, 0.5)).toBe(true);
        expect(p.walkTo(0.8, -16)).toBe(true);
        p.step({ grab: true });
        p.step({}, 120);
        expect(step(), 'the bucket at the flag').toBe(8);
        expect(s.events.at(-1)?.text).toContain('Tutorial complete');
        expect(s.progress.falls).toBe(0);
        expect(s.tick / 60, 'the tutorial: game time').toBeLessThan(ceiling(MEASURED.tutorial.s));
        expect(s.water.volume, 'the tutorial: litres at the flag').toBeGreaterThan(floor(MEASURED.tutorial.litres));
        console.info(
            `the tutorial from the spawn: done in ${(s.tick / 60).toFixed(0)} s of game time, ${s.water.volume.toFixed(2)} L in the bucket`
        );
    }, 120_000);

    it('the timber yard: from the spawn, both beams over the creek and the bucket to the flag, by input alone', () => {
        const s = new LabSim({ level: timberYardLevel });
        s.step(neutralCommand(0));
        s.fpActive = true;
        const p = new Player(s);
        p.step({}, 60);
        const spawn = { x: s.player.x, z: s.player.z };
        const byName = (n: string) => s.entities.find((e) => e.name === n)!;
        /** Turns the view to (yaw, pitch) over k steps, as a mouse would. */
        const ease = (yaw: number, pitch: number, k: number) => {
            // the short way round (the view's yaw winds up as you walk about)
            const y0 = yaw + Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw));
            const p0 = p.pitch;
            for (let i = 1; i <= k; i++) {
                p.yaw = y0 + ((yaw - y0) * i) / k;
                p.pitch = p0 + ((pitch - p0) * i) / k;
                p.step();
            }
        };
        for (const [name, x] of [
            ['beam-0', BRIDGE_X - 0.12],
            ['beam-1', BRIDGE_X + 0.12]
        ] as const) {
            const beam = byName(name);
            // walk to just off the beam's +x end, face it (-x), and take it by that end on your shoulder
            expect(p.walkTo(beam.pose.p.x + 2.4, beam.pose.p.z, 0.06, 3000, 0.5), `to ${name}`).toBe(true);
            p.lookAt(beam.pose.p.x + 1.45, beam.pose.p.y, beam.pose.p.z, 40);
            p.step({}, 5);
            p.step({ grab: true });
            expect(s.physics.heldId, `holding ${name}`).toBe(beam.id);
            ease(p.yaw, -0.25, 40);
            p.step({}, 30);
            // turn to the creek: the beam turns with you and points out over the gap
            ease(0, -0.25, 120);
            for (let i = 0; i < 900 && Math.abs(s.player.x - x) > 0.05; i++)
                p.step({ moveX: (s.player.x > x ? -1 : 1) * Math.min(0.4, Math.abs(s.player.x - x) * 2 + 0.1) });
            for (let i = 0; i < 900 && s.player.z > BRIDGE.nearEdge + 0.4; i++) p.step({ moveZ: 0.5 });
            p.step({}, 30);
            ease(0, -0.7, 40);
            p.step({}, 30);
            p.step({ grab: true });
            p.step({}, 120);
            expect(s.physics.heldId).toBe(-1);
            // it rests on both abutments, level
            expect(Math.abs(beam.pose.p.z - BRIDGE.zc), `${name} across`).toBeLessThan(0.3);
            expect(Math.abs(beam.pose.p.y - (YARD_Y + 0.12)), `${name} level`).toBeLessThan(0.25);
        }
        // back to the stump for the bucket, over the bridge to the flag
        p.pitch = 0;
        expect(p.walkTo(BUCKET_STUMP.x, BUCKET_STUMP.z + 1)).toBe(true);
        expect(p.grabBucket(), 'holding the bucket').toBe(true);
        p.pitch = -0.2;
        expect(p.walkTo(BRIDGE_X, BRIDGE.nearEdge + 1)).toBe(true);
        expect(p.walkTo(BRIDGE_X, (YARD_GOAL.minZ + YARD_GOAL.maxZ) / 2, 0.3, 3000, 0.6)).toBe(true);
        p.step({ grab: true });
        p.step({}, 240);
        expect(s.progress.goalReached, 'the bucket at the flag').toBe(true);
        expect(s.water.volume).toBeGreaterThan(9.5);
        expect(s.progress.falls).toBe(0);
        expect(s.tick / 60, 'the yard: game time').toBeLessThan(ceiling(MEASURED.yard.s));
        console.info(
            `yard from the spawn (${spawn.x.toFixed(1)}, ${spawn.z.toFixed(1)}): done in ${(s.tick / 60).toFixed(0)} s of game time, ${s.water.volume.toFixed(2)} L`
        );
    }, 120_000);

    it('the Valley: from the spawn, one bucket through all seven stages to the flower, every crossing built by input', () => {
        const s = new LabSim({ level: valleyLevel });
        s.step(neutralCommand(0));
        s.fpActive = true;
        const p = new Player(s);
        p.step({}, 30);
        const stage = () => s.progress.step;
        const at = (u: number, t: number) => routeToWorld(u, t);
        const go = (w: { x: number; z: number }, what: string, near = 0.3, speed = 0.6) => {
            const ok = p.walkTo(w.x, w.z, near, 2400, speed);
            expect(
                ok,
                `${what}: to ${JSON.stringify(ut(w))}, at ${JSON.stringify(ut(s.player))} y ${s.player.y.toFixed(2)}, falls ${s.progress.falls}`
            ).toBe(true);
        };
        const trace = process.env.PLAYTHROUGH_TRACE ? (l: string) => console.info(l) : undefined;
        /**
         * Lays the beams named over a crossing's gaps, two side by side over each, by input; each must
         * span its gap (both ends on the rims), square with the road. Returns the middle line of what
         * was built (where a player then walks).
         */
        const build = (
            cu: number,
            names: string[],
            gaps = gapsAt(cu),
            lanes = [roadT(cu) - 0.12, roadT(cu) + 0.12],
            /** What each beam must bear across, where that isn't the gap itself (the culvert's seat faces). */
            spans = gaps
        ) => {
            const laid: LaidBeam[] = [];
            let n = 0;
            for (const [gi, g] of gaps.entries())
                for (const [i, lane] of lanes.entries()) {
                    const span = spans[gi];
                    // the second beam beside the first as it lies (on top of it, it slides off)
                    const t = i === 0 ? lane : laid[laid.length - 1].t + (lanes[1] - lanes[0]);
                    // (set down and taken again before the first rim: the second span's are carried over the first)
                    const b = layBeam(p, names[n++], g, t, trace, gaps[0][0] - 3.5);
                    trace?.(b.line);
                    built.push(b.line);
                    laid.push(b);
                    // the beam is 3.2 m: its middle within (3.2 - gap) / 2 of the gap's, less 0.15 m on each rim
                    const slack = (2 * BEAM_HALF.x - (span[1] - span[0])) / 2 - 0.15;
                    expect(Math.abs(b.u - (span[0] + span[1]) / 2), `${b.line}: spans the gap`).toBeLessThan(slack);
                    expect(Math.abs(b.t - t), `${b.line}: in its lane`).toBeLessThan(0.2);
                    expect(b.skew, `${b.line}: square with the road`).toBeLessThan(0.1);
                }
            return laid.reduce((a, b) => a + b.t, 0) / laid.length;
        };
        const built: string[] = [];
        /** Litres in the bucket when it was last picked up (a stage's loss is counted from there). */
        let picked = s.water.volume;
        if (trace) {
            const send = p.send;
            let v = s.water.volume;
            p.send = (c) => {
                send(c);
                if (Math.abs(s.water.volume - v) > 0.5) {
                    const b = s.bucket.pose.p;
                    trace(
                        `tick ${s.tick}: ${v.toFixed(2)} -> ${s.water.volume.toFixed(2)} L, bucket ${JSON.stringify(ut(b))} y ${b.y.toFixed(2)} up ${s.bucket.pose.q ? JSON.stringify(s.bucket.pose.q) : ''}, player ${JSON.stringify(ut(s.player))}, held ${s.physics.heldIdOf(0)}, last event ${s.events.at(-1)?.text}`
                    );
                    v = s.water.volume;
                }
            };
        }
        /** Walks up to the bucket (to 1.1 m short of it, from where the player is) and picks it up, then looks up the road. */
        const pickUp = () => {
            const b = ut(s.bucket.pose.p);
            // from down the road, by a lane 1.4 m to its side (coming back past it from up the road,
            // a straight walk would knock it over)
            const side = at(b.u - 2.5, b.t - 1.4);
            p.walkTo(side.x, side.z, 0.3, 2400, 0.6);
            go(at(b.u - 2.5, b.t), 'below the bucket', 0.3, 0.6);
            go(at(b.u - 1.1, b.t), 'to the bucket', 0.25, 0.5);
            idle();
            const got = p.grabBucket();
            expect(
                got,
                `holding the bucket (bucket ${JSON.stringify(ut(s.bucket.pose.p))} y ${s.bucket.pose.p.y.toFixed(2)}, player ${JSON.stringify(ut(s.player))} y ${s.player.y.toFixed(2)}, held ${s.physics.heldIdOf(0)})`
            ).toBe(true);
            picked = s.water.volume;
            trace?.(`picked up at u ${b.u.toFixed(1)}: ${s.water.volume.toFixed(2)} L`);
            const ahead = at(b.u + 4, roadT(b.u + 4));
            p.lookAt(ahead.x, s.player.y + EYE_HEIGHT, ahead.z, 30);
        };
        /** Sets the bucket down, then steps back, aside and past it (walking on would knock it over). */
        /** Where the bucket was last set down, with what was in it then. */
        let left: { site: string; litres: number } | null = null;
        /** Litres lost while the bucket waited where it was set down, each time it is taken again. */
        const idleLost: string[] = [];
        const idle = () => {
            if (!left) return;
            const lost = left.litres - s.water.volume;
            idleLost.push(`${left.site} ${lost.toFixed(2)} L`);
            trace?.(`taken again at ${left.site}: ${lost.toFixed(2)} L lost while it waited`);
            // (measured 0.00 at every site: nothing knocks it while it waits)
            expect(lost, `${left.site}: litres lost while the bucket waited there`).toBeLessThan(0.1);
            left = null;
        };
        /** Set-downs where the bucket was still swinging when the wait ran out (logged, not failed). */
        const unsettled: string[] = [];
        const setDown = (site: string) => {
            // stood still until the bucket hangs still (tilted under 10 degrees, turning slower than 0.3
            // rad/s), 3 s at most: set down mid-swing, it tips a few degrees further and spills
            const bb = s.physics.bodies.get(s.bucket.id)!.body;
            const still = () => {
                const q = bb.rotation();
                const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
                const w = bb.angvel();
                return Math.acos(Math.min(1, upY)) < (10 * Math.PI) / 180 && Math.hypot(w.x, w.y, w.z) < 0.3;
            };
            let waited = 0;
            for (; waited < 180 && !still(); waited++) p.step();
            if (!still()) {
                const l = `${site}: the bucket still swinging after 3 s, set down anyway`;
                unsettled.push(l);
                trace?.(l);
            } else trace?.(`${site}: set down after ${waited} ticks' wait for the bucket to hang still`);
            p.step({ grab: true });
            p.step({}, 150);
            left = { site, litres: s.water.volume };
            const b = ut(s.bucket.pose.p);
            const me = ut(s.player);
            // (best effort: where something is in the way, the litres at the next flag tell)
            const aside = at(me.u - 0.6, b.t - 1.4);
            p.walkTo(aside.x, aside.z, 0.3, 600, 0.4);
            const past = at(b.u + 1.2, b.t - 1.4);
            p.walkTo(past.x, past.z, 0.3, 600, 0.5);
        };
        /** Walks up the road holding the bucket, over a crossing (`cu`) straight along the bridge. */
        const walkRoad = (to: number, cu = NaN, mid = roadT(cu), half = 6) => {
            // the bridge's line within `half` of the crossing, easing back to the road's over the next 4 m
            // (a step from one to the other is a sharp turn, and the bucket swings out over its rim)
            const lane = (u: number) => {
                const k = Math.max(0, Math.min(1, (Math.abs(u - cu) - half) / 4));
                return Number.isNaN(cu) ? roadT(u) : mid + (roadT(u) - mid) * k;
            };
            // (easing in over the last 1.2 m: stopped dead, the bucket swings)
            const n0 = walkUpRoad(p, to - 1.2, lane, { moveZ: 0.6 });
            const n = n0 < 0 ? n0 : walkUpRoad(p, to, lane, { moveZ: 0.3 });
            expect(
                n,
                `up the road to u ${to}: at ${JSON.stringify(ut(s.player))} y ${s.player.y.toFixed(2)}, ${s.water.volume.toFixed(2)} L, falls ${s.progress.falls}, held ${s.physics.heldIdOf(0)}; beams ${s.entities
                    .filter((e) => /^beam-/.test(e.name))
                    .map((e) => `${e.name} ${JSON.stringify(ut(e.pose.p))} y ${e.pose.p.y.toFixed(2)}`)
                    .join(', ')}`
            ).toBeGreaterThanOrEqual(0);
            p.step({}, 30);
            trace?.(`walked to u ${to}: ${s.water.volume.toFixed(2)} L, pitch ${p.pitch.toFixed(2)}`);
        };
        const log: string[] = [];
        let from = s.tick;
        const done = (k: number) => {
            expect(
                stage(),
                `${VALLEY_STAGES[k].name} done (bucket ${JSON.stringify(ut(s.bucket.pose.p))}, ${s.water.volume.toFixed(2)} L, player ${JSON.stringify(ut(s.player))}, falls ${s.progress.falls})`
            ).toBe(k + 1);
            expect(s.water.volume, `${VALLEY_STAGES[k].name}: the flag's litres`).toBeGreaterThanOrEqual(
                VALLEY_STAGES[k].minLitres ?? 0
            );
            expect(picked - s.water.volume, `${VALLEY_STAGES[k].name}: litres lost since picked up`).toBeLessThan(
                MEASURED.valley[k].lost + LOSS_MARGIN
            );
            expect((s.tick - from) / 60, `${VALLEY_STAGES[k].name}: game time`).toBeLessThan(
                ceiling(MEASURED.valley[k].s)
            );
            log.push(
                `${VALLEY_STAGES[k].name} ${((s.tick - from) / 60).toFixed(0)} s, ${s.water.volume.toFixed(2)} L (lost ${(picked - s.water.volume).toFixed(2)} L since picked up)`
            );
            from = s.tick;
        };

        // 0 the Timber Yard: the bucket from its stump to the flag by the old bridge
        const stump = yardToWorld(BUCKET_STUMP.x, BUCKET_STUMP.z);
        go({ x: stump.x + 1, z: stump.z }, 'to the stump', 0.25, 0.5);
        expect(p.grabBucket(), 'holding the bucket').toBe(true);
        picked = s.water.volume;
        go(at(CHECKPOINTS[0].u, CHECKPOINTS[0].t), 'to the first flag');
        setDown('the first flag');
        done(0);

        // 1 Shallow Creek: a finished bridge sets off the flood (#72), whose counterplay is the bucket
        // over before the peak: so the bucket first, to the bank beside the bridge's line,
        // then both beams over the creek, then straight over with the bucket, held high (on the abutment
        // itself, its edge tips the bucket over)
        const creekGap: [number, number] = [
            ut(yardToWorld(BRIDGE_X, BRIDGE.nearFace)).u,
            ut(yardToWorld(BRIDGE_X, BRIDGE.farFace)).u
        ];
        const creekT = (dx: number) => ut(yardToWorld(BRIDGE_X + dx, BRIDGE.zc)).t;
        pickUp();
        go(at(creekGap[0] - 3, creekT(0) - 1.6), 'the bucket to the bank by the bridge', 0.25, 0.5);
        setDown('the creek bank');
        const creekLane = build(0, ['beam-0', 'beam-1'], [creekGap], [creekT(-0.12), creekT(0.12)]);
        const sirenAt = s.tick;
        const nb = ut(s.bucket.pose.p);
        go(at(nb.u, nb.t + 1.1), 'back to the bucket', 0.2, 0.6);
        idle();
        expect(p.grabBucket(), 'holding the bucket').toBe(true);
        picked = s.water.volume;
        p.pitch = -0.1;
        go(at(creekGap[0] - 1.2, creekLane), 'onto the bridge line', 0.25, 0.8);
        go(at(creekGap[1] + 1.5, creekLane), 'over the creek', 0.3, 1);
        trace?.(
            `over the creek ${((s.tick - sirenAt) / 60).toFixed(1)} s after the bridge was finished (flood phase ${s.hazards.floodPhase}), ${s.water.volume.toFixed(2)} L`
        );
        go(at(CHECKPOINTS[1].u, CHECKPOINTS[1].t), 'to the far-bank flag');
        setDown('the far-bank flag');
        done(1);

        // 2 Forest Road: two long beams from the log dump over the culvert, side by side on its old
        // right-hand headwalls (D1: on the road the culvert is wider than a beam)
        const cl = CULVERT.lane(CULVERT.mid);
        const culvertLane = build(
            DITCH.u,
            ['beam-2', 'beam-3'],
            [[CULVERT.gap[0], CULVERT.gap[1]]],
            [cl - 0.11, cl + 0.11],
            [[CULVERT.seats.near, CULVERT.seats.far]]
        );
        pickUp();
        walkRoad(CHECKPOINTS[2].u, DITCH.u, culvertLane, 4);
        setDown('the culvert flag');
        done(2);

        // 3 the Gorge: alone from the near side, Epic 5's lever with every piece nailed (gorgeByInput):
        // a cantilever from the near rim, the pier beam laid from its tip and nailed to the pier, a beam
        // from the pier beam onto the far rim nailed into it. (Nailed, the river's surge leaves it be.)
        const gb = gorgeByInput(p, trace);
        built.push(...gb.lines);
        expect(gb.nails, `the gorge's nails (${gb.refusals.join(', ')})`).toEqual({
            near: 4,
            pier: 3,
            toPier: 4,
            far: 3
        });
        pickUp();
        walkRoad(GORGE_AT.near - 3, GORGE.u, gb.t);
        go(at(GORGE_AT.near - 2.2, gb.t), 'lined up on the gorge bridge', 0.06, 0.4);
        const beyond = at(GORGE_AT.far + 2, gb.t);
        p.lookAt(beyond.x, s.player.y + EYE_HEIGHT, beyond.z, 30);
        walkRoad(CHECKPOINTS[3].u, GORGE.u, gb.t);
        setDown('the gorge flag');
        done(3);

        // 4 the Old Industrial Works, by its winch (Epic 9, #86), alone, as works-winch.test plays it
        // (works-play.ts): the bucket carried to the works and set aside, the lowered hook taken and
        // hooked into the skid, up the operator's steps, cranked up into a ramp and let go, down it, and
        // the bucket up it to the flag
        pickUp();
        walkRoad(WAIT.u - 3);
        const a = new Actor(s);
        a.yaw = p.yaw;
        a.pitch = p.pitch;
        act(
            a,
            (function* () {
                yield* setAside(a);
                yield* takeHook(a);
                yield* hookSkid(a);
                yield* climbStair(a);
                yield* crankUp(a);
                yield* downRamp(a);
                yield* worksPickUp(a);
                yield* upRamp(a);
                yield* toFlag(a);
            })()
        );
        p.yaw = a.yaw;
        p.pitch = a.pitch;
        done(4);
        // (the winch route's toFlag set it down at the works flag)
        left = { site: 'the works flag', litres: s.water.volume };

        // 5 Mountain Approach: the crevasse as Epic 5 designed it (D2), alone, by input
        // (crevasseTwoCantilevers): a cantilever off the near rim, 4 nails spread; beam-10 carried round
        // over the boulders to the far bank and laid as a cantilever off the far rim, 4 nails spread;
        // their tips meet in the middle
        const cv = crevasseTwoCantilevers(p, trace);
        built.push(...cv.lines);
        expect(cv.nails, `the two cantilevers' nails (${cv.refusals.join(', ')})`).toEqual({ near: 4, far: 4 });
        expect(Math.abs(cv.tips.far - cv.tips.near), `the tips meet (${cv.lines.at(-2)})`).toBeLessThan(0.1);
        const cracks = () => s.events.filter((e) => e.kind === 'break' || e.kind === 'creak').length;
        pickUp();
        // (the near cantilever's back end lies 0.19-0.22 m over the rim, pivoting on the edge's lip:
        // the bucket goes up onto it at this walk on the controller's step-up, 0.26 m with the bucket, #180)
        walkRoad(CREVASSE_AT.near - 3, CREVASSE.u, cv.t);
        // lined up on the beams' line (0.2 m wide) before stepping on
        go(at(CREVASSE_AT.near - 2.2, cv.t), 'lined up on the crevasse bridge', 0.06, 0.4);
        const over = at(CREVASSE_AT.far + 2, cv.t);
        p.lookAt(over.x, s.player.y + EYE_HEIGHT, over.z, 30);
        const before = cracks();
        walkRoad(CHECKPOINTS[5].u, CREVASSE.u, cv.t);
        expect(cracks() - before, 'no creak or break with the bucket on the crevasse bridge').toBe(0);
        setDown('the crevasse flag');
        done(5);

        // 6 Flower Summit: up to the ring of stones and pour
        pickUp();
        walkRoad(SUMMIT_U - 4);
        go(at(SUMMIT_U - 2.4, 0), 'to the ring of stones');
        const f = VALLEY_STAGES[6].flower!;
        p.lookAt(f.x, s.player.y + EYE_HEIGHT - 0.3, f.z, 40);
        p.step({}, 60);
        const carried = s.water.volume;
        p.togglePour();
        for (let i = 0; i < 900 && !s.progress.goalReached; i++) p.step();
        expect(s.progress.goalReached, 'the flower watered').toBe(true);
        expect(s.water.poured).toBeGreaterThan(WATER.minDelivery);
        expect(s.events.filter((e) => e.kind === 'goal')).toHaveLength(1);
        expect(carried - s.water.poured, 'Flower Summit: litres carried but not poured').toBeLessThan(
            MEASURED.valley[6].lost + LOSS_MARGIN
        );
        expect((s.tick - from) / 60, 'Flower Summit: game time').toBeLessThan(ceiling(MEASURED.valley[6].s));
        const total = MEASURED.valley.reduce((a, m) => a + m.s, 0);
        expect(s.tick / 60, 'the whole Valley: game time').toBeLessThan(ceiling(total));
        log.push(
            `Flower Summit ${((s.tick - from) / 60).toFixed(0)} s, carried ${carried.toFixed(1)} L, poured ${s.water.poured.toFixed(1)} L`
        );
        console.info(
            `the Valley, one run, ${(s.tick / 60).toFixed(0)} s of game time: ${log.join('; ')}; falls ${s.progress.falls}; ${s.events.filter((e) => e.kind === 'hazard').length} hazard warnings on the way; set down still swinging: ${unsettled.length ? unsettled.join(', ') : 'none'}; lost while waiting where set down: ${idleLost.join(', ')}\n  ${built.join('\n  ')}`
        );
        expect(s.progress.falls).toBe(0);
    }, 1_800_000);
});
