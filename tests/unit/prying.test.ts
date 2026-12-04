/**
 * Prying only about an edge the pieces press on (stress.ts `split`, ADR 0017; the carried-beam
 * finding, Epic 9). A joint's moment across its nails tips its pieces onto an edge, and the nails
 * pull out by the moment over that lever. In a loop of nailed pieces the solve could give the moment
 * the opposite sign to the physics: the gorge's lap (a span nailed into a pier beam anchored to the
 * pier, its other end nailed to the rim) was pried about its tip, 4 cm from the nails, with the tip
 * lifted 12 mm clear and the pieces bearing at the lap's other edge: 7.1 kN under one beaver, and
 * it broke. Now, for a joint between two pieces of timber, the pieces pry about where they press:
 * when the solve's edge has no contact and they press only on the other side of the nails, the
 * lever runs to the furthest point they press at there.
 *
 * Every build here is laid and nailed by setup (said so: `place` and aimed blows), then a beaver
 * walks onto it by input, carrying a beam (picked up by input 0.25 m from its end, held out ahead,
 * as one fetches the next beam) or empty-handed.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF, PLANK_HALF } from '../../src/assets/props.ts';
import { timberYardLevel } from '../../src/levels/timber-yard.ts';
import {
    CREVASSE,
    CULVERT_T,
    DITCH,
    GORGE,
    ROUTE_YAW,
    VALLEY_STAGES,
    WALL,
    culvertSeats,
    ditchU,
    roadT,
    routeT,
    routeToWorld,
    routeU,
    valleyLevel
} from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { CULVERT_PLANK0 } from '../../src/sim/lab-entities.ts';
import { LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { pose, quatFromYawPitchRoll, quatMul } from '../../src/voxels/math.ts';

import { FLAT_ALONG_Z, hammerAt } from './bridge-helpers.ts';
import { ALONG_U, cantilever } from './crossing-helpers.ts';
import { Player } from './play.ts';
import { hAt } from './valley-play.ts';

beforeAll(() => initPhysics());

/** The gate's lap gives way with the beaver this close past the block (m): measured 1.42. */
const GATE_BREAK_BY = 1.6;

/** The view's pitch a beam is carried at (up a little: its far end clears a deck's planks and kerbs). */
const CARRY_PITCH = Number(process.env.CP ?? 0.15);

const breaks = (s: LabSim) => s.events.filter((e) => e.kind === 'break').length;

/** Nails by aimed blows at points (x, z) on a piece's top at height y, until `want` went in. */
function nailAt(s: LabSim, points: [number, number][], y: number, want: number): number {
    const n0 = s.joints.graph.nailCount;
    for (const [x, z] of points) {
        if (s.joints.graph.nailCount - n0 >= want) break;
        hammerAt(s.joints, { x, y, z }, s.tick);
    }
    return s.joints.graph.nailCount - n0;
}

/** Route-frame points (u, t) to world (x, z). */
const at = (pts: [number, number][]): [number, number][] =>
    pts.map(([u, t]) => {
        const w = routeToWorld(u, t);
        return [w.x, w.z];
    });

interface Carry {
    /** It got to the end of the path. */
    got: boolean;
    furthest: number;
    /** Breaks on the way (and any while it was set up, before the beaver set out). */
    breaks: number;
    setupBreaks: number;
    falls: number;
    /** The highest utilization any connection read on the way (raw). */
    peak: number;
    held: boolean;
}

/**
 * By input: the beaver (setup: set down at route u `from` on the line `t`, facing up the road)
 * picks up `beam` (setup: laid along the road just ahead of it), 0.25 m from its near end, holds it
 * out ahead, and walks the path at `speed`; then stands 2 s. `beam` null: empty-handed.
 */
