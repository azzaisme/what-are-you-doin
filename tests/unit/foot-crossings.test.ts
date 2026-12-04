/**
 * The Valley's crossings on foot (Epic 5, #54 D2): the crevasse and the gorge each take a nailed
 * cantilever from the rim, the lesson the culvert's deck began. Loose, a cantilever tips in; nailed
 * at its back end, it carries a beaver with the bucket. #132's rules hold throughout: no jumping
 * holding the bucket, and no taking it across a gap.
 *
 * Hooks, each named where it is used:
 * - setup: the Valley at a stage, the bucket set down a few metres short of the crossing, timber laid by hand, a prop under a
 *   cantilever's tip while it settles and is nailed (taken away before anyone walks on it), nails
 *   driven by aimed blows (bridge-helpers' hammerAt, as C2 and the culvert's tests), a beaver stood
 *   at a start;
 * - by input: walking, sprinting, jumping, picking up and carrying the bucket.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF } from '../../src/assets/props.ts';
import {
    CREVASSE,
    GORGE,
    ROUTE_YAW,
    VALLEY_STAGES,
    WALL,
    roadT,
    routeToWorld,
    routeU,
    valleyHeight,
    valleyLevel
} from '../../src/levels/valley.ts';
import { ACTION_NAIL, neutralCommand } from '../../src/sim/commands.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { hammerHint } from '../../src/ui/hammer-hud.ts';
import { pose, quatRotate } from '../../src/voxels/math.ts';

import { hammerAt } from './bridge-helpers.ts';
import { ALONG_U, cantilever } from './crossing-helpers.ts';
import { Player } from './play.ts';

beforeAll(() => initPhysics());

const hAt = (u: number, t: number) => {
    const w = routeToWorld(u, t);
    return valleyHeight(w.x, w.z);
};
const nailCount = (s: LabSim) => [...s.joints.graph.connections()].reduce((n, c) => n + c.nails.length, 0);

/**
 * The five variations, fixed before any run (as C2's and the culvert's): how far off the builder
 * lays the timber (across and along, m), how fast the beaver walks (Player.walkTo's speed), and how
 * long everything waits after building (ticks).
 */
const VARIANTS = [
    { name: 'as laid', across: 0, along: 0, speed: 0.6, wait: 0 },
    { name: '2 cm to the right', across: 0.02, along: 0, speed: 0.6, wait: 0 },
    { name: '2 cm left and 2 cm nearer, half a second on', across: -0.02, along: -0.02, speed: 0.5, wait: 30 },
    { name: '2 cm further out', across: 0, along: 0.02, speed: 0.7, wait: 0 },
    { name: '1 cm right and 1 cm nearer, 1.5 s on', across: 0.01, along: -0.01, speed: 0.55, wait: 90 }
] as const;
type Variant = (typeof VARIANTS)[number];

/** Setup: the Valley at stage `step`, hazards off, the bucket at that stage's start. */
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

/**
 * By input: player 0 picks up the bucket (setup: set down at `from` on the route, 0.4 m to the
 * side, the beaver stood 1.1 m behind it facing up the route), turns up the route and walks the
 * points (u, t) at `speed`; the last point is past the far rim. Returns whether the bucket got over
 * (held, past `far`, not fallen) and how far the beaver got.
 */
function carryOver(s: LabSim, from: number, points: [number, number][], far: number, speed: number) {
    const bw = routeToWorld(from, roadTAt(from) + 0.4);
    s.physics.place(s.bucket.id, pose(bw.x, hAt(from, roadTAt(from) + 0.4) + 0.05, bw.z));
    for (let k = 0; k < 30; k++) s.step(neutralCommand(s.tick + 1));
    const b = s.bucket.pose.p;
    const bu = routeU(b.x, b.z);
    const st = routeToWorld(bu - 1.1, roadTAt(bu));
    s.placePlayer(st.x, st.z, ROUTE_YAW);
    const pl = new Player(s);
    pl.yaw = ROUTE_YAW;
    pl.step({}, 20);
    expect(pl.grabBucket(), 'picked up the bucket').toBe(true);
    const ahead = routeToWorld(bu + 4, roadTAt(bu + 4));
    pl.lookAt(ahead.x, s.player.y + EYE_HEIGHT, ahead.z, 30);
    let furthest = -Infinity;
    for (const [u, t] of points) {
        const w = routeToWorld(u, t);
        const ok = pl.walkTo(w.x, w.z, 0.3, 1500, speed);
        furthest = Math.max(furthest, routeU(s.player.x, s.player.z));
        if (!ok) break;
    }
    pl.step({}, 60);
    const p = s.bucket.pose.p;
    const held = s.physics.heldIdOf(0) === s.bucket.id;
    return {
        over: held && routeU(p.x, p.z) > far && p.y > hAt(far + 0.5, roadTAt(far)) - 0.5,
        furthest,
        falls: s.progress.falls,
        joints: s.joints.graph.size
    };
}
/** The road's line, except where a crossing's bridge runs straight along the route. */
let roadTAt = (u: number) => roadT(u);

