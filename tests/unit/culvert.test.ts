/**
 * The forest road's culvert (Epic 5, #54 D1): too wide for a beam on the ute's wheel lines, with the
 * old headwalls left as four concrete seats at the road's edges (DITCH.seat). Beams seat only
 * there, outside the wheels, so the ute needs a deck across them: the planks waiting at the log
 * dump with the beams.
 *
 * Judged by the owner's rule (2026-11-27): the crossing counts when the loaded ute's rear axle,
 * driven by input, reaches the far bank; a break after that is reported, not a fail. It fails when
 * the ute drops into the ditch or can't get across. Two loose beams and a bare beam pair must never
 * get it across. The decks are reported as they come out, and the two that got it across every
 * time when measured (DECK) must do so every time.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF, PLANK_HALF } from '../../src/assets/props.ts';
import { UTE_WHEELBASE_HALF } from '../../src/assets/ute.ts';
import {
    CULVERT_T,
    DITCH,
    culvertKerbs,
    culvertSeats,
    ditchU,
    roadT,
    routeT,
    routeToWorld,
    routeU,
    valleyHeight,
    valleyLevel
} from '../../src/levels/valley.ts';
import { ACTION_NAIL, neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { CULVERT_PLANK0, CULVERT_PLANKS } from '../../src/sim/lab-entities.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { pose, quatFromYawPitchRoll, quatMul, quatRotate } from '../../src/voxels/math.ts';
import type { Quat } from '../../src/voxels/math.ts';

import { FLAT_ALONG_Z, aim, hammerAt } from './bridge-helpers.ts';

beforeAll(() => initPhysics());

const yawOf = (q: Quat) => Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
const nailCount = (s: LabSim) => [...s.joints.graph.connections()].reduce((n, c) => n + c.nails.length, 0);

// ---- the bridge's line: the road's own direction over the culvert (it bends some 8 degrees there)

const T0 = CULVERT_T;
const CU = ditchU(T0);
// (straight along the route, square to the ditch's banks: the headwalls are set out from the road's
// centre line over the ditch; the road bends some 8 degrees there, which its width takes)
const SKEW = 0;
/** Route coordinates of a point `along` the bridge's line from the ditch's centre and `across` it. */
const onLine = (along: number, across: number) => ({
    u: CU + along * Math.cos(SKEW) - across * Math.sin(SKEW),
    t: T0 + along * Math.sin(SKEW) + across * Math.cos(SKEW)
});
const alongOf = (p: { x: number; z: number }) =>
    (routeU(p.x, p.z) - CU) * Math.cos(SKEW) + (routeT(p.x, p.z) - T0) * Math.sin(SKEW);
const acrossOf = (p: { x: number; z: number }) =>
    -(routeU(p.x, p.z) - CU) * Math.sin(SKEW) + (routeT(p.x, p.z) - T0) * Math.cos(SKEW);
const world = (along: number, across: number, y: number) => {
    const o = onLine(along, across);
    const w = routeToWorld(o.u, o.t);
    return { x: w.x, y, z: w.z };
};
/** `q` turned about the vertical so its local x lies along route direction (du, dt). */
function turnedTo(q: Quat, du: number, dt: number): Quat {
    const a = routeToWorld(0, 0);
    const b = routeToWorld(du, dt);
    const want = Math.atan2(b.x - a.x, b.z - a.z);
    const x = { x: 0, y: 0, z: 0 };
    quatRotate(q, 1, 0, 0, x);
    return quatMul(quatFromYawPitchRoll(want - Math.atan2(x.x, x.z), 0, 0), q);
}
/** A beam laid flat along the bridge's line; a plank laid flat across it. */
const BEAM_Q = turnedTo(FLAT_ALONG_Z, Math.cos(SKEW), Math.sin(SKEW));
const PLANK_Q = turnedTo(FLAT_ALONG_Z, -Math.sin(SKEW), Math.cos(SKEW));
/** The far bank's edge, along the bridge's line. */
const FAR_BANK = ditchU(T0) + DITCH.hw - CU;