function carryOver(
    s: LabSim,
    beam: string | null,
    from: number,
    t: number,
    path: [number, number][],
    speed = 0.5
): Carry {
    const before = breaks(s);
    const st = routeToWorld(from, t);
    s.placePlayer(st.x, st.z, ROUTE_YAW);
    const pl = new Player(s);
    pl.yaw = ROUTE_YAW;
    pl.step({}, 20);
    if (beam) {
        const b = s.entities.find((e) => e.name === beam)!;
        // to one side of the line: the beaver picks it up from beside its end
        const c = routeToWorld(from + 0.6 + BEAM_HALF.x, t + 0.45);
        s.physics.place(b.id, pose(c.x, hAt(from + 0.6 + BEAM_HALF.x, t + 0.45) + BEAM_HALF.z + 0.15, c.z, ALONG_U));
        pl.step({}, 60);
        const g = routeToWorld(from + 0.6 + 0.25, t + 0.45);
        pl.lookAt(g.x, b.pose.p.y + BEAM_HALF.z, g.z, 20);
        pl.step({ grab: true });
        pl.step({}, 10);
        expect(s.physics.heldIdOf(0), `picked up ${beam}`).toBe(b.id);
        for (let i = 0; i < 30; i++) {
            pl.pitch += (CARRY_PITCH - pl.pitch) / 8;
            pl.step();
        }
        pl.yaw = ROUTE_YAW;
        pl.step({}, 30);
    }
    let peak = 0;
    const watch = pl.send;
    pl.send = (c) => {
        watch(c);
        for (const h of s.joints.health.states.values()) peak = Math.max(peak, h.raw);
    };
    let got = true;
    let furthest = -Infinity;
    for (const [u, tt] of path) {
        const w = routeToWorld(u, tt);
        const ok = pl.walkTo(w.x, w.z, 0.3, 1500, speed);
        furthest = Math.max(furthest, routeU(s.player.x, s.player.z));
        if (!ok) {
            got = false;
            break;
        }
    }
    pl.step({}, 120);
    pl.send = watch;
    return {
        got,
        furthest,
        breaks: breaks(s) - before,
        setupBreaks: before,
        falls: s.progress.falls,
        peak,
        held: beam ? s.physics.heldIdOf(0) === s.entities.find((e) => e.name === beam)!.id : true
    };
}

/**
 * Setup: `planks` of the culvert's dump planks laid across the beam pair, close boarded (as
 * culvertDeck lays them), then each nailed to both beams (culvert.test's 'nailed deck'). Returns
 * the nails that went in.
 */
function layDeck(s: LabSim, beams: string[], planks: number): number {
    const cu = ditchU(CULVERT_T);
    const ids = beams.map((n) => s.entities.find((e) => e.name === n)!.id);
    const across = quatMul(quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, 0, 0), FLAT_ALONG_Z);
    // (the beams slope, their seats at different heights: each plank goes on their top where it lies)
    const beamTopAt = (u: number) =>
        Math.max(
            ...ids.map((id) => {
                const q = s.physics.bodies.get(id)!.body.translation();
                const w = routeToWorld(u, routeT(q.x, q.z));
                const hit = s.physics.world.castRay(
                    new RAPIER.Ray({ x: w.x, y: q.y + 2, z: w.z }, { x: 0, y: -1, z: 0 }),
                    4,
                    true
                );
                return hit ? q.y + 2 - hit.timeOfImpact : q.y + BEAM_HALF.z;
            })
        );
    for (let i = 0; i < planks; i++) {
        const a = -BEAM_HALF.x + PLANK_HALF.y + (i * (2 * BEAM_HALF.x - 2 * PLANK_HALF.y)) / (planks - 1);
        const w = routeToWorld(cu + a, CULVERT_T);
        const id = s.entities.find((e) => e.name === `extra-plank-${CULVERT_PLANK0 + i}`)!.id;
        s.physics.place(id, pose(w.x, beamTopAt(cu + a) + PLANK_HALF.z + 0.02, w.z, across));
    }
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    let n = 0;
    for (let i = 0; i < planks; i++) {
        const p = s.physics.bodies
            .get(s.entities.find((e) => e.name === `extra-plank-${CULVERT_PLANK0 + i}`)!.id)!
            .body.translation();
        const a = routeU(p.x, p.z);
        for (const id of ids) {
            const q = s.physics.bodies.get(id)!.body.translation();
            const t = routeT(q.x, q.z);
            const pts: [number, number][] = [];
            for (const da of [-0.05, 0.05, 0]) for (const dt of [0, 0.04, -0.04]) pts.push([a + da, t + dt]);
            n += nailAt(s, at(pts), p.y + PLANK_HALF.z, 1);
        }
    }
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    return n;
}