// -------------------------------------------------------------------------------- the crevasse

describe('the crevasse: beyond a jump, crossed on two nailed cantilevers (#54)', { timeout: 1_800_000 }, () => {
    const T = roadT(CREVASSE.u);
    const centre = CREVASSE.u + 0.8 * Math.sin(0.07 * T);
    const near = centre - CREVASSE.hw;
    const far = centre + CREVASSE.hw;
    const top = hAt(near - 0.6, T);
    /** Each cantilever reaches the middle: the two tips meet. */
    const OUT = CREVASSE.hw;

    it('a sprint jump with no bucket never clears it (run-ups of 4 and 8 m, taking off 0.1 to 0.35 m short of the edge): 0 of 6', () => {
        // (measured: first touch 4.04 to 4.11 m past the sharp edge, 0.29 m short of the far one; the
        // gap is 4.4 m. A guard: a later change of width or lip that reopens the jump fails here.)
        const s = valleyAt(5);
        const rim = top;
        let cleared = 0;
        const firsts: number[] = [];
        for (const runUp of [4, 8])
            for (const before of [0.35, 0.2, 0.1]) {
                // setup: stood `runUp` back on the road
                const st = routeToWorld(near - runUp, T);
                s.placePlayer(st.x, st.z, 0);
                const pl = new Player(s);
                pl.step({}, 20);
                let jumped = false;
                let air = false;
                let first = NaN;
                let landed = -Infinity;
                for (let i = 0; i < 60 * 6; i++) {
                    const u = routeU(pl.p.x, pl.p.z);
                    const w = routeToWorld(u + 3, T);
                    pl.yaw = Math.atan2(-(w.x - pl.p.x), -(w.z - pl.p.z));
                    const jump = !jumped && u > near - before && pl.p.grounded;
                    if (jump) jumped = true;
                    pl.step({ moveZ: u > far + 2 ? 0 : 1, sprint: true, jump });
                    if (jumped && !pl.p.grounded) air = true;
                    if (air && Number.isNaN(first) && pl.p.grounded) first = u - near;
                    if (air && pl.p.grounded && pl.p.y > rim - 0.5) landed = Math.max(landed, u);
                    if (pl.p.y < rim - 1.5) break;
                }
                firsts.push(first);
                if (landed > far) cleared++;
            }
        console.log(
            `the crevasse (${(far - near).toFixed(2)} m), sprint jumps: first touch ${firsts.map((f) => f.toFixed(2)).join(', ')} m past the edge`
        );
        expect(cleared, 'jumps that cleared it').toBe(0);
    });

    it('from the near cantilever’s tip, a beaver with no bucket jumps the rest to the far rim (5 run-ups and take-offs); the margin', () => {
        // setup: the near cantilever, nailed (3)
        const s = valleyAt(5);
        expect(cantilever(s, 'beam-9', near, 1, OUT, T, top, 3)).toBe(3);
        for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
        const tip = near + OUT;
        const runs = [
            { from: near - 2, before: 0.3 },
            { from: near - 2, before: 0.15 },
            { from: near - 1, before: 0.3 },
            { from: near - 1, before: 0.15 },
            { from: near - 3, before: 0.4 }
        ];
        const out: { landed: boolean; first: number }[] = [];
        for (const r of runs) {
            const st = routeToWorld(r.from, T);
            s.placePlayer(st.x, st.z, 0);
            const pl = new Player(s);
            pl.step({}, 20);
            let jumped = false;
            let air = false;
            let first = NaN;
            let landed = false;
            for (let i = 0; i < 60 * 6; i++) {
                const u = routeU(pl.p.x, pl.p.z);
                const w = routeToWorld(u + 3, T);
                pl.yaw = Math.atan2(-(w.x - pl.p.x), -(w.z - pl.p.z));
                // along the beam (sprinting), jumping `before` short of its tip
                const jump = !jumped && u > tip - r.before && pl.p.grounded;
                if (jump) jumped = true;
                pl.step({ moveZ: u > far + 1.5 ? 0 : 1, sprint: true, jump });
                if (jumped && !pl.p.grounded) air = true;
                if (air && Number.isNaN(first) && pl.p.grounded) first = u;
                if (air && pl.p.grounded && u > far && pl.p.y > top - 0.3) landed = true;
                if (pl.p.y < top - 1.5) break;
            }
            out.push({ landed, first });
        }
        const margins = out.map((o) => o.first - far);
        console.log(
            `from the tip (${(far - tip).toFixed(2)} m to the far rim): first touch ${margins.map((m) => m.toFixed(2)).join(', ')} m past the far edge`
        );
        for (const o of out) expect(o.landed, 'onto the far rim').toBe(true);
        expect(s.progress.falls).toBe(0);
    });

    type Build = 'loose' | 'nailed' | 'near loose';
    const build = (b: Build, v: Variant): LabSim => {
        const s = valleyAt(5);
        roadTAt = (u) => (Math.abs(u - centre) < CREVASSE.hw + 3 ? T + v.across : roadT(u));
        cantilever(s, 'beam-9', near + v.along, 1, OUT, T + v.across, top, b === 'nailed' ? 3 : 0);
        cantilever(s, 'beam-10', far + v.along, -1, OUT, T + v.across, top, b === 'loose' ? 0 : 3);
        for (let k = 0; k < 60 + v.wait; k++) s.step(neutralCommand(s.tick + 1));
        return s;
    };
    const path = (v: Variant): [number, number][] => [
        [near - 1.5, T + v.across],
        [near - 0.3, T + v.across],
        [centre - 0.6, T + v.across],
        [centre + 0.6, T + v.across],
        [far + 0.3, T + v.across],
        [far + 1.5, T + v.across]
    ];

    it('the bucket carried by input: over on two cantilevers nailed 3 each, every variation; never on loose ones, nor with the near one loose', () => {
        const runs = VARIANTS.flatMap((v) =>
            (['nailed', 'loose', 'near loose'] as Build[]).map((b) => {
                const s = build(b, v);
                return { v, b, nails: nailCount(s), r: carryOver(s, near - 2.5, path(v), far, v.speed) };
            })
        );
        roadTAt = (u) => roadT(u);
        console.log(
            `the crevasse, the bucket carried by input:\n` +
                runs
                    .map(
                        ({ v, b, nails, r }) =>
                            `  ${b} (${nails} nails), ${v.name}: ${r.over ? 'over' : 'NOT over'} (furthest ${(r.furthest - near).toFixed(2)} of ${(far - near).toFixed(2)} m, falls ${r.falls}, joints ${r.joints})`
                    )
                    .join('\n')
        );
        for (const { v, b, nails, r } of runs) {
            if (b === 'nailed') {
                expect(nails, `${v.name}: nails`).toBe(6);
                expect(r.over, `nailed, ${v.name}`).toBe(true);
            } else expect(r.over, `${b}, ${v.name}`).toBe(false);
        }
    });

    it('a beaver that falls in comes back on the road behind the rim (the checkpoint path: its last safe footing)', () => {
        const s = valleyAt(5);
        const falls = s.progress.falls;
        // by input: walks off the near rim into the crevasse (setup: stood 1 m short of it)
        const st = routeToWorld(near - 1, T);
        s.placePlayer(st.x, st.z, 0);
        const pl = new Player(s);
        pl.step({}, 20);
        const into = routeToWorld(centre, T);
        pl.walkTo(into.x, into.z, 0.3, 300, 1);
        pl.step({}, 240);
        expect(s.progress.falls, 'a fall counted').toBe(falls + 1);
        expect(s.player.y, 'back up on the road').toBeGreaterThan(top - 0.5);
        const u = routeU(s.player.x, s.player.z);
        expect(u, 'on the near side').toBeLessThan(near);
        expect(u, 'where it last stood safely, by the rim').toBeGreaterThan(near - 3);
    });
});