/**
 * The five variations, stated before any run (C2's, #53): how far off the builder lays the bridge
 * (across and along its line, m), the driver's throttle, and how long the ute waits first (ticks).
 */
const VARIANTS = [
    { name: 'as laid', across: 0, along: 0, throttle: 0.35, wait: 0 },
    { name: '2 cm to the right', across: 0.02, along: 0, throttle: 0.35, wait: 0 },
    { name: '2 cm left and 2 cm nearer, half a second later', across: -0.02, along: -0.02, throttle: 0.4, wait: 30 },
    { name: '2 cm further over', across: 0, along: 0.02, throttle: 0.45, wait: 0 },
    { name: '1 cm right and 1 cm nearer, 1.5 s later', across: 0.01, along: -0.01, throttle: 0.5, wait: 90 }
] as const;
/** Two more, further off the line (set with the kerbs' cill, before any run of it): to show the decks' margin. */
const OFF_LINE = [
    { name: '4 cm to the right', across: 0.04, along: 0, throttle: 0.35, wait: 0 },
    { name: '4 cm to the left', across: -0.04, along: 0, throttle: 0.35, wait: 0 }
] as const;
type Variant = (typeof VARIANTS)[number] | (typeof OFF_LINE)[number];

type Build = 'loose beams' | 'bare pair' | 'loose deck' | 'nailed deck';

/**
 * The two decks that got the loaded ute across in all five runs (line driver), measured with this
 * test's builds on 2026-12-03: a nailed deck of 13 planks (34 nails: two through each beam end into
 * its headwall, one through each plank into each beam) and a loose deck of 15 (only the beams'
 * 8 nails). A loose deck of 13 got across in 4 of the 5. The log dump holds 17 planks
 * (CULVERT_PLANKS): the loose deck and 2 spare, so either can be built.
 */
const DECK = { nailed: 13, loose: 15 } as const;

const DUMP_PLANKS = Array.from({ length: CULVERT_PLANKS }, (_, n) => `extra-plank-${CULVERT_PLANK0 + n}`);

/**
 * The Valley with a crossing built over the culvert (setup, laid by hand like C2's):
 * - 'loose beams': the log dump's two beams on the ute's wheel lines (where a beam would go over a
 *   narrower ditch), loose;
 * - 'bare pair': the two beams on the headwalls (on their inner halves, as close to the wheels as
 *   they seat), nailed down to them (two nails through each end), nothing across;
 * - 'loose deck': that pair with `planks` of the dump's planks laid across it, close, loose;
 * - 'nailed deck': the same planks each nailed to both beams (a nail into each: 13 planks take 34 nails of the level's 160).
 */
