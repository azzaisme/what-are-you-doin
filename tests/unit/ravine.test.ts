/**
 * The ravine (Epic 11, #176; ADR 0016): 16 m across the road past the works, too wide for timber,
 * crossed by input on its designed rope bridge (tests/unit/ravine-helpers.ts), solo and duo, with
 * the bucket. Players act by input (the Player helper, or commands for two at once); set-up places
 * things (where players stand, the bucket, the bridge).
 */
import { beforeAll, describe, expect, it } from 'vitest';

import {
    RAVINE,
    RAVINE_PILE,
    ROUTE_YAW,
    VALLEY_STAGES,
    ravinePlank,
    routeT,
    routeToWorld,
    routeU,
    valleyLevel
} from '../../src/levels/valley.ts';
import { ACTION_RESET_PROPS, ACTION_ROPE, ACTION_ROPE_ALT, neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { ROPE } from '../../src/sim/joints/rope.ts';
import { EXTRA_BEAMS } from '../../src/sim/lab-entities.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { PLAYER_ROPE } from '../../src/sim/rope-tool.ts';
import { pose, quatRotate } from '../../src/voxels/math.ts';

import { aim } from './bridge-helpers.ts';
import { Player } from './play.ts';
import { FAR_RIM, NEAR_RIM, deckLineAt, ravineBridge } from './ravine-helpers.ts';
import type { RavineBridge } from './ravine-helpers.ts';
import { hAt } from './valley-play.ts';

beforeAll(() => initPhysics());

/** The Valley at stage 6 (the ravine and the crevasse), hazards off, the bucket at its start. */
function stage6(): LabSim {
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = 5;
    const b = VALLEY_STAGES[5].bucket;
    s.physics.place(s.bucket.id, pose(b.x, b.y + 0.02, b.z));
    for (let k = 0; k < 30; k++) s.step(neutralCommand(s.tick + 1));
    return s;
}

/**
 * The five variations, fixed before any run (as the other crossings'): how far off the bridge's
 * line the beaver walks (m), how fast (Player.walkTo's speed), and how long it waits after the
 * bridge is built (ticks).
 */
const VARIANTS = [
    { name: 'on the line', across: 0, speed: 0.6, wait: 0 },
    { name: '3 cm right', across: 0.03, speed: 0.6, wait: 0 },
    { name: '3 cm left, half a second on', across: -0.03, speed: 0.5, wait: 30 },
    { name: 'brisk', across: 0, speed: 0.75, wait: 0 },
    { name: '2 cm right, slow, 1.5 s on', across: 0.02, speed: 0.4, wait: 90 }
] as const;
type Variant = (typeof VARIANTS)[number];

/** The ropes' most tension and the bridge's lowest deck point while it is crossed. */
interface Watch {
    tension: number;
    low: number;
    snaps: number;
    breaks: number;
}

function watch(s: LabSim, br: RavineBridge, w: Watch): void {
    for (const r of s.ropes.ropes()) w.tension = Math.max(w.tension, r.tension);
    for (const id of br.segments) w.low = Math.min(w.low, s.physics.bodies.get(id)!.body.translation().y);
}

const GAP = Number(process.env.GAP ?? 1.5);
const along = (u: number, t: number) => routeToWorld(u, t);

/**
 * By input: player 0 picks up the bucket at the stage's start, walks to the near rim, over the bridge
 * on its line (offset `v.across`) and on past the far rim. Returns whether the bucket got over (held,
 * past the far rim, up on the ground) and what the bridge did.
 */
function carrySolo(s: LabSim, br: RavineBridge, v: Variant, pl: Player = new Player(s)) {
    s.step(neutralCommand(s.tick + 1));
    for (let k = 0; k < v.wait; k++) s.step(neutralCommand(s.tick + 1));
    const b = s.bucket.pose.p;
    const bu = routeU(b.x, b.z);
    const st = along(bu - 1.1, routeT(b.x, b.z));
    s.placePlayer(st.x, st.z, ROUTE_YAW);
    pl.yaw = ROUTE_YAW;
    pl.step({}, 20);
    expect(pl.grabBucket(), 'picked up the bucket').toBe(true);
    const ahead = along(bu + 4, br.t);
    pl.lookAt(ahead.x, s.player.y + EYE_HEIGHT, ahead.z, 30);
    const w: Watch = { tension: 0, low: Infinity, snaps: 0, breaks: 0 };
    const send0 = pl.send;
    let told = false;
    const rimY = hAt(NEAR_RIM - 1, br.t);
    pl.send = (c) => {
        send0(c);
        watch(s, br, w);
        if (!told && s.player.y < rimY - 1.5) {
            told = true;
            const desc = (id: number) => {
                const b = s.physics.bodies.get(id)!.body;
                const p = b.translation();
                const q = b.rotation();
                const up = { x: 0, y: 0, z: 0 };
                // (the beam's thickness axis: how far it has rolled from upright)
                quatRotate(q, 0, 0, 1, up);
                return `u ${routeU(p.x, p.z).toFixed(2)} t ${routeT(p.x, p.z).toFixed(2)} y ${p.y.toFixed(2)} up.y ${up.y.toFixed(2)}`;
            };
            console.log(
                `FELL at u ${routeU(s.player.x, s.player.z).toFixed(2)} t ${routeT(s.player.x, s.player.z).toFixed(2)}; far cantilever ${desc(br.cantilevers[1])}; last segment ${desc(br.segments.at(-1)!)}; near cantilever ${desc(br.cantilevers[0])}`
            );
        }
    };
    // to the near rim, then over: steering each tick at a point a metre ahead on the deck piece
    // there (as a player follows the deck), `v.across` off its line
    let furthest = -Infinity;
    const start = along(NEAR_RIM - 2, br.t + v.across);
    let ok = pl.walkTo(start.x, start.z, 0.3, 1500, v.speed);
    const end = FAR_RIM + 2.5;
    for (let n = 0; ok && n < 60 * 120; n++) {
        const u = routeU(s.player.x, s.player.z);
        furthest = Math.max(furthest, u);
        if (u >= end) break;
        if (process.env.DBG && br.cross.length && u > Number(process.env.DBG) && u < Number(process.env.DBG) + 2.5 && n % 4 === 0) {
            const d = (id: number) => { const b2 = s.physics.bodies.get(id)!.body; const q = b2.translation(); const zz = { x: 0, y: 0, z: 0 }; quatRotate(b2.rotation(), 0, 0, 1, zz); const ax = { x: 0, y: 0, z: 0 }; quatRotate(b2.rotation(), 1, 0, 0, ax); return `${routeU(q.x, q.z).toFixed(2)}/${routeT(q.x, q.z).toFixed(2)}/${q.y.toFixed(2)}/r${zz.y.toFixed(2)}/a${ax.y.toFixed(2)}`; };
            const k = Math.max(0, Math.min(5, Math.floor((u - 130.3) / 2.4)));
            const bay = (j: number) => (j < 0 || j > 5 ? '' : `| bay${j} c ${d(br.cross[j])} A ${d(br.segments[2 * j])} B ${d(br.segments[2 * j + 1])}`);
            console.log('DBG', n, 'me', u.toFixed(2), routeT(s.player.x, s.player.z).toFixed(2), s.player.y.toFixed(2), 'bucket', routeU(s.bucket.pose.p.x, s.bucket.pose.p.z).toFixed(2), s.bucket.pose.p.y.toFixed(2), 'held', s.physics.heldIdOf(0), 'tgt', deckLineAt(s, br, u + 1).toFixed(2), bay(k - 1), bay(k), bay(k + 1));
        }
        if (s.player.y < hAt(NEAR_RIM - 1, br.t) - 1.5) {
            if (process.env.DBG) console.log('DBG out', n, u, s.player.y, hAt(NEAR_RIM - 1, br.t));
            if (process.env.DBG) for (const id of [...br.segments, ...br.cross]) { const b2 = s.physics.bodies.get(id)!.body; const q = b2.translation(); const ax = { x: 0, y: 0, z: 0 }; const zz = { x: 0, y: 0, z: 0 }; quatRotate(b2.rotation(), 1, 0, 0, ax); quatRotate(b2.rotation(), 0, 0, 1, zz); if (Math.abs(routeU(q.x, q.z) - u) < 3) console.log('  piece', id, routeU(q.x, q.z).toFixed(2), routeT(q.x, q.z).toFixed(2), q.y.toFixed(2), 'ax.y', ax.y.toFixed(2), 'up.y', zz.y.toFixed(2)); }
            ok = false;
            break;
        }
        const a = along(u + 1, deckLineAt(s, br, u + 1) + v.across);
        pl.yaw = Math.atan2(-(a.x - s.player.x), -(a.z - s.player.z));
        // (onto the near cantilever's back end at a walk at least: a beaver slower than that
        // doesn't make the 0.17 m step up onto a beam, as forestry-followups' crossings; then the
        // variation's own pace)
        pl.step({ moveZ: u < NEAR_RIM - 1.8 ? Math.max(v.speed, 0.5) : v.speed });
    }
    pl.step({}, 60);
    w.snaps = s.events.filter((e) => e.kind === 'rope' && e.text.startsWith('Snap')).length;
    w.breaks = s.events.filter((e) => e.kind === 'break').length;
    const p = s.bucket.pose.p;
    const held = s.physics.heldIdOf(0) === s.bucket.id;
    return {
        over: held && routeU(p.x, p.z) > FAR_RIM + 0.5 && p.y > hAt(FAR_RIM + 1, br.t) - 0.5,
        furthest,
        falls: s.progress.falls,
        ...w
    };
}

describe('the ravine (#176): 16 m, too wide for timber, bridged with rope', { timeout: 1_800_000 }, () => {
    it('is 16 m rim to rim on the bridge line, its bed 4 m down; its pile is the designed deck’s timber; a props reset puts it back', () => {
        const s = stage6();
        let near = NaN;
        let far = NaN;
        const rim = hAt(NEAR_RIM - 1, RAVINE.line);
        for (let u = NEAR_RIM - 2; u < FAR_RIM + 2; u += 0.01) {
            const low = hAt(u, RAVINE.line) < rim - 0.5;
            if (low && Number.isNaN(near)) near = u;
            if (!low && !Number.isNaN(near) && Number.isNaN(far)) far = u;
        }
        console.log(
            `ravine: ${(far - near).toFixed(2)} m across (u ${near.toFixed(2)}..${far.toFixed(2)}), rims ${rim.toFixed(2)} / ${hAt(FAR_RIM + 0.6, RAVINE.line).toFixed(2)}, bed ${hAt(RAVINE.u, RAVINE.line).toFixed(2)}`
        );
        expect(far - near).toBeGreaterThan(15.8);
        expect(far - near).toBeLessThan(16.2);
        expect(rim - hAt(RAVINE.u, RAVINE.line)).toBeGreaterThan(3.8);
        // the pile: the sawmill's four spare beams and fifteen planks, and the ravine's six, in play
        // from the start
        const pile = [
            ...Array.from({ length: RAVINE_PILE.beams }, (_, n) => `beam-${EXTRA_BEAMS + n}`),
            ...Array.from({ length: RAVINE_PILE.planks }, (_, n) => ravinePlank(n))
        ].map((name) => s.entities.find((e) => e.name === name)!);
        for (const e of pile) {
            expect(e.visible, e.name).toBe(true);
            expect(Math.abs(routeU(e.pose.p.x, e.pose.p.z) - 122.5), e.name).toBeLessThan(3);
        }
        // moved off, then a props reset: back on the pile (not into the sawmill's pool)
        const beam = s.physics.bodies.get(pile[0].id)!;
        const away = along(110, 0);
        s.physics.place(pile[0].id, pose(away.x, hAt(110, 0) + 0.3, away.z));
        for (let k = 0; k < 30; k++) s.step(neutralCommand(s.tick + 1));
        s.step({ ...neutralCommand(s.tick + 1), action: ACTION_RESET_PROPS });
        for (let k = 0; k < 30; k++) s.step(neutralCommand(s.tick + 1));
        expect(beam.enabled).toBe(true);
        expect(pile[0].visible).toBe(true);
        expect(Math.abs(routeU(pile[0].pose.p.x, pile[0].pose.p.z) - 122.5)).toBeLessThan(3);
    });

    it('the designed rope bridge, carried over solo by input: 5 of 5', () => {
        const rows: string[] = [];
        const results: { v: Variant; r: ReturnType<typeof carrySolo> }[] = [];
        for (const v of VARIANTS) {
            const s = stage6();
            const br = ravineBridge(s);
            expect(br.ropes).toBeLessThanOrEqual(ROPE.maxTotal);
            const before = [...s.joints.graph.connections()].map((c) => ({
                id: c.id,
                a: c.a,
                b: c.b,
                n: c.nails.length
            }));
            const r = carrySolo(s, br, v);
            const gone = before.filter(
                (c) => !s.joints.graph.get?.(c.id) && ![...s.joints.graph.connections()].some((x) => x.id === c.id)
            );
            const name = (id: number) => (id < 0 ? 'ground' : s.entities.find((e) => e.id === id)?.name);
            if (gone.length)
                console.log(
                    'GONE',
                    gone.map((c) => `${name(c.a)}-${name(c.b)} (${c.n} nails)`).join(', '),
                    'cross',
                    br.cross.map(name).join(','),
                    'segs',
                    br.segments.map(name).join(',')
                );
            rows.push(
                `${v.name}: ${r.over ? 'over' : `NOT over (got to u ${r.furthest.toFixed(1)})`}, deck low ${(hAt(NEAR_RIM - 1, 0) - r.low).toFixed(2)} m under the rim, most tension ${r.tension.toFixed(0)} N, ${r.snaps} snapped, ${r.breaks} nails broke, ${r.falls} falls`
            );
            console.log(
                rows.at(-1),
                s.events
                    .filter((e) => e.kind === 'break' || e.kind === 'rope')
                    .map((e) => `${e.tick}:${e.text}`)
                    .join(' | ')
            );
            results.push({ v, r });
            if (v === VARIANTS[0])
                console.log(
                    `the bridge: ${br.nails} nails, ${br.ropes} ropes (cap ${ROPE.maxTotal}), ${br.knots} knots`
                );
        }
        console.log(`solo over the ravine:\n  ${rows.join('\n  ')}`);
        // (all five run before any is judged, so a run reports them all)
        for (const { v, r } of results) {
            expect(r.over, v.name).toBe(true);
            expect(r.snaps, v.name).toBe(0);
            expect(r.breaks, v.name).toBe(0);
            expect(r.tension, v.name).toBeLessThan(0.6 * ROPE.strength);
        }
    });

    it('timber alone (the same deck, no ropes) can’t carry it: the deck falls in', () => {
        const s = stage6();
        const br = ravineBridge(s, { ropes: false });
        const ys = br.segments.map((id) => s.physics.bodies.get(id)!.body.translation().y);
        console.log(
            `no ropes: the hung segments lie at ${ys.map((y) => y.toFixed(2)).join(', ')} (rim ${hAt(NEAR_RIM - 1, 0).toFixed(2)})`
        );
        expect(Math.min(...ys)).toBeLessThan(RAVINE.bed + 1);
        const r = carrySolo(s, br, VARIANTS[0]);
        expect(r.over).toBe(false);
    });

    it('a main cable cut at a rock: the deck rolls off that side and the crossing fails', () => {
        const s = stage6();
        const br = ravineBridge(s);
        // the first segment of the first cable (rock to its first knot): cut it
        expect(s.ropes.cut(br.cables[0])).toBe(true);
        for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
        const r = carrySolo(s, br, VARIANTS[0]);
        console.log(
            `one cable cut: ${r.over ? 'over' : `not over (got to u ${r.furthest.toFixed(1)})`}, ${s.ropes.size} ropes left`
        );
        expect(r.over).toBe(false);
    });

    it('duo by input: two beavers on the bridge at once, the bucket with the first: over, 3 of 3', () => {
        const rows: string[] = [];
        const results: { name: string; both: boolean; over: boolean; second: boolean; snaps: number; tension: number }[] = [];
        for (const v of VARIANTS.slice(0, 3)) {
            const s = stage6();
            const br = ravineBridge(s);
            for (let k = 0; k < v.wait; k++) s.step(neutralCommand(s.tick + 1));
            s.setPlayerCount(2);
            const p0 = new Player(s);
            const b = s.bucket.pose.p;
            const bu = routeU(b.x, b.z);
            const st = along(bu - 1.1, routeT(b.x, b.z));
            s.placePlayer(st.x, st.z, ROUTE_YAW, 0);
            const st1 = along(bu - 1.1 - GAP, br.t);
            s.placePlayer(st1.x, st1.z, ROUTE_YAW, 1);
            p0.yaw = ROUTE_YAW;
            p0.step({}, 20);
            expect(p0.grabBucket()).toBe(true);
            // both walk the waypoints together, the second 1.5 m behind the first
            const pts = [NEAR_RIM - 2, NEAR_RIM + 3, RAVINE.u, FAR_RIM - 3, FAR_RIM + 2.5];
            const idx = [0, 0];
            const w: Watch = { tension: 0, low: Infinity, snaps: 0, breaks: 0 };
            let both = false;
            for (let n = 0; n < 60 * 90 && (idx[0] < pts.length || idx[1] < pts.length); n++) {
                const cmds: PlayerCommand[] = [0, 1].map((i) => {
                    const q = s.players[i];
                    if (idx[i] >= pts.length) return neutralCommand(s.tick + 1, q.yaw, 0);
                    const wu = pts[idx[i]] - (i === 1 && idx[i] < pts.length - 1 ? GAP : 0);
                    const qu = routeU(q.x, q.z);
                    if (qu > wu - 0.3) idx[i]++;
                    // (as solo: steering at a point a metre ahead on the deck piece there, `across`
                    // off its line, up to the waypoint)
                    const au = Math.min(qu + 1, wu + 0.3);
                    const target = along(au, deckLineAt(s, br, au) + v.across);
                    const yaw = Math.atan2(-(target.x - q.x), -(target.z - q.z));
                    return { ...neutralCommand(s.tick + 1, yaw, 0), moveZ: v.speed };
                });
                s.step(cmds[0], cmds[1]);
                watch(s, br, w);
                if (process.env.DBG && v === VARIANTS[0] && n >= 740 && n <= 850 && n % 6 === 0) {
                    const d = (id: number) => { const b2 = s.physics.bodies.get(id)!.body; const q = b2.translation(); const zz = { x: 0, y: 0, z: 0 }; quatRotate(b2.rotation(), 0, 0, 1, zz); const ax = { x: 0, y: 0, z: 0 }; quatRotate(b2.rotation(), 1, 0, 0, ax); return `${routeU(q.x, q.z).toFixed(2)}/${routeT(q.x, q.z).toFixed(2)}/${q.y.toFixed(2)}/r${zz.y.toFixed(2)}/a${ax.y.toFixed(2)}`; };
                    console.log('TR', n, [0, 1].map((i) => `${routeU(s.players[i].x, s.players[i].z).toFixed(2)}/${routeT(s.players[i].x, s.players[i].z).toFixed(2)}/${s.players[i].y.toFixed(2)}`).join(' '), '| b3 A', d(br.segments[6]), 'B', d(br.segments[7]), '| b4 c', d(br.cross[4]), 'A', d(br.segments[8]), 'B', d(br.segments[9]));
                }
                if (process.env.DBG && n % 30 === 0)
                    console.log('DUO', v.name.slice(0, 6), n, [0, 1].map((i) => `${routeU(s.players[i].x, s.players[i].z).toFixed(2)}/${routeT(s.players[i].x, s.players[i].z).toFixed(2)}/${s.players[i].y.toFixed(2)}`).join(' '), 'bucket', routeU(s.bucket.pose.p.x, s.bucket.pose.p.z).toFixed(2), s.bucket.pose.p.y.toFixed(2), s.physics.heldIdOf(0));
                const on = [0, 1].filter((i) => {
                    const u = routeU(s.players[i].x, s.players[i].z);
                    return u > NEAR_RIM + 1 && u < FAR_RIM - 1;
                }).length;
                if (on === 2) both = true;
            }
            for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
            const p = s.bucket.pose.p;
            const over =
                s.physics.heldIdOf(0) === s.bucket.id &&
                routeU(p.x, p.z) > FAR_RIM + 0.5 &&
                p.y > hAt(FAR_RIM + 1, br.t) - 0.5;
            const second = routeU(s.players[1].x, s.players[1].z) > FAR_RIM;
            const snaps = s.events.filter((e) => e.kind === 'rope' && e.text.startsWith('Snap')).length;
            const breaks = s.events.filter((e) => e.kind === 'break');
            if (process.env.DBG) console.log('BREAKS', v.name, breaks.map((e) => e.tick).join(' '));
            rows.push(
                `${v.name}: bucket ${over ? 'over' : 'NOT over'}, the second beaver ${second ? 'over' : 'NOT over'}, both on the bridge at once ${both}, deck low ${(hAt(NEAR_RIM - 1, 0) - w.low).toFixed(2)} m under the rim, most tension ${w.tension.toFixed(0)} N, ${snaps} snapped, ${s.progress.falls} falls`
            );
            results.push({ name: v.name, both, over, second, snaps, tension: w.tension });
        }
        console.log(`duo over the ravine:\n  ${rows.join('\n  ')}`);
        // (all three run before any is judged, so a run reports them all)
        for (const r of results) {
            expect(r.both, r.name).toBe(true);
            expect(r.over, r.name).toBe(true);
            expect(r.second, r.name).toBe(true);
            expect(r.snaps, r.name).toBe(0);
            expect(r.tension, r.name).toBeLessThan(0.6 * ROPE.strength);
        }
    });

    it('a bucket tossed into it by input comes back to the stage start (#152)', () => {
        const s = stage6();
        const pl = new Player(s);
        const bw = along(NEAR_RIM - 1.1, RAVINE.line);
        s.physics.place(s.bucket.id, pose(bw.x, hAt(NEAR_RIM - 1.1, RAVINE.line) + 0.05, bw.z));
        for (let i = 0; i < 30; i++) s.step(neutralCommand(s.tick));
        const st = along(NEAR_RIM - 2.2, RAVINE.line);
        s.placePlayer(st.x, st.z, ROUTE_YAW);
        pl.yaw = ROUTE_YAW;
        pl.step({}, 20);
        expect(pl.grabBucket()).toBe(true);
        pl.yaw = ROUTE_YAW;
        pl.pitch = 0;
        for (let i = 0; i < 400 && routeU(pl.p.x, pl.p.z) < NEAR_RIM - 0.5; i++) pl.step({ moveZ: 0.4 });
        pl.step({}, 20);
        pl.pitch = -1.2;
        pl.step({}, 20);
        pl.step({ throw: true });
        let lowest = Infinity;
        for (let i = 0; i < 300 && s.progress.recoveries === 0; i++) {
            lowest = Math.min(lowest, s.bucket.pose.p.y);
            pl.step();
        }
        for (let i = 0; i < 10; i++) s.step(neutralCommand(s.tick));
        const b = VALLEY_STAGES[5].bucket;
        const p = s.bucket.pose.p;
        console.log(`tossed in: down to ${lowest.toFixed(2)} (bed ${RAVINE.bed}), recovered ${s.progress.recoveries}`);
        expect(lowest).toBeLessThan(hAt(NEAR_RIM - 1, 0) - 2);
        expect(s.progress.recoveries).toBe(1);
        expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeLessThan(4);
    });

    it('the ramps (feet only): a rope tied to a near rock is walked down, across and up by input and tied to a far rock; the bucket can’t go that way', () => {
        const s = stage6();
        const pl = new Player(s);
        const R = RAVINE.rocks;
        const rockTop = (u: number, t: number) => hAt(u, t) + R.top;
        const nearU = NEAR_RIM - R.back;
        const farU = FAR_RIM + R.back;
        const ct = RAVINE.line - R.half;
        // stand by the near rock, look at it just under its top, tie the rope on
        const st = along(nearU + 0.9, ct - 0.3);
        s.placePlayer(st.x, st.z, ROUTE_YAW);
        pl.step({}, 20);
        const eye = () => ({ x: s.player.x, y: s.player.y + EYE_HEIGHT, z: s.player.z });
        const lookAtPoint = (u: number, t: number, y: number) => {
            const p = along(u, t);
            const a = aim(eye(), { x: p.x, y, z: p.z });
            pl.yaw = a.yaw;
            pl.pitch = a.pitch;
            pl.step({}, 5);
        };
        lookAtPoint(nearU + R.r * 0.7, ct, rockTop(nearU, ct) - 0.35);
        pl.step({ action: ACTION_ROPE });
        expect(s.ropeTool.carried[0], 'tied on to the near rock').toBeTruthy();
        expect(s.ropeTool.carried[0]!.end).toBe(GROUND);
        // the detour: onto the near ramp's top, down it, across the bed, up the far ramp, to the far rock
        const m = RAVINE.ramps;
        const nearRamp = NEAR_RIM + m.half + 0.05;
        const farRamp = FAR_RIM - m.half - 0.05;
        // (as the level's own 'ravine-ramps' path: along the rim to the ramp's top end, then onto it)
        const path: [number, number][] = [
            [NEAR_RIM - 0.3, m.top - 0.2],
            [nearRamp, m.top - 0.4],
            [nearRamp, m.bottom + 0.4],
            [nearRamp + 1.5, m.bottom + 1],
            [farRamp - 1.5, m.bottom + 1],
            [farRamp, m.bottom + 0.4],
            [farRamp, m.top - 0.4],
            [FAR_RIM + 0.3, m.top - 0.2],
            [farU - 0.6, ct - 0.3]
        ];
        let furthest = -Infinity;
        if (process.env.DBG) {
            const send0 = pl.send;
            let n = 0;
            pl.send = (c) => {
                send0(c);
                if (n++ % 15 === 0 && routeT(s.player.x, s.player.z) < -2.5)
                    console.log('R', s.tick, routeU(s.player.x, s.player.z).toFixed(2), routeT(s.player.x, s.player.z).toFixed(2), s.player.y.toFixed(2), 'g', hAt(routeU(s.player.x, s.player.z), routeT(s.player.x, s.player.z)).toFixed(2));
            };
        }
        for (const [u, t] of path) {
            const p = along(u, t);
            const ok = pl.walkTo(p.x, p.z, 0.35, 1500, 0.6);
            furthest = Math.max(furthest, routeU(s.player.x, s.player.z));
            if (process.env.DBG) console.log('RAMP', u, t, ok, routeU(s.player.x, s.player.z).toFixed(2), routeT(s.player.x, s.player.z).toFixed(2), s.player.y.toFixed(2), s.ropeTool.carried[0]?.paidOut.toFixed(2));
            if (!ok) break;
            expect(s.ropeTool.carried[0], `still carrying at (${u.toFixed(1)}, ${t})`).toBeTruthy();
        }
        console.log(
            `the ramps: got to u ${furthest.toFixed(1)}, ${s.progress.falls} falls; rope out ${s.ropeTool.carried[0]?.paidOut.toFixed(1)} m (of ${ROPE.maxLength})`
        );
        expect(routeU(s.player.x, s.player.z)).toBeGreaterThan(FAR_RIM + 1);
        // at the far rock: tie it slack (a hold), rock to rock
        lookAtPoint(farU - R.r * 0.7, ct, rockTop(farU, ct) - 0.35);
        pl.step({ action: ACTION_ROPE_ALT });
        const cable = [...s.ropes.ropes()].find((r) => r.owner === PLAYER_ROPE);
        expect(cable, 'tied rock to rock').toBeDefined();
        expect(cable!.a).toBe(GROUND);
        expect(cable!.b).toBe(GROUND);
        const [p, q] = s.ropes.ends(cable!);
        const span = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
        console.log(`a cable over the ravine: ${cable!.length.toFixed(1)} m of rope over ${span.toFixed(1)} m`);
        expect(span).toBeGreaterThan(18);
        expect(cable!.length).toBeGreaterThan(span);
        // the bucket that way: it can't be held on a ramp
        const s2 = stage6();
        const p2 = new Player(s2);
        const bw = along(NEAR_RIM - 1.5, m.top);
        s2.physics.place(s2.bucket.id, pose(bw.x, hAt(NEAR_RIM - 1.5, m.top) + 0.05, bw.z));
        for (let i = 0; i < 30; i++) s2.step(neutralCommand(s2.tick));
        const st2 = along(NEAR_RIM - 2.6, m.top);
        s2.placePlayer(st2.x, st2.z, ROUTE_YAW);
        p2.yaw = ROUTE_YAW;
        p2.step({}, 20);
        expect(p2.grabBucket()).toBe(true);
        for (const [u, t] of path.slice(0, 3)) {
            const p = along(u, t);
            p2.walkTo(p.x, p.z, 0.35, 1500, 0.5);
        }
        expect(s2.physics.heldIdOf(0), 'the bucket is not held on the ramp').not.toBe(s2.bucket.id);
    });

    it('the single-line walkway (reported, the reason for the second line): crossed solo by input in fewer than 5 of 5', () => {
        const rows: string[] = [];
        let over = 0;
        for (const v of VARIANTS) {
            const s = stage6();
            const br = ravineBridge(s, { lines: 1 });
            const r = carrySolo(s, br, v);
            if (r.over) over++;
            rows.push(`${v.name}: ${r.over ? 'over' : `NOT over (got to u ${r.furthest.toFixed(1)})`}`);
        }
        console.log(`one line of planks over the ravine: ${over} of 5\n  ${rows.join('\n  ')}`);
        expect(over).toBeLessThan(VARIANTS.length);
    });

    it('for Epic 5: what the stress meter reads as a beaver crosses (no nailed loop through the timber: the walkway laps the cantilevers loose)', () => {
        const s = stage6();
        const br = ravineBridge(s);
        let peak = 0;
        let peakConn = '';
        const pl = new Player(s);
        const send0 = pl.send;
        pl.send = (c) => {
            send0(c);
            for (const c2 of s.joints.graph.connections()) {
                const u = s.joints.health.states.get(c2.id)?.util ?? 0;
                if (u <= peak) continue;
                peak = u;
                const L = s.joints.stress.loads.get(c2.id);
                peakConn = L
                    ? `(${c2.type}: pull ${L.pull.toFixed(0)} N, bearing ${L.bearing.toFixed(0)} N, shear ${L.shear.toFixed(0)} N, moment ${L.moment.toFixed(0)} N m)`
                    : '';
            }
        };
        const r = carrySolo(s, br, VARIANTS[0], pl);
        console.log(`the meter on the ravine's bridge: ${br.nails} nails; ${r.over ? 'over' : 'NOT over'}; ${r.breaks} broke; peak utilization ${peak.toFixed(2)} ${peakConn}`);
        expect(r.over).toBe(true);
        expect(r.breaks).toBe(0);
        expect(peak).toBeLessThan(1);
    });
});