// -------------------------------------------------------------------------------- the gorge

describe('the gorge: a beam on the pier, a nailed cantilever from each rim (#54)', { timeout: 1_800_000 }, () => {
    const T = 0;
    const gu = GORGE.u + 1.2 * Math.sin(0.06 * T);
    const near = gu - GORGE.hw;
    const far = gu + GORGE.hw;
    const capTop = WALL.low + 0.12;
    const pierTop = WALL.low + 0.1;
    /** The pier beam reaches 1.0 m out over each span; each cantilever meets it. */
    const PIER_OUT = BEAM_HALF.x - GORGE.pierHalfU;
    const OUT = GORGE.hw - GORGE.pierHalfU - PIER_OUT;
    /** Where the cantilevers' nails start, behind the edge: towards their back ends. */
    const NAIL_FROM = 0.55;

    type Build = 'nailed' | 'cantilevers loose' | 'rim to pier, loose';
    const build = (b: Build, v: Variant): LabSim => {
        const s = valleyAt(3);
        roadTAt = (u) => (Math.abs(u - gu) < GORGE.hw + 3 ? T + v.across : roadT(u));
        if (b === 'rim to pier, loose') {
            // setup: two beams side by side over each span, centred, loose (the old way across, which
            // bears 0.2 m at each end at best now)
            const names = ['beam-5', 'beam-6', 'beam-7', 'beam-8'];
            let n = 0;
            for (const m of [(near + gu - GORGE.pierHalfU) / 2, (far + gu + GORGE.pierHalfU) / 2])
                for (const dt of [-0.11, 0.11]) {
                    const w = routeToWorld(m + v.along, T + v.across + dt);
                    const name = names[n++];
                    const e = s.entities.find((x) => x.name === name)!;
                    s.physics.place(e.id, pose(w.x, capTop + BEAM_HALF.z + 0.03, w.z, ALONG_U));
                }
            for (let k = 0; k < 120 + v.wait; k++) s.step(neutralCommand(s.tick + 1));
            return s;
        }
        // setup: the pier beam laid centred on the pier, loose (the pier's width holds it)
        const pb = s.entities.find((e) => e.name === 'beam-5')!;
        const pc = routeToWorld(gu + v.along, T + v.across);
        s.physics.place(pb.id, pose(pc.x, pierTop + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
        // (nailed at the back end, from 0.55 m behind the edge: measured, 3 nails close behind the edge
        // let a 2.4 m cantilever go under a beaver with the bucket at its tip)
        const n = b === 'nailed' ? 3 : 0;
        cantilever(s, 'beam-6', near + v.along, 1, OUT, T + v.across, capTop, n, NAIL_FROM);
        cantilever(s, 'beam-7', far + v.along, -1, OUT, T + v.across, capTop, n, NAIL_FROM);
        for (let k = 0; k < 60 + v.wait; k++) s.step(neutralCommand(s.tick + 1));
        return s;
    };
    const path = (v: Variant): [number, number][] => [
        [near - 2.2, T + v.across],
        [near - 0.3, T + v.across],
        [near + OUT - 0.3, T + v.across],
        [gu, T + v.across],
        [far - OUT + 0.3, T + v.across],
        [far + 0.3, T + v.across],
        [far + 1.8, T + v.across]
    ];

    it('the bucket carried by input: over with the cantilevers nailed 3 each (the pier beam loose), every variation; never with them loose, nor on loose beams laid rim to pier', () => {
        const runs = VARIANTS.flatMap((v) =>
            (['nailed', 'cantilevers loose', 'rim to pier, loose'] as Build[]).map((b) => {
                const s = build(b, v);
                return { v, b, nails: nailCount(s), r: carryOver(s, near - 3.5, path(v), far, v.speed) };
            })
        );
        roadTAt = (u) => roadT(u);
        console.log(
            `the gorge, the bucket carried by input:\n` +
                runs
                    .map(
                        ({ v, b, nails, r }) =>
                            `  ${b} (${nails} nails), ${v.name}: ${r.over ? 'over' : 'NOT over'} (furthest ${(r.furthest - near).toFixed(2)} of ${(far - near).toFixed(2)} m, falls ${r.falls}, joints ${r.joints})`
                    )
                    .join('\n')
        );
        for (const { v, b, nails, r } of runs) {
            if (b === 'nailed') {
                expect(nails, `${v.name}: nails`).toBe(6);
                expect(r.over, `nailed, ${v.name}`).toBe(true);
            } else expect(r.over, `${b}, ${v.name}`).toBe(false);
        }
    });

    it('a 3.2 m beam can’t cross the crevasse (4.4 m), nor bear from rim to pier (3.4 m); each gorge cantilever’s back end rests on its rim’s cap, 1.2 m in', () => {
        expect(2 * CREVASSE.hw).toBeGreaterThan(2 * BEAM_HALF.x + 1);
        expect(GORGE.hw - GORGE.pierHalfU - 2 * BEAM_HALF.x).toBeGreaterThan(0.2 - 1e-9);
        expect(GORGE.capDeep - (2 * BEAM_HALF.x - OUT)).toBeGreaterThan(1.2 - 1e-9);
    });

    /**
     * Setup: the pier beam laid loose across the pier, and a loose beam from each rim (or only the near
     * one, `oneSpan`) with its tip `ov` onto the pier beam's end; `nailed` of the spans (the near one
     * first) nailed down through its tip into the pier beam, 3 nails each, by aimed blows; and
     * `pierNails` nails (by aimed blows, before the spans are laid) through the pier beam's middle into
     * the pier. Nothing nailed to a rim. Returns the nails that went in.
     */
    const stack = (s: LabSim, v: Variant, ov: number, nailed: number, oneSpan = false, pierNails = 0): number => {
        const pb = s.entities.find((e) => e.name === 'beam-5')!;
        const pc = routeToWorld(gu + v.along, T + v.across);
        s.physics.place(pb.id, pose(pc.x, pierTop + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
        for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
        let nails = 0;
        for (let k = 0; k < 6 && nails < pierNails; k++) {
            const y = s.physics.bodies.get(pb.id)!.body.translation().y;
            const p = routeToWorld(gu + v.along + 0.06 * ((k >> 1) - 0.5), T + v.across + (k % 2 ? 0.05 : -0.05));
            const before = nailCount(s);
            hammerAt(s.joints, { x: p.x, y: y + BEAM_HALF.z + 0.05, z: p.z }, s.tick);
            if (nailCount(s) > before) nails++;
        }
        const top = Math.max(pierTop + 2 * BEAM_HALF.z, capTop) + BEAM_HALF.z + 0.03;
        const spans = (
            [
                ['beam-6', -1],
                ['beam-7', 1]
            ] as const
        ).slice(0, oneSpan ? 1 : 2);
        for (const [name, dir] of spans) {
            const c = routeToWorld(gu + v.along + dir * (2 * BEAM_HALF.x - ov), T + v.across);
            s.physics.place(s.entities.find((x) => x.name === name)!.id, pose(c.x, top, c.z, ALONG_U));
        }
        for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
        for (const [name, dir] of spans.slice(0, nailed)) {
            const y = s.physics.bodies.get(s.entities.find((x) => x.name === name)!.id)!.body.translation().y;
            let got = 0;
            for (let k = 0; k < 12 && got < 3; k++) {
                const u = gu + v.along + dir * (BEAM_HALF.x - ov + 0.07 + 0.08 * (k >> 1));
                const p = routeToWorld(u, T + v.across + (k % 2 ? 0.05 : -0.05));
                const before = nailCount(s);
                hammerAt(s.joints, { x: p.x, y: y + BEAM_HALF.z + 0.05, z: p.z }, s.tick);
                if (nailCount(s) > before) got++;
            }
            nails += got;
        }
        for (let k = 0; k < 120 + v.wait; k++) s.step(neutralCommand(s.tick + 1));
        return nails;
    };

    it('the other layouts: a span nailed beam-to-beam into the pier beam (a lever, 3 nails), or the pier beam nailed to the pier (1 nail), get the bucket over every variation; not loose (no nails), nor three loose beams', () => {
        type Row = { name: string; ov: number; nailed: number; pier?: number; asserted?: boolean };
        const rows: Row[] = [
            { name: 'three loose beams', ov: 0.6, nailed: 0, asserted: false },
            { name: 'three loose beams', ov: 0.7, nailed: 0, asserted: false },
            { name: 'the lever: the near span nailed into the pier beam', ov: 0.6, nailed: 1, asserted: true },
            { name: 'the lever’s control: the same, no nails', ov: 0.6, nailed: 0, asserted: false },
            // reported, not judged
            { name: 'the near span nailed into the pier beam', ov: 0.3, nailed: 1 },
            { name: 'both spans nailed into the pier beam', ov: 0.3, nailed: 2 },
            { name: 'both spans nailed into the pier beam', ov: 0.6, nailed: 2 },
            // the pier takes nails (the owner's ruling): the pier beam nailed to it once, the spans loose
            {
                name: 'the pier beam nailed to the pier once, the spans loose',
                ov: 0.3,
                nailed: 0,
                pier: 1,
                asserted: true
            },
            // (reported: further onto the pier beam's ends, a loose span's back end bears less on its rim)
            { name: 'the pier beam nailed to the pier once, the spans loose', ov: 0.6, nailed: 0, pier: 1 },
            { name: 'the pier beam nailed to the pier once, the spans loose', ov: 0.7, nailed: 0, pier: 1 }
        ];
        const runs = rows.flatMap((row) =>
            VARIANTS.map((v) => {
                const s = valleyAt(3);
                roadTAt = (u) => (Math.abs(u - gu) < GORGE.hw + 3 ? T + v.across : roadT(u));
                const nails = stack(s, v, row.ov, row.nailed, false, row.pier ?? 0);
                return { row, v, nails, r: carryOver(s, near - 3.5, path(v), far, v.speed) };
            })
        );
        console.log(
            `the gorge's other layout (tips onto the pier beam's ends; nothing nailed to a rim):\n` +
                runs
                    .map(
                        ({ row, v, nails, r }) =>
                            `  ${row.name}, ${row.ov} m onto it, ${v.name}: ${nails} nails, ${r.over ? 'over' : 'not over'}, furthest ${(r.furthest - near).toFixed(2)} m out, ${r.falls} falls`
                    )
                    .join('\n')
        );
        for (const { row, v, nails, r } of runs) {
            if (row.asserted === undefined) continue;
            expect(nails, `${row.name}, ${v.name}: nails`).toBe(row.nailed * 3 + (row.pier ?? 0));
            expect(r.over, `${row.name}, ${row.ov} m, ${v.name}`).toBe(row.asserted);
        }
    });

    it('the pier takes nails: a beaver on the pier beam, by input, aims down at it over the pier, is offered the nail, and nails it to the pier; the nail holds with the beaver on it', () => {
        const s = valleyAt(3);
        // setup: the designed crossing (the pier beam loose, the cantilevers nailed)
        const pb = s.entities.find((e) => e.name === 'beam-5')!;
        const pc = routeToWorld(gu, T);
        s.physics.place(pb.id, pose(pc.x, pierTop + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
        expect(cantilever(s, 'beam-6', near, 1, OUT, T, capTop, 3, NAIL_FROM)).toBe(3);
        expect(cantilever(s, 'beam-7', far, -1, OUT, T, capTop, 3, NAIL_FROM)).toBe(3);
        for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
        // by input: out along the near cantilever onto the pier beam, to just short of the pier
        const st = routeToWorld(near - 2.2, T);
        s.placePlayer(st.x, st.z, ROUTE_YAW);
        const pl = new Player(s);
        pl.yaw = ROUTE_YAW;
        pl.step({}, 20);
        for (const [u, sp] of [
            [near - 0.3, 0.6],
            [near + OUT - 0.3, 0.5],
            [gu - 0.4, 0.3]
        ] as const) {
            const w = routeToWorld(u, T);
            expect(pl.walkTo(w.x, w.z, 0.12, 1500, sp), `walked to ${u.toFixed(2)}`).toBe(true);
        }
        pl.step({}, 30);
        expect(s.player.y, 'on the pier beam').toBeGreaterThan(pierTop + 2 * BEAM_HALF.z - 0.05);
        // aims at the beam's top over the pier's middle
        const y = s.physics.bodies.get(pb.id)!.body.translation().y + BEAM_HALF.z;
        const at = routeToWorld(gu, T);
        pl.lookAt(at.x, y, at.z, 20);
        const ids = s.interactionIds(0);
        const told = hammerHint(ids.nail, 'F');
        console.log(`aiming down at the pier beam over the pier: "${told}"`);
        expect(told).toBe('F to nail');
        const before = nailCount(s);
        pl.step({ action: ACTION_NAIL });
        pl.step({}, 10);
        expect(nailCount(s), 'one nail driven').toBe(before + 1);
        const toPier = () =>
            [...s.joints.graph.connections()].find((c) => [c.a, c.b].includes(pb.id) && [c.a, c.b].includes(GROUND));
        expect(toPier()?.nails.length, 'the pier beam nailed to the stone').toBe(1);
        // it holds: the beaver stands on it 3 s, then walks back off it
        const p0 = s.physics.bodies.get(pb.id)!.body.translation();
        pl.step({}, 180);
        const p1 = s.physics.bodies.get(pb.id)!.body.translation();
        const back = routeToWorld(near + OUT - 0.3, T);
        expect(pl.walkTo(back.x, back.z, 0.15, 1500, 0.4), 'walked back off it').toBe(true);
        pl.step({}, 60);
        console.log(
            `the nailed pier beam moved ${(100 * Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z)).toFixed(2)} cm under the beaver in 3 s`
        );
        expect(toPier()?.nails.length, 'still nailed').toBe(1);
        expect(s.events.filter((e) => e.kind === 'break').length, 'nothing broke').toBe(0);
        expect(Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z)).toBeLessThan(0.01);
    });

    it('a loose pier beam on the 0.3 m pier tips under one span resting on its end, its weight alone (no beaver needed)', () => {
        // (measured: before anyone steps on it, the span's own weight tips the pier beam off the pier;
        // two spans, one on each end, balance it, and a beaver on either tips it then: the stack rows)
        for (const v of VARIANTS) {
            const s = valleyAt(3);
            stack(s, v, 0.3, 0, true);
            const pb = s.physics.bodies.get(s.entities.find((e) => e.name === 'beam-5')!.id)!.body;
            expect(pb.translation().y, `${v.name}: the pier beam tipped off into the gorge`).toBeLessThan(pierTop - 1);
        }
    });

    it('a loose beam laid from the pier over either span, anywhere across the pier, falls in (nothing in the gorge to bear its other end)', () => {
        // setup: one beam at a time, laid along the route with its near end 0.15 m onto the pier, at t
        // across the pier's width (the snapped trestle once held one at t 0.8 over the far span)
        const out: string[] = [];
        for (const dir of [-1, 1])
            for (const t of [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2]) {
                const s = valleyAt(3);
                const g = GORGE.u + 1.2 * Math.sin(0.06 * t);
                const c = routeToWorld(g + dir * (GORGE.pierHalfU - 0.15 + BEAM_HALF.x), t);
                const e = s.entities.find((x) => x.name === 'beam-5')!;
                s.physics.place(e.id, pose(c.x, pierTop + BEAM_HALF.z + 0.02, c.z, ALONG_U));
                for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
                const y = s.physics.bodies.get(e.id)!.body.translation().y;
                out.push(`${dir < 0 ? 'near' : 'far'} span, t ${t}: its middle at y ${y.toFixed(2)}`);
                expect(y, `${dir < 0 ? 'near' : 'far'} span, t ${t}: fell in`).toBeLessThan(capTop - 0.5);
            }
        console.log(`loose beams from the pier (rim ${capTop.toFixed(2)}):\n  ${out.join('\n  ')}`);
    });

    it('a beaver with the bucket at the near cantilever’s tip (2.4 m out, 3 nails at its back end): it holds, a few mm down', () => {
        const s = valleyAt(3);
        // setup: the pier beam and the near cantilever
        const pb = s.entities.find((e) => e.name === 'beam-5')!;
        const pc = routeToWorld(gu, T);
        s.physics.place(pb.id, pose(pc.x, pierTop + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
        expect(cantilever(s, 'beam-6', near, 1, OUT, T, capTop, 3, NAIL_FROM)).toBe(3);
        for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
        const body = s.physics.bodies.get(s.entities.find((e) => e.name === 'beam-6')!.id)!.body;
        const lowEnd = () => {
            const o = { x: 0, y: 0, z: 0 };
            quatRotate(body.rotation(), BEAM_HALF.x, 0, 0, o);
            const a = body.translation().y + o.y;
            quatRotate(body.rotation(), -BEAM_HALF.x, 0, 0, o);
            return Math.min(a, body.translation().y + o.y);
        };
        const y0 = lowEnd();
        // by input: picks up the bucket (set down 3.5 m short of the rim: setup) and walks out to the tip
        const r = carryOver(
            s,
            near - 3.5,
            [
                [near - 2.2, T],
                [near - 0.3, T],
                [near + OUT - 0.25, T]
            ],
            Infinity,
            0.5
        );
        s.step(neutralCommand(s.tick + 1));
        for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
        const drop = y0 - lowEnd();
        console.log(
            `the gorge's near cantilever, a beaver with the bucket ${(r.furthest - near).toFixed(2)} m out: it went down ${(drop * 1000).toFixed(1)} mm`
        );
        // (walked to 0.25 m short of the tip: walkTo stops within 0.3 m of where it's sent)
        expect(r.furthest - near, 'out at the tip, within 0.6 m of it').toBeGreaterThan(OUT - 0.6);
        expect(s.physics.heldIdOf(0), 'still holding the bucket').toBe(s.bucket.id);
        expect(s.joints.graph.size, 'its joint holds').toBe(1);
        expect(drop).toBeLessThan(0.03);
        expect(s.progress.falls).toBe(0);
    });

    /**
     * By input (no bucket; setup: stood at a start, sometimes on timber laid by hand): sprints (or
     * walks) up the route, jumping `before` short of `edge`; whether it came to rest in [lo, hi] on top.
     */
    function hop(
        s: LabSim,
        from: number,
        edge: number,
        before: number,
        lo: number,
        hi: number,
        minY: number,
        sprint: boolean,
        placed = false
    ) {
        const st = routeToWorld(from, T);
        if (!placed) s.placePlayer(st.x, st.z, 0);
        const pl = new Player(s);
        pl.step({}, 20);
        let jumped = false;
        let air = false;
        let first = NaN;
        for (let i = 0; i < 60 * 4; i++) {
            const u = routeU(pl.p.x, pl.p.z);
            const w = routeToWorld(u + 3, T);
            pl.yaw = Math.atan2(-(w.x - pl.p.x), -(w.z - pl.p.z));
            const jump = !jumped && u > edge - before && pl.p.grounded;
            if (jump) jumped = true;
            const landed = air && pl.p.grounded;
            pl.step({ moveZ: landed ? 0 : 1, sprint: sprint && !landed, jump });
            if (jumped && !pl.p.grounded) air = true;
            if (landed) {
                first = u;
                break;
            }
        }
        pl.step({}, 60);
        const u = routeU(pl.p.x, pl.p.z);
        return { first, ok: u >= lo && u <= hi && pl.p.y > minY };
    }

    it('a beaver alone, getting about the gorge: never onto the 0.3 m pier by a sprint jump; along the near cantilever onto the pier beam laid on it, 5 of 5; from the pier beam to the far rim by a jump only from over the pier (off it, the loose beam tips)', () => {
        const pierLo = gu - GORGE.pierHalfU;
        const pierHi = gu + GORGE.pierHalfU;
        const rows: string[] = [];
        let jumpOn = 0;
        for (const [runUp, before] of [
            [4, 0.3],
            [4, 0.15],
            [6, 0.3],
            [6, 0.15],
            [8, 0.2]
        ]) {
            const r = hop(valleyAt(3), near - runUp, near, before, pierLo, pierHi, pierTop - 0.2, true);
            rows.push(
                `rim → pier, ${runUp} m run, off ${before} m short: first touch ${(r.first - near).toFixed(2)} m out ${r.ok ? 'on the pier' : 'NOT'}`
            );
            if (r.ok) jumpOn++;
        }
        let hopOn = 0;
        for (const [from, before] of [
            [1, 0.3],
            [1, 0.15],
            [2, 0.3],
            [2, 0.15],
            [1.5, 0.2]
        ]) {
            // setup: the near cantilever, nailed, and the pier beam laid loose across the pier (its end
            // at the cantilever's tip)
            const s = valleyAt(3);
            const pb = s.entities.find((e) => e.name === 'beam-5')!;
            const pc = routeToWorld(gu, T);
            s.physics.place(pb.id, pose(pc.x, pierTop + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
            cantilever(s, 'beam-6', near, 1, OUT, T, capTop, 3, NAIL_FROM);
            for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
            // walking, not sprinting: a sprint from the cantilever's tip carries on past the pier beam
            const r = hop(s, near - from, near + OUT, before, gu - PIER_OUT, gu + PIER_OUT, pierTop, false);
            rows.push(
                `cantilever → pier beam, walked from ${from} m back, off ${before} m short of its tip: first touch ${(r.first - near).toFixed(2)} m out ${r.ok ? 'on the pier beam' : 'NOT'}`
            );
            if (r.ok) hopOn++;
        }
        const onFar: boolean[] = [];
        for (const [from, before] of [
            [-0.4, 0.3],
            [-0.4, 0.15],
            [0, 0.3],
            [0, 0.15],
            [-1.2, 0.2]
        ]) {
            // setup: the pier beam laid, the beaver stood on it
            const s = valleyAt(3);
            const pb = s.entities.find((e) => e.name === 'beam-5')!;
            const pc = routeToWorld(gu, T);
            s.physics.place(pb.id, pose(pc.x, pierTop + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
            for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
            const st = routeToWorld(gu + from, T);
            s.placePlayer(st.x, st.z, 0);
            s.players[0].y = pierTop + 2 * BEAM_HALF.z + 0.05;
            s.physics.placeCharacter(st.x, s.players[0].y, st.z, 0);
            for (let k = 0; k < 20; k++) s.step(neutralCommand(s.tick + 1));
            const r = hop(s, gu + from, gu + BEAM_HALF.x, before, far, far + 3, WALL.low - 0.2, true, true);
            rows.push(
                `pier beam → far rim, from ${from} m, off ${before} m short of its end: first touch ${(r.first - far).toFixed(2)} m past the far edge ${r.ok ? 'on the far rim' : 'NOT'}`
            );
            onFar.push(r.ok);
        }
        console.log(`getting about the gorge alone:\n  ${rows.join('\n  ')}`);
        // (the pier is 0.3 m wide since the zero-nail stack was closed: a jump's first touch, 3.5 m out,
        // never lands on its top)
        expect(jumpOn, 'rim → pier, by a jump').toBe(0);
        expect(hopOn, 'cantilever → pier beam').toBe(5);
        // (measured: from over the pier, 0 m, it lands on the far rim; from 0.4 or 1.2 m back along the
        // loose pier beam, the beam tips under the beaver first, as a loose beam on the narrow pier does)
        expect(onFar, 'pier beam → far rim, from -0.4, -0.4, 0, 0, -1.2 m').toEqual([false, false, true, true, false]);
    });
});