function built(build: Build, v: Variant, planks = 0): LabSim {
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    const seats = culvertSeats();
    const beams = ['beam-2', 'beam-3'].map((n) => s.entities.find((e) => e.name === n)!);
    const lines =
        build === 'loose beams' ? [-0.68, 0.68] : [-(DITCH.seat.inner + BEAM_HALF.y), DITCH.seat.inner + BEAM_HALF.y];
    const top = Math.max(...seats.map((x) => x.top));
    lines.forEach((line, i) => {
        const p = world(v.along, line + v.across, top + BEAM_HALF.z + 0.03);
        s.physics.place(beams[i].id, pose(p.x, p.y, p.z, BEAM_Q));
    });
    for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
    if (build === 'loose beams') return s;
    // two nails into each headwall through each beam's end, side by side across it
    for (const b of beams) {
        const p = s.physics.bodies.get(b.id)!.body.translation();
        const a = alongOf(p);
        const x = acrossOf(p);
        for (const end of [-1, 1]) {
            const seat = seats.find((q) => q.bank === end && q.side === Math.sign(x))!;
            let got = 0;
            for (const inFrom of [0.07, 0.15, 0.23, 0.11, 0.19])
                for (const dx of [-0.05, 0.05]) {
                    if (got === 2) break;
                    const before = nailCount(s);
                    hammerAt(
                        s.joints,
                        world(a + end * (BEAM_HALF.x - inFrom), x + dx, seat.top + 2 * BEAM_HALF.z + 0.01),
                        s.tick
                    );
                    if (nailCount(s) > before) got++;
                }
            expect(got, `${b.name}'s ${end < 0 ? 'near' : 'far'} end: nails into the headwall`).toBe(2);
        }
    }
    if (build === 'bare pair') return s;
    const deck = DUMP_PLANKS.slice(0, planks).map((n) => s.entities.find((e) => e.name === n)!);
    deck.forEach((pl, i) => {
        // close boarded, butted along the bridge from one end of the beams to the other
        const a = v.along - BEAM_HALF.x + PLANK_HALF.y + (i * (2 * BEAM_HALF.x - 2 * PLANK_HALF.y)) / (planks - 1);
        const ys = beams.map((b) => {
            const p = s.physics.bodies.get(b.id)!.body.translation();
            return p.y + (a - alongOf(p)) * 0.1;
        });
        const p = world(a, v.across, Math.max(...ys) + BEAM_HALF.z + PLANK_HALF.z + 0.02);
        s.physics.place(pl.id, pose(p.x, p.y, p.z, PLANK_Q));
    });
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    if (build === 'loose deck') return s;
    // a nail through each plank into each beam
    for (const pl of deck) {
        const p = s.physics.bodies.get(pl.id)!.body.translation();
        const a = alongOf(p);
        for (const line of lines) {
            let got = 0;
            for (const da of [-0.05, 0.05, 0])
                for (const dx of [0, 0.04, -0.04]) {
                    if (got === 1) break;
                    const before = nailCount(s);
                    hammerAt(s.joints, world(a + da, line + v.across + dx, p.y + PLANK_HALF.z), s.tick);
                    if (nailCount(s) > before) got++;
                }
            expect(got, `${pl.name} into the beam on ${line.toFixed(2)}`).toBe(1);
        }
    }
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    return s;
}

/**
 * By input: the ute (setup: on the road 8 m short of the culvert, two short logs in its bed) is
 * boarded at its driver's door and driven at `v.throttle`, steered for the bridge's centre line
 * near it, until its rear axle is a metre past the far bank or 18 s pass.
 */
/**
 * How the driver steers on the bridge (within 6 m of the ditch, along its line; the road before):
 * - 'line': bridge-gate's boardAndDrive law, unchanged: 4 x the offset from the bridge's centre line
 *   plus 3 x the heading error (a player keeping to the bridge);
 * - 'heading': for a point 2 m ahead on the line, heading only (the first driver, reported only).
 */
type Driver = 'line' | 'heading';
const LINE_HEADING = (() => {
    const a = routeToWorld(0, 0);
    const b = routeToWorld(1, 0);
    return Math.atan2(b.x - a.x, b.z - a.z);
})();