/** Setup: the Valley at a stage, hazards off. */
function valleyAt(step: number): LabSim {
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = step;
    const b = VALLEY_STAGES[step].bucket;
    s.physics.place(s.bucket.id, pose(b.x, b.y + 0.02, b.z));
    for (let k = 0; k < 30; k++) s.step(neutralCommand(s.tick + 1));
    return s;
}

const describeRow = (name: string, r: Carry) =>
    `${name}: ${r.got ? 'over' : 'NOT over'} (furthest u ${r.furthest.toFixed(2)}), ${r.breaks} breaks (${r.setupBreaks} while set up), ${r.falls} falls, peak utilization ${r.peak.toFixed(3)}${r.held ? '' : ', dropped the beam'}`;

// ------------------------------------------------------------------------------------- the gorge

const GT = 0;
const gu = GORGE.u + 1.2 * Math.sin(0.06 * GT);
const gNear = gu - GORGE.hw;
const gFar = gu + GORGE.hw;
const capTop = WALL.low + 0.12;
const pierTop = WALL.low + 0.1;
const PIER_OUT = BEAM_HALF.x - GORGE.pierHalfU;
const OUT = GORGE.hw - GORGE.pierHalfU - PIER_OUT;
const gorgePath: [number, number][] = [
    [gNear - 0.3, GT],
    [gNear + OUT - 0.3, GT],
    [gu, GT],
    [gFar - OUT + 0.3, GT],
    [gFar + 0.3, GT],
    [gFar + 1.8, GT]
];