function cross(s: LabSim, v: Variant, driver: Driver = 'line') {
    const nails = nailCount(s);
    const a = routeToWorld(CU - 8, roadT(CU - 8));
    const b = routeToWorld(CU - 7, roadT(CU - 7));
    s.physics.place(
        s.ute.id,
        pose(a.x, valleyHeight(a.x, a.z) + 0.3, a.z, quatFromYawPitchRoll(Math.atan2(b.x - a.x, b.z - a.z), 0, 0))
    );
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    const u = s.ute.pose;
    const local = { x: 0, y: 0, z: 0 };
    let load = 0;
    for (const [n, x] of [
        [0, -0.3],
        [1, 0.3]
    ]) {
        const e = s.forestry.ents.short[n];
        // (a bucked log's half: its body waits out of the world until a log is bucked)
        s.physics.setEnabled(e.id, true);
        quatRotate(u.q, x, 1.2, -1.0, local);
        s.physics.place(
            e.id,
            pose(
                u.p.x + local.x,
                u.p.y + local.y,
                u.p.z + local.z,
                quatFromYawPitchRoll(yawOf(u.q) + Math.PI / 2, 0, 0)
            )
        );
    }
    for (let k = 0; k < 60 + v.wait; k++) s.step(neutralCommand(s.tick + 1));
    for (const n of [0, 1]) load += s.physics.bodies.get(s.forestry.ents.short[n].id)!.body.mass();

    let yaw = 0;
    let pitch = 0;
    const step = (c: Partial<PlayerCommand> = {}) => s.step({ ...neutralCommand(s.tick + 1, yaw, pitch), ...c });
    s.fpActive = true;
    const up = s.ute.pose.p;
    const uy = yawOf(s.ute.pose.q);
    // the driver's door: the ute's local -x
    const sx = -Math.cos(uy);
    const sz = Math.sin(uy);
    s.placePlayer(up.x + sx * 2.2, up.z + sz * 2.2, 0);
    for (let k = 0; k < 20; k++) step();
    yaw = Math.atan2(sx, sz);
    pitch = -Math.atan2(s.player.y + EYE_HEIGHT - (up.y + 0.6), 2.2 - 0.8);
    for (let k = 0; k < 5; k++) step();
    step({ grab: true });
    expect(s.driver, 'in the driving seat').toBe(0);
    for (let k = 0; k < 10; k++) step();

    const e0 = s.events.length;
    const axle = { x: 0, y: 0, z: 0 };
    let front = -Infinity;
    let rear = -Infinity;
    let low = Infinity;
    let k = 0;
    for (; k < 60 * 18; k++) {
        const p = s.ute.pose.p;
        quatRotate(s.ute.pose.q, 0, 0, UTE_WHEELBASE_HALF, axle);
        front = Math.max(front, alongOf({ x: p.x + axle.x, z: p.z + axle.z }));
        rear = Math.max(rear, alongOf({ x: p.x - axle.x, z: p.z - axle.z }));
        const along = alongOf(p);
        if (Math.abs(along) < DITCH.hw) low = Math.min(low, p.y);
        if (rear > FAR_BANK + 1) break;
        yaw = 0;
        pitch = 0;
        const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
        let steer: number;
        if (Math.abs(along) < 6 && driver === 'line') {
            // boardAndDrive's law: 4 x (the line - where it is, across the way it goes) + 3 x heading error
            const l = world(along, 0, 0);
            const ex = Math.cos(LINE_HEADING);
            const ez = -Math.sin(LINE_HEADING);
            steer = -4 * (ex * (l.x - p.x) + ez * (l.z - p.z)) + 3 * wrap(yawOf(s.ute.pose.q) - LINE_HEADING);
        } else {
            // for a point ahead: on the bridge's line 2 m on near the culvert, else the road 3 m on
            const o = onLine(along + 2, 0);
            const ru = routeU(p.x, p.z);
            const w = Math.abs(along) < 6 ? routeToWorld(o.u, o.t) : routeToWorld(ru + 3, roadT(ru + 3));
            steer = -2.5 * wrap(Math.atan2(w.x - p.x, w.z - p.z) - yawOf(s.ute.pose.q));
        }
        step({ moveZ: v.throttle, moveX: Math.max(-1, Math.min(1, steer)) });
    }
    const evs = s.events.slice(e0).filter((e) => e.kind === 'creak' || e.kind === 'break');
    const roadY = Math.min(...culvertSeats().map((q) => q.top + DITCH.seat.drop));
    return {
        nails,
        load,
        mounted: front > -FAR_BANK + 0.1,
        across: rear > FAR_BANK,
        /** Down in the ditch: the ute's root well below the road while over it. */
        inDitch: low < roadY - 0.6,
        rear,
        kinds: evs.map((e) => e.kind),
        seconds: k / 60,
        joints: s.joints.graph.size
    };
}

type Run = ReturnType<typeof cross>;
const told = (r: Run) =>
    `${r.across ? 'across' : r.inDitch ? 'IN THE DITCH' : 'not across'} (rear axle to ${r.rear.toFixed(2)} m, far bank ${FAR_BANK.toFixed(2)})` +
    `${r.kinds.length ? `, ${[...new Set(r.kinds)].join(' ')}` : ''}, ${r.nails} nails, ${r.joints} joints left`;

describe('the culvert: the ute needs a deck over its headwalls (#54)', { timeout: 1_800_000 }, () => {
    it('the headwalls: four seats a beam reaches from bank to bank, outside the wheels, a beam and a plank below the road; kerbs square at the banks between them', () => {
        const s = new LabSim({ level: valleyLevel, hazards: false });
        s.step(neutralCommand(0));
        const seats = culvertSeats();
        expect(seats.length).toBe(4);
        for (const q of seats) {
            // a beam on a seat bears at least 0.35 m on it at each end
            expect(BEAM_HALF.x - DITCH.seat.reach).toBeGreaterThanOrEqual(0.35);
            // its inner face clear of the ute's tyres (track 0.68, tyre 0.12 either side of it)
            expect(DITCH.seat.inner).toBeGreaterThan(0.68 + 0.12 + 0.05);
            // a beam with a plank on it comes up flush with the road there (within 2 cm)
            const roadAt = valleyHeight(...xz(q.u + q.bank * (q.hu + 0.5), q.t));
            expect(Math.abs(q.top + 2 * BEAM_HALF.z + 2 * PLANK_HALF.z - roadAt)).toBeLessThan(0.02);
        }
        // a 3.2 m beam laid along the road on a wheel line can't seat: 0.05 m short of a kerb's cill
        // at each end even laid dead centre
        expect(2 * (DITCH.hw - DITCH.cill) - 2 * BEAM_HALF.x).toBeGreaterThan(0.1 - 1e-9);
        // the kerbs between the headwalls: the road's height right up to the ditch's face, and the
        // ditch just inside it (cast down onto what stands there: kerb, terrain), across the road
        expect(culvertKerbs().length).toBe(2);
        for (const k of culvertKerbs())
            for (const across of [-0.8, -0.4, 0, 0.4, 0.8]) {
                const t = CULVERT_T + across;
                const at = (d: number) => {
                    const w = routeToWorld(ditchU(t) + k.bank * d, t);
                    return s.physics.groundY(w.x, w.z, k.top + 2) ?? -Infinity;
                };
                expect(Math.abs(at(DITCH.hw + 0.03) - k.top), `kerb at ${across}`).toBeLessThan(0.03);
                // the cill along its foot, square to the road (as the deck lies): the kerb's height out
                // to `hw` - `cill` from the culvert's middle on the road's line, and the ditch past it
                const sq = (d: number) => {
                    const w = routeToWorld(CU + k.bank * d, t);
                    return s.physics.groundY(w.x, w.z, k.top + 2) ?? -Infinity;
                };
                expect(Math.abs(sq(DITCH.hw - DITCH.cill + 0.01) - k.top), `cill at ${across}`).toBeLessThan(0.03);
                expect(sq(DITCH.hw - DITCH.cill - 0.01), `ditch inside the cill at ${across}`).toBeLessThan(
                    k.top - 0.5
                );
            }
    });

    it('two loose beams on the wheel lines, and the bare beam pair on the headwalls, never get the loaded ute across', () => {
        const runs = [...VARIANTS, ...OFF_LINE].flatMap((v) => [
            { v, build: 'loose beams' as const, r: cross(built('loose beams', v), v) },
            { v, build: 'bare pair' as const, r: cross(built('bare pair', v), v) }
        ]);
        console.log(
            `the culvert, loaded ute by input (rule: across once the rear axle reaches the far bank):\n` +
                runs.map(({ v, build, r }) => `  ${build}, ${v.name} (throttle ${v.throttle}): ${told(r)}`).join('\n')
        );
        for (const { v, build, r } of runs) {
            expect(r.load, 'a log’s worth in the bed').toBeGreaterThan(100);
            expect(r.mounted, `${build}, ${v.name}: the front wheels went out over the ditch`).toBe(true);
            expect(r.across, `${build}, ${v.name}: ${told(r)}`).toBe(false);
        }
    });

    it(`decks of the log dump's planks, loose and nailed, reported; the two that got it across every run when measured (nailed ${DECK.nailed}, loose ${DECK.loose}) do so`, () => {
        const builds: { build: Build; n: number; driver: Driver }[] = [
            { build: 'loose deck', n: DECK.nailed, driver: 'line' },
            { build: 'loose deck', n: DECK.loose, driver: 'line' },
            { build: 'nailed deck', n: DECK.nailed, driver: 'line' },
            { build: 'nailed deck', n: DECK.loose, driver: 'line' },
            // the first driver (heading only), on the same variations: reported, not judged
            { build: 'loose deck', n: DECK.loose, driver: 'heading' },
            { build: 'nailed deck', n: DECK.nailed, driver: 'heading' }
        ];
        const runs = [...VARIANTS, ...OFF_LINE].flatMap((v) =>
            builds.map((b) => {
                const s = built(b.build, v, b.n);
                // the deck's two end planks, where they were laid (along the bridge's line)
                const ends = [0, b.n - 1].map((i) => s.entities.find((e) => e.name === DUMP_PLANKS[i])!.id);
                const at = () => ends.map((id) => s.physics.bodies.get(id)!.body.translation());
                const laid = at();
                const r = cross(s, v, b.driver);
                const now = at();
                // how far each end plank went: outwards along the bridge (towards its bank), and across
                const endOut = Math.max(...now.map((p, i) => (i === 0 ? -1 : 1) * (alongOf(p) - alongOf(laid[i]))));
                const endAcross = Math.max(...now.map((p, i) => Math.abs(acrossOf(p) - acrossOf(laid[i]))));
                // the far end plank's outer edge, from the culvert's middle (the cill's face is at hw - cill)
                const farEdge = Math.max(...now.map((p, i) => (i === 0 ? -1 : 1) * alongOf(p) + PLANK_HALF.y));
                return { v, ...b, r, endOut, endAcross, farEdge };
            })
        );
        console.log(
            `the culvert's decks, loaded ute by input:\n` +
                runs
                    .map(
                        ({ v, build, n, driver, r, endOut, endAcross, farEdge }) =>
                            `  ${build} of ${n} (${driver} driver), ${v.name} (throttle ${v.throttle}): ${told(r)}; end planks out ${endOut.toFixed(3)} m, across ${endAcross.toFixed(3)} m, outer edge at ${farEdge.toFixed(3)} m`
                    )
                    .join('\n')
        );
        for (const { v, build, n, driver, r, endOut, farEdge } of runs) {
            expect(r.mounted, `${build} of ${n} (${driver}), ${v.name}: onto the deck`).toBe(true);
            const measured = build === 'nailed deck' ? n === DECK.nailed : n === DECK.loose;
            if (measured && driver === 'line') {
                expect(r.across, `${build} of ${n}, ${v.name}: ${told(r)}`).toBe(true);
                // the cause guarded too: the wheels don't shove an end plank off the beams' ends (before
                // the cills, across the skewed 0.04-0.16 m gap, the last one went 2.2 m). Its outer edge
                // stays at the cill's face or inside it, so the plank stays on the beams (their ends at 1.6)
                // (1 cm for the contact: a plank tipped against the face puts a corner a little past it)
                expect(
                    farEdge,
                    `${build} of ${n}, ${v.name}: an end plank past the cill (out ${endOut.toFixed(3)} m)`
                ).toBeLessThanOrEqual(DITCH.hw - DITCH.cill + 0.01);
                expect(
                    farEdge - PLANK_HALF.y,
                    `${build} of ${n}, ${v.name}: an end plank's middle off the beams`
                ).toBeLessThan(BEAM_HALF.x);
            }
        }
    });

    it('a beaver standing on the bank behind a headwall nails a laid beam into it, by input', () => {
        const s = built('loose beams', VARIANTS[0]);
        // setup: beam-2 laid on the near-right headwall's inner half, settled
        const beam = s.entities.find((e) => e.name === 'beam-3')!;
        const seat = culvertSeats().find((q) => q.bank === -1 && q.side === 1)!;
        const line = DITCH.seat.inner + BEAM_HALF.y;
        // (level, at the higher (far) headwall's top: it settles onto both)
        const p0 = world(0, line, Math.max(...culvertSeats().map((q) => q.top)) + BEAM_HALF.z + 0.03);
        s.physics.place(beam.id, pose(p0.x, p0.y, p0.z, BEAM_Q));
        for (let k = 0; k < 90; k++) s.step(neutralCommand(s.tick + 1));
        // the spot: on the beam's top, 5 cm in from its near end, over the headwall
        const bp = s.physics.bodies.get(beam.id)!.body.translation();
        const spot = world(alongOf(bp) - BEAM_HALF.x + 0.05, acrossOf(bp), seat.top + 2 * BEAM_HALF.z);
        // the beaver: on the road behind the headwall, 0.2 m back from the bank's edge (setup; the hammer drives within 35 degrees of straight down)
        const stand = world(-FAR_BANK - 0.2, acrossOf(bp), 0);
        s.fpActive = true;
        s.placePlayer(stand.x, stand.z, 0);
        let look = { yaw: 0, pitch: 0 };
        const step = (c: Partial<PlayerCommand> = {}) =>
            s.step({ ...neutralCommand(s.tick + 1, look.yaw, look.pitch), ...c });
        for (let k = 0; k < 20; k++) step();
        const eye = { x: s.player.x, y: s.player.y + EYE_HEIGHT, z: s.player.z };
        look = aim(eye, spot);
        for (let k = 0; k < 6; k++) step();
        const before = nailCount(s);
        step({ action: ACTION_NAIL });
        for (let k = 0; k < 6; k++) step();
        expect(nailCount(s), 'a nail went in').toBe(before + 1);
        const c = [...s.joints.graph.connections()].find((x) => x.a === beam.id || x.b === beam.id)!;
        expect([c.a, c.b], 'into the headwall: an anchor').toContain(GROUND);
    });

    it("a bucket resting on a headwall, or on the deck, is never taken for lost (Epic 9's crossing floors)", () => {
        // (a clear headwall, nothing built over the culvert: the middle of its top; then the middle
        // of the nailed deck)
        const seat = culvertSeats().find((q) => q.bank === 1 && q.side === -1)!;
        const sw = routeToWorld(seat.u, seat.t);
        const cases = [
            {
                name: 'on a headwall',
                s: built('loose beams', VARIANTS[0]),
                at: { x: sw.x, y: seat.top + 0.2, z: sw.z }
            },
            { name: 'on the deck', s: built('nailed deck', VARIANTS[0], DECK.nailed), at: world(0, 0, 0) }
        ];
        for (const { name, s, at } of cases) {
            // (the deck's height from its middle plank: the ground cast sees only static ground)
            const mid = s.entities.find((e) => e.name === DUMP_PLANKS[Math.floor(DECK.nailed / 2)])!;
            const y = name === 'on the deck' ? s.physics.bodies.get(mid.id)!.body.translation().y + 0.25 : at.y;
            s.physics.place(s.bucket.id, pose(at.x, y, at.z));
            for (let k = 0; k < 60 * 3; k++) s.step(neutralCommand(s.tick + 1));
            const b = s.bucket.pose.p;
            expect(s.progress.recoveries, `${name}: not recovered`).toBe(0);
            expect(Math.hypot(b.x - at.x, b.z - at.z), `${name}: still there`).toBeLessThan(0.3);
            // above the line a bucket in the ditch is taken for lost below (0.5 m under its lower rim)
            expect(b.y, `${name}: above the ditch's lost line`).toBeGreaterThan(
                Math.min(...culvertSeats().map((q) => q.top + DITCH.seat.drop)) - 0.5
            );
        }
    });
});

/** World x, z of route (u, t), as valleyHeight's arguments. */
function xz(u: number, t: number): [number, number] {
    const w = routeToWorld(u, t);
    return [w.x, w.z];
}