/** Setup: beam-5 across the pier, settled; `pierNails` through its middle into the pier. */
function pierBeam(s: LabSim, pierNails: number): number {
    const pb = s.entities.find((e) => e.name === 'beam-5')!;
    const pc = routeToWorld(gu, GT);
    s.physics.place(pb.id, pose(pc.x, pierTop + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    const y = s.physics.bodies.get(pb.id)!.body.translation().y + BEAM_HALF.z + 0.05;
    const pts: [number, number][] = [];
    for (const du of [-0.06, 0, 0.06]) for (const dt of [-0.06, 0.06]) pts.push([gu + du, GT + dt]);
    return nailAt(s, at(pts), y, pierNails);
}

/** Setup: spans (`names`, near then far) from the rims onto the pier beam's ends, `ov` m onto them, settled together. */
function laySpans(s: LabSim, names: string[], ov: number): void {
    const top = Math.max(pierTop + 2 * BEAM_HALF.z, capTop) + BEAM_HALF.z + 0.03;
    names.forEach((name, i) => {
        const c = routeToWorld(gu + (i === 0 ? -1 : 1) * (2 * BEAM_HALF.x - ov), GT);
        s.physics.place(s.entities.find((x) => x.name === name)!.id, pose(c.x, top, c.z, ALONG_U));
    });
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
}

/**
 * Setup: nails through a laid span (`dir` -1 the near one, +1 the far): `tipNails` through its tip
 * into the pier beam (it lies `ov` m onto it), `capNails` through its back end into the rim's cap.
 */
function nailSpan(s: LabSim, name: string, dir: number, ov: number, tipNails: number, capNails: number): number {
    const id = s.entities.find((x) => x.name === name)!.id;
    const y = s.physics.bodies.get(id)!.body.translation().y + BEAM_HALF.z + 0.05;
    const tip: [number, number][] = [];
    for (let k = 0; k < 5; k++)
        for (const dt of [-0.05, 0.05]) tip.push([gu + dir * (BEAM_HALF.x - ov + 0.07 + 0.06 * k), GT + dt]);
    const back: [number, number][] = [];
    const rim = dir < 0 ? gNear : gFar;
    for (let k = 0; k < 8; k++) for (const dt of [-0.05, 0.05]) back.push([rim + dir * (0.3 + 0.07 * k), GT + dt]);
    return nailAt(s, at(tip), y, tipNails) + nailAt(s, at(back), y, capNails);
}

describe('prying only about an edge the pieces press on (ADR 0017)', { timeout: 1_800_000 }, () => {
    it("Epic 9's gorge layout, every joint nailed 4 (the pier beam to the pier; the near span into the cap and into the pier beam): a beaver carrying a beam out along it to 2.7 m holds", () => {
        const s = valleyAt(3);
        expect(pierBeam(s, 4), 'the pier nails').toBe(4);
        laySpans(s, ['beam-6'], 0.3);
        expect(nailSpan(s, 'beam-6', -1, 0.3, 4, 4), 'the span nails').toBe(8);
        for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
        const r = carryOver(s, 'beam-8', gNear - 3, GT, [
            [gNear - 0.3, GT],
            [gNear + 2.7, GT]
        ]);
        console.log(describeRow("Epic 9's layout, 4 nails each, carrying beam-8 to 2.7 m out", r));
        // (before: the lap broke under an empty-handed beaver at 1.9 m, pried about its tip)
        expect(r.got).toBe(true);
        expect(r.held).toBe(true);
        expect(r.breaks).toBe(0);
        expect(r.peak).toBeLessThan(0.5);
    });

    it('the gate: a lap that really bears at its tip still pries about it, and breaks (a beam out past a cantilever, nailed onto its end)', () => {
        // a floor 5 m over the yard (clear of its props); a stone block; beam-0 on it as a
        // cantilever 1.0 m out, nailed 4 into the stone at its back; beam-1 on beam-0's end, 0.3 m
        // onto it, reaching 2.9 m further out, nailed 4 down into beam-0. A beaver walks out onto
        // beam-1: it tips about beam-0's tip, the pieces bearing there.
        const s = new LabSim({ level: timberYardLevel, hazards: false });
        s.step(neutralCommand(0));
        s.fpActive = true;
        const X0 = 6;
        const Z0 = 9;
        let top = -Infinity;
        for (let x = X0 - 2; x <= X0 + 2; x += 0.5)
            for (let z = Z0 - 8; z <= Z0 + 2; z += 0.5) top = Math.max(top, timberYardLevel.terrainHeight(x, z));
        const F = top + 5;
        const edge = Z0 - 1;
        s.physics.addStatic(RAPIER.ColliderDesc.cuboid(1, 1, 1.5).setTranslation(X0, F - 1, edge + 1.5));
        const along = quatFromYawPitchRoll(Math.PI / 2, Math.PI / 2, 0);
        const b0 = s.entities.find((e) => e.name === 'beam-0')!;
        const b1 = s.entities.find((e) => e.name === 'beam-1')!;
        // (beam-0 propped under its tip while it is nailed, then the prop taken away)
        const prop = s.physics.addStatic(
            RAPIER.ColliderDesc.cuboid(0.15, 0.5, 0.15).setTranslation(X0, F - 0.5, edge - 0.85)
        );
        s.physics.place(b0.id, pose(X0, F + BEAM_HALF.y + 0.02, edge - 1.0 + BEAM_HALF.x, along));
        for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
        const y0 = s.physics.bodies.get(b0.id)!.body.translation().y;
        const h = 2 * (y0 - F);
        const back: [number, number][] = [];
        for (const dz of [1.6, 1.7, 1.8, 1.9]) for (const dx of [-0.05, 0.05]) back.push([X0 + dx, edge + dz]);
        expect(nailAt(s, back, F + h, 4), 'beam-0 into the stone').toBe(4);
        const prop1 = s.physics.addStatic(
            RAPIER.ColliderDesc.cuboid(0.15, 0.5, 0.15).setTranslation(X0, F + h - 0.5, edge - 3.8)
        );
        s.physics.place(b1.id, pose(X0, F + h + BEAM_HALF.y + 0.02, edge - 1.0 + 0.3 - BEAM_HALF.x, along));
        for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
        const lap: [number, number][] = [];
        for (const dz of [-0.87, -0.8, -0.94, -0.73]) for (const dx of [-0.05, 0.05]) lap.push([X0 + dx, edge + dz]);
        expect(nailAt(s, lap, F + 2 * h, 4), 'beam-1 into beam-0').toBe(4);
        s.physics.world.removeCollider(prop, true);
        s.physics.world.removeCollider(prop1, true);
        for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
        const lapConn = () => [...s.joints.graph.connections()].find((c) => c.a !== GROUND && c.b !== GROUND);
        expect(lapConn(), 'the lap holds on its own').toBeDefined();
        s.placePlayer(X0, edge + 1.0, Math.PI);
        const p = s.players[0];
        p.y = F + 0.05;
        s.physics.placeCharacter(p.x, p.y, p.z, 0);
        const pl = new Player(s);
        pl.yaw = 0;
        pl.step({}, 20);
        let peak = 0;
        let brokeAt = NaN;
        for (let k = 0; k < 900 && lapConn() && s.player.z > edge - 3.2; k++) {
            pl.step({ moveZ: 0.4 });
            const c = lapConn();
            if (c) peak = Math.max(peak, s.joints.health.states.get(c.id)?.raw ?? 0);
            else brokeAt = edge - s.player.z;
        }
        pl.step({}, 180);
        console.log(
            `the gate: the beaver out to ${(edge - s.player.z).toFixed(2)} m past the block; the lap ${lapConn() ? `held (peak ${peak.toFixed(3)})` : `broke with the beaver ${brokeAt.toFixed(2)} m out (peak ${peak.toFixed(3)})`}`
        );
        expect(lapConn(), 'the lap gave way').toBeUndefined();
        // and soon: a meter reading the lap's withdrawal at half had it break only 2.63 m out
        // (measured 1.42 m; the Conductor's audit of ADR 0017)
        expect(brokeAt, 'the lap gave way with the beaver under 1.6 m out').toBeLessThan(GATE_BREAK_BY);
    });

    it('a plain span nailed at both ends onto stone, a beaver at its middle: as before, its ends carry next to nothing', () => {
        const s = new LabSim({ level: timberYardLevel, hazards: false });
        s.step(neutralCommand(0));
        s.fpActive = true;
        const X0 = 6;
        const Z0 = 9;
        let top = -Infinity;
        for (let x = X0 - 2; x <= X0 + 2; x += 0.5)
            for (let z = Z0 - 6; z <= Z0 + 2; z += 0.5) top = Math.max(top, timberYardLevel.terrainHeight(x, z));
        const F = top + 5;
        const zA = Z0 - 0.5;
        const zB = zA - 2.6;
        s.physics.addStatic(RAPIER.ColliderDesc.cuboid(1, 1, 0.6).setTranslation(X0, F - 1, zA + 0.6));
        s.physics.addStatic(RAPIER.ColliderDesc.cuboid(1, 1, 0.6).setTranslation(X0, F - 1, zB - 0.6));
        const b = s.entities.find((e) => e.name === 'beam-0')!;
        s.physics.place(
            b.id,
            pose(X0, F + BEAM_HALF.y + 0.02, (zA + zB) / 2, quatFromYawPitchRoll(Math.PI / 2, Math.PI / 2, 0))
        );
        for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
        const h = 2 * (s.physics.bodies.get(b.id)!.body.translation().y - F);
        let n = 0;
        for (const [z, dir] of [
            [zA, 1],
            [zB, -1]
        ])
            n += nailAt(
                s,
                [
                    [X0 - 0.05, z + dir * 0.12],
                    [X0 + 0.05, z + dir * 0.12],
                    [X0 - 0.05, z + dir * 0.2],
                    [X0 + 0.05, z + dir * 0.2]
                ],
                F + h,
                4
            );
        expect(n).toBe(8);
        for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
        s.placePlayer(X0, zA + 0.5, 0);
        const p = s.players[0];
        p.y = F + 0.05;
        s.physics.placeCharacter(p.x, p.y, p.z, 0);
        const pl = new Player(s);
        pl.yaw = 0;
        pl.step({}, 20);
        pl.walkTo(X0, (zA + zB) / 2, 0.05, 1200, 0.4);
        let peak = 0;
        for (let k = 0; k < 120; k++) {
            pl.step();
            for (const st of s.joints.health.states.values()) peak = Math.max(peak, st.raw);
        }
        console.log(`a plain span nailed at both ends, a beaver at its middle: peak utilization ${peak.toFixed(3)}`);
        expect(s.player.y, 'on it').toBeGreaterThan(F + h - 0.05);
        // (measured before: 0.000; the stone carries it)
        expect(peak).toBeLessThan(0.05);
        expect(breaks(s)).toBe(0);
    });

    it("a beam carried over each built crossing holds it: the culvert deck (D1), out on the crevasse cantilever (D2), the gorge's cantilevers and lever (the pier beam nailed once reported)", () => {
        const rows: [string, Carry][] = [];
        // D1: the beam pair on the headwalls, nailed to them (8 nails), then the nailed deck of 13
        // across it (culvert.test's 'nailed deck', 34 nails, which took the loaded ute over 7 of 7)
        {
            const s = valleyAt(1);
            const seats = culvertSeats();
            const cu = ditchU(CULVERT_T);
            const seatTop = Math.max(...seats.map((q) => q.top));
            const beams = ['beam-2', 'beam-3'];
            beams.forEach((name, i) => {
                const w = routeToWorld(cu, CULVERT_T + (i ? 1 : -1) * (DITCH.seat.inner + BEAM_HALF.y));
                s.physics.place(
                    s.entities.find((e) => e.name === name)!.id,
                    pose(w.x, seatTop + BEAM_HALF.z + 0.03, w.z, ALONG_U)
                );
            });
            for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
            let n = 0;
            for (const name of beams) {
                const p = s.physics.bodies.get(s.entities.find((e) => e.name === name)!.id)!.body.translation();
                const t = routeT(p.x, p.z);
                const a = routeU(p.x, p.z);
                for (const end of [-1, 1]) {
                    const seat = seats.find((q) => q.bank === end && q.side === Math.sign(t - CULVERT_T))!;
                    const pts: [number, number][] = [];
                    for (const inFrom of [0.07, 0.15, 0.23, 0.11, 0.19])
                        for (const dt of [-0.05, 0.05]) pts.push([a + end * (BEAM_HALF.x - inFrom), t + dt]);
                    n += nailAt(s, at(pts), seat.top + 2 * BEAM_HALF.z + 0.01, 2);
                }
            }
            expect(n, 'D1: the beams into the headwalls').toBe(8);
            const anchors = [...s.joints.graph.connections()].filter((c) => c.b === GROUND).length;
            expect(anchors, 'D1: four anchors, beam to stone').toBe(4);
            expect(layDeck(s, beams, 13), 'D1: a nail through each plank into each beam').toBe(26);
            rows.push([
                'D1, the culvert deck',
                carryOver(s, 'beam-4', cu - 5, CULVERT_T, [
                    [cu, CULVERT_T],
                    [cu + 4, CULVERT_T]
                ])
            ]);
        }
        // D2: the crevasse's two cantilevers, 3 nails each; out to 1.9 m on the near one and back
        {
            const s = valleyAt(5);
            const T = roadT(CREVASSE.u);
            const c = CREVASSE.u + 0.8 * Math.sin(0.07 * T);
            const top = hAt(c - CREVASSE.hw - 0.6, T);
            expect(cantilever(s, 'beam-6', c - CREVASSE.hw, 1, CREVASSE.hw, T, top, 3, 0.55)).toBe(3);
            expect(cantilever(s, 'beam-7', c + CREVASSE.hw, -1, CREVASSE.hw, T, top, 3, 0.55)).toBe(3);
            for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
            rows.push([
                'D2, out on the crevasse cantilever',
                carryOver(s, 'beam-9', c - CREVASSE.hw - 4, T, [
                    [c - CREVASSE.hw - 0.3, T],
                    [c - CREVASSE.hw + 1.9, T]
                ])
            ]);
        }
        // the gorge: the cantilevers (3 each, the pier beam loose); the lever (the near span 3 into
        // the pier beam, 0.6 m onto it; the far span loose); the pier beam nailed once (spans loose, 0.3 m)
        for (const layout of ['cantilevers', 'lever', 'one pier nail'] as const) {
            const s = valleyAt(3);
            if (layout === 'cantilevers') {
                pierBeam(s, 0);
                expect(cantilever(s, 'beam-6', gNear, 1, OUT, GT, capTop, 3, 0.55)).toBe(3);
                expect(cantilever(s, 'beam-7', gFar, -1, OUT, GT, capTop, 3, 0.55)).toBe(3);
            } else if (layout === 'lever') {
                pierBeam(s, 0);
                laySpans(s, ['beam-6', 'beam-7'], 0.6);
                expect(nailSpan(s, 'beam-6', -1, 0.6, 3, 0)).toBe(3);
            } else {
                expect(pierBeam(s, 1)).toBe(1);
                laySpans(s, ['beam-6', 'beam-7'], 0.3);
            }
            for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
            rows.push([`the gorge, ${layout}`, carryOver(s, 'beam-8', gNear - 3, GT, gorgePath)]);
        }
        console.log('a beam carried over each crossing:\n' + rows.map(([n, r]) => '  ' + describeRow(n, r)).join('\n'));
        for (const [name, r] of rows) {
            // (reported, not judged: the pier beam nailed once, its spans loose. A beaver with a
            // beam over the pier tips it, before this change too: one nail is the layout's weakness)
            if (name.endsWith('one pier nail')) continue;
            expect(r.got, `${name}: got there`).toBe(true);
            expect(r.held, `${name}: still holding the beam`).toBe(true);
            expect(r.breaks, `${name}: nothing broke`).toBe(0);
            expect(r.falls, `${name}: no falls`).toBe(0);
        }
    });

    it("a lap pressed only at its end, behind its nails, isn't pried about that end (#184): the crevasse lap of Epic 10's layout 4, as its builder nails it", () => {
        // Setup, and said so: beam-9 and beam-10 placed as Epic 10's playthrough had them the tick
        // before beam-10's lap was nailed (its layout 4: beam-9 a cantilever off the near rim, tipped
        // down 0.2 m to its tip; beam-10 lapped 0.66 m onto that tip, rising to the far rim, a V that
        // touches only at beam-10's end). beam-9's anchor nailed by aimed blows (2 of its 4 points
        // take a nail from this angle), the builder put where it stood, then the lap's 2 nails driven
        // as it did, 0.67 s apart, while it stands there. Shortened to the contact at beam-10's end
        // (0.12 m for 0.56), the lap read 2.18 and tore.
        const s = new LabSim({ level: valleyLevel, hazards: false });
        s.step(neutralCommand(0));
        s.fpActive = true;
        s.progress.step = 5;
        const id = (n: string) => s.entities.find((e) => e.name === n)!.id;
        const P = (a: number[]) => pose(a[0], a[1], a[2], { x: a[3], y: a[4], z: a[5], w: a[6] });
        s.physics.place(id('beam-9'), P([56.3261, 9.30565, -55.92216, -0.04129, 0.38019, -0.01799, 0.92381]));
        s.physics.place(id('beam-10'), P([58.07648, 9.37807, -57.75315, 0.63112, 0.26538, -0.26342, 0.67961]));
        s.step(neutralCommand(s.tick + 1));
        const nailed = (pts: number[][]) => {
            let n = 0;
            for (const [x, y, z] of pts) {
                const n0 = s.joints.graph.nailCount;
                hammerAt(s.joints, { x, y, z }, s.tick);
                n += s.joints.graph.nailCount - n0;
            }
            return n;
        };
        const anchor = nailed([
            [55.4381, 9.48697, -55.04466],
            [55.17592, 9.50628, -54.83627],
            [55.66078, 9.47253, -55.19997],
            [55.59439, 9.46672, -55.2656]
        ]);
        expect(anchor, "beam-9's anchor").toBe(2);
        s.placePlayer(56.78462, -56.39535, -0.7854);
        const p = s.players[0];
        p.y = 9.38387;
        s.physics.placeCharacter(p.x, p.y, p.z, -0.7854);
        const pl = new Player(s);
        pl.yaw = -0.7854;
        pl.pitch = -1.1;
        pl.step({}, 20);
        const lapConn = () => [...s.joints.graph.connections()].find((c) => c.a !== GROUND && c.b !== GROUND);
        let lap = 0;
        let peak = 0;
        const watch = (k: number) => {
            for (let i = 0; i < k; i++) {
                pl.step({});
                const c = lapConn();
                if (c) peak = Math.max(peak, s.joints.health.states.get(c.id)?.raw ?? 0);
            }
        };
        for (const u of [169.48, 169.56]) {
            const w = routeToWorld(u, 1.7);
            lap += nailed([[w.x, 9.49, w.z]]);
            watch(40);
        }
        watch(120);
        console.log(
            `the crevasse lap as nailed: anchor ${anchor}, lap ${lap} nails; ${lapConn() ? 'held' : 'TORE'}, peak ${peak.toFixed(2)}; breaks ${breaks(s)}`
        );
        expect(lap, 'the lap took its 2 nails').toBe(2);
        expect(lapConn(), 'the lap held').toBeDefined();
        expect(breaks(s), 'nothing broke').toBe(0);
        // (measured 0.37; it read 2.18 shortened)
        expect(peak, 'the lap well under its capacity').toBeLessThan(0.6);
    });
});
