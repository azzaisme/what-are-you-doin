/**
 * The gorge surge (Epic 9, #88, src/sim/hazard-surge.ts): the works' outfall surges down the gorge
 * and takes loose timber off the crossing; nailed work holds. What it takes is washed up on the near
 * bank downstream. The bridges are laid as set-up (as tests/unit/foot-crossings.test.ts lays them);
 * the beavers act by input; the surge comes by itself, through the hazard director.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF } from '../../src/assets/props.ts';
import {
    GORGE,
    GORGE_SURGE,
    ROUTE_YAW,
    VALLEY_HAZARDS,
    VALLEY_STAGES,
    WALL,
    routeT,
    routeToWorld,
    routeU,
    valleyLevel
} from '../../src/levels/valley.ts';
import { GuestSession, HostSession, listGames } from '../../src/net/session.ts';
import { MemoryHub } from '../../src/net/transport.ts';
import { SIM_HZ } from '../../src/sim/clock.ts';
import { ACTION_NAIL, neutralCommand } from '../../src/sim/commands.ts';
import { SURGE, SURGE_ACTIVE_TEXT, SURGE_PHASE, SURGE_TELL_TEXT } from '../../src/sim/hazard-surge.ts';
import { HAZARD, packHazardNet, readHazardNet } from '../../src/sim/hazards.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { shapeBox, washUpLots } from '../../src/sim/washup.ts';
import { pose, quatFromAxisAngle, quatFromYawPitchRoll, quatMul, quatRotate, vec3 } from '../../src/voxels/math.ts';

import { FLAT_ALONG_Z, hammerAt } from './bridge-helpers.ts';
import { ALONG_U, cantilever } from './crossing-helpers.ts';
import { Player } from './play.ts';

beforeAll(() => initPhysics());

const S = (s: number) => Math.round(s * SIM_HZ);
const T = 0;
const gu = GORGE.u + 1.2 * Math.sin(0.06 * T);
const near = gu - GORGE.hw;
const far = gu + GORGE.hw;
const capTop = WALL.low + 0.12;
const pierTop = WALL.low + 0.1;
/** Epic 5's layout: the pier beam reaches 1.45 m out over each span; each cantilever meets it. */
const OUT = GORGE.hw - GORGE.pierHalfU - (BEAM_HALF.x - GORGE.pierHalfU);
const NAIL_FROM = 0.55;
/** A plank laid flat across the route (its long axis along t). */
const ACROSS_U = quatMul(quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, 0, 0), FLAT_ALONG_Z);
/** From the first tell to the washup, and the most the trigger and its delay take (ticks). */
const SURGE_TICKS = S(SURGE.tellS + SURGE.pushS + SURGE.recedeS) + 2;
const TO_TELL = S(SURGE.restS + SURGE.delayS + SURGE.delayJitterS) + 5;

const nailCount = (s: LabSim) => [...s.joints.graph.connections()].reduce((n, c) => n + c.nails.length, 0);
const idOf = (s: LabSim, name: string) => s.entities.find((e) => e.name === name)!.id;
const at = (s: LabSim, name: string) => {
    const p = s.physics.bodies.get(idOf(s, name))!.body.translation();
    return { u: routeU(p.x, p.z), t: routeT(p.x, p.z), y: p.y, x: p.x, z: p.z };
};
const hazardTexts = (s: LabSim) => s.events.filter((e) => e.kind === 'hazard').map((e) => e.text);

/**
 * The gorge's stage, hazards on, past the director's quiet start: the bucket at the stage's start,
 * a beaver (by input from there) walked up to the near rim, where it stands.
 */
function gorge(): { s: LabSim; pl: Player } {
    const s = new LabSim({ level: valleyLevel });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = 3;
    const b = VALLEY_STAGES[3].bucket;
    s.physics.place(s.bucket.id, pose(b.x, b.y + 0.02, b.z));
    const st = routeToWorld(near - 6, T - 1.5);
    s.placePlayer(st.x, st.z, ROUTE_YAW, 0);
    const pl = new Player(s);
    pl.yaw = ROUTE_YAW;
    const rim = routeToWorld(near - 1.6, T - 1.5);
    expect(pl.walkTo(rim.x, rim.z, 0.3, 1200, 0.6), 'to the near rim').toBe(true);
    while (s.tick < S(HAZARD.graceS) + 10) pl.step();
    return { s, pl };
}

/** Set-up: the pier beam laid loose across the pier. */
function pierBeam(s: LabSim): void {
    const pc = routeToWorld(gu, T);
    s.physics.place(idOf(s, 'beam-5'), pose(pc.x, pierTop + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
}

/** Set-up: `n` nails through the pier beam's middle into the pier (the pier takes nails, #175). */
function nailPier(s: LabSim, n: number): number {
    let got = 0;
    for (let k = 0; k < 6 && got < n; k++) {
        const y = at(s, 'beam-5').y;
        const p = routeToWorld(gu + 0.06 * ((k >> 1) - 0.5), T + (k % 2 ? 0.05 : -0.05));
        const before = nailCount(s);
        hammerAt(s.joints, { x: p.x, y: y + BEAM_HALF.z + 0.05, z: p.z }, s.tick);
        if (nailCount(s) > before) got++;
    }
    for (let k = 0; k < 30; k++) s.step(neutralCommand(s.tick + 1));
    return got;
}

/**
 * Set-up: Epic 5's other layouts (tests/unit/foot-crossings.test.ts's `stack`): the pier beam on the
 * pier (`pierNails` into it), a span from each side resting `ov` onto its ends, `spanNails` of them
 * (the near one first) nailed down into it, 3 nails each. Returns the nails that went in.
 */
function stack(s: LabSim, ov: number, spanNails: number, pierNails: number): number {
    pierBeam(s);
    let got = nailPier(s, pierNails);
    const top = Math.max(pierTop + 2 * BEAM_HALF.z, capTop) + BEAM_HALF.z + 0.03;
    const spans = [
        ['beam-6', -1],
        ['beam-7', 1]
    ] as const;
    for (const [name, dir] of spans) {
        const c = routeToWorld(gu + dir * (2 * BEAM_HALF.x - ov), T);
        s.physics.place(idOf(s, name), pose(c.x, top, c.z, ALONG_U));
    }
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    for (const [name, dir] of spans.slice(0, spanNails)) {
        const y = at(s, name).y;
        let n = 0;
        for (let k = 0; k < 12 && n < 3; k++) {
            const p = routeToWorld(gu + dir * (BEAM_HALF.x - ov + 0.07 + 0.08 * (k >> 1)), T + (k % 2 ? 0.05 : -0.05));
            const before = nailCount(s);
            hammerAt(s.joints, { x: p.x, y: y + BEAM_HALF.z + 0.05, z: p.z }, s.tick);
            if (nailCount(s) > before) n++;
        }
        got += n;
    }
    for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
    return got;
}

/** The lever as it was before the pier took nails: the near span nailed in, the pier beam and far span loose. */
const lever = (s: LabSim) => stack(s, 0.6, 1, 0);

/** A beam's two ends (world), the one further up the road first. */
function endsOf(s: LabSim, name: string) {
    const b = s.physics.bodies.get(idOf(s, name))!.body;
    const t = b.translation();
    const ax = quatRotate(b.rotation(), BEAM_HALF.x, 0, 0, vec3());
    const e = [
        { x: t.x + ax.x, y: t.y + ax.y, z: t.z + ax.z },
        { x: t.x - ax.x, y: t.y - ax.y, z: t.z - ax.z }
    ];
    return routeU(e[0].x, e[0].z) > routeU(e[1].x, e[1].z) ? { tip: e[0], back: e[1] } : { tip: e[1], back: e[0] };
}

/**
 * By input: to a beam washed up on the near bank (lying along t), take it near its road-side end,
 * lift it, turn up the road (it swings round ahead), and step sideways onto the road's line.
 */
function fetchSpan(s: LabSim, pl: Player, name: string): void {
    const b = s.physics.bodies.get(idOf(s, name))!.body.translation();
    const u = routeU(b.x, b.z);
    const end = routeT(b.x, b.z) + BEAM_HALF.x;
    const by = routeToWorld(u, end + 0.45);
    pl.pitch = 0;
    expect(pl.walkTo(by.x, by.z, 0.12, 2400, 0.6), `to the ${name} on the bank`).toBe(true);
    const g = routeToWorld(u, end - 0.25);
    pl.lookAt(g.x, b.y + BEAM_HALF.z, g.z, 20);
    pl.step({ grab: true });
    pl.step({}, 10);
    expect(s.physics.heldIdOf(0), `took the ${name}`).toBe(idOf(s, name));
    for (let i = 0; i < 40; i++) {
        pl.pitch += (-0.15 - pl.pitch) / 10;
        pl.step();
    }
    const y0 = pl.yaw;
    const d = Math.atan2(Math.sin(ROUTE_YAW - y0), Math.cos(ROUTE_YAW - y0));
    for (let i = 1; i <= 120; i++) {
        pl.yaw = y0 + (d * i) / 120;
        pl.step();
    }
    for (let i = 0; i < 600 && Math.abs(routeT(s.player.x, s.player.z)) > 0.03; i++)
        pl.step({ moveX: Math.max(-0.5, Math.min(0.5, -routeT(s.player.x, s.player.z) * 2)) });
    pl.step({}, 30);
    expect(s.physics.heldIdOf(0), `still holding the ${name}`).toBe(idOf(s, name));
}

/**
 * By input: carrying a span (fetchSpan), up to the near rim until its far end is 0.3 m onto the pier
 * beam's end; square it on the road's line, lower it to just over the pier beam, and let go: its
 * back end comes down on the cap.
 */
function layNearSpan(s: LabSim, pl: Player, name: string): void {
    const tipU = () => routeU(endsOf(s, name).tip.x, endsOf(s, name).tip.z);
    for (let i = 0; i < 900 && tipU() < gu - BEAM_HALF.x + 0.3; i++)
        pl.step({ moveZ: 0.7, moveX: Math.max(-0.3, Math.min(0.3, -routeT(s.player.x, s.player.z) * 2)) });
    pl.step({}, 30);
    const line = () => {
        const e = endsOf(s, name);
        return { tip: routeT(e.tip.x, e.tip.z), back: routeT(e.back.x, e.back.z) };
    };
    const steer = () => {
        const { tip, back } = line();
        pl.yaw += Math.max(-0.004, Math.min(0.004, (tip - back) * 0.02));
        return { moveX: Math.max(-0.2, Math.min(0.2, -((tip + back) / 2) * 3)) };
    };
    for (let i = 0; i < 400; i++) {
        const { tip, back } = line();
        if (Math.abs(tip) < 0.02 && Math.abs(back) < 0.02) break;
        pl.step(steer());
    }
    for (let i = 0; i < 300 && Math.max(endsOf(s, name).tip.y, endsOf(s, name).back.y) - WALL.low > 0.45; i++) {
        pl.pitch -= 0.004;
        pl.step(steer());
    }
    pl.step({}, 30);
    pl.step({ grab: true });
    pl.step({}, 90);
    expect(s.physics.heldIdOf(0), 'let go').toBe(-1);
}

/** By input: along the road's line (t 0) to route u `u`, at `speed` (forward or back as needed). */
function walkLine(s: LabSim, pl: Player, u: number, speed = 0.4): void {
    const ahead = u > routeU(s.player.x, s.player.z);
    pl.yaw = ROUTE_YAW + (ahead ? 0 : Math.PI);
    pl.pitch = 0;
    for (let i = 0; i < 2400; i++) {
        const at0 = routeU(s.player.x, s.player.z);
        if (ahead ? at0 >= u : at0 <= u) break;
        const t = routeT(s.player.x, s.player.z);
        pl.step({ moveZ: speed, moveX: Math.max(-0.3, Math.min(0.3, (ahead ? -t : t) * 3)) });
    }
    pl.step({}, 30);
}

/**
 * By input: from where it stands, nail down through the top of `name` at the points along the road
 * (route u), side by side across it (6 cm either side of the line), until `want` more nails are in.
 * Returns how many went in.
 */
function nailDown(s: LabSim, pl: Player, name: string, us: number[], want: number): number {
    const n0 = nailCount(s);
    for (let k = 0; k < us.length * 2 && nailCount(s) < n0 + want; k++) {
        const w = routeToWorld(us[k >> 1], T + (k % 2 ? 0.06 : -0.06));
        const e = endsOf(s, name);
        // the top of the beam there (it may lie a little sloped)
        const f = (us[k >> 1] - routeU(e.back.x, e.back.z)) / (routeU(e.tip.x, e.tip.z) - routeU(e.back.x, e.back.z));
        const y = e.back.y + (e.tip.y - e.back.y) * Math.max(0, Math.min(1, f)) + BEAM_HALF.z;
        pl.lookAt(w.x, y, w.z, 15);
        pl.step({ action: ACTION_NAIL });
        pl.step({}, 10);
    }
    return nailCount(s) - n0;
}

/**
 * By input: carrying a span (fetchSpan), out along the road's line over the near span and onto the
 * pier beam, until the span's back end is 0.3 m short of the pier beam's far end (its tip then over
 * the far cap); square it on the line, lower it a little, and let go.
 */
function layFarSpan(s: LabSim, pl: Player, name: string): void {
    const want = gu + BEAM_HALF.x - 0.3;
    for (let i = 0; i < 2400 && routeU(endsOf(s, name).back.x, endsOf(s, name).back.z) < want; i++) {
        const e = endsOf(s, name);
        pl.yaw += Math.max(-0.003, Math.min(0.003, (routeT(e.tip.x, e.tip.z) - routeT(e.back.x, e.back.z)) * 0.02));
        pl.step({ moveZ: 0.5, moveX: Math.max(-0.3, Math.min(0.3, -routeT(s.player.x, s.player.z) * 3)) });
    }
    pl.step({}, 30);
    for (let i = 0; i < 300 && endsOf(s, name).back.y - WALL.low > 0.55; i++) {
        const e = endsOf(s, name);
        pl.pitch -= 0.004;
        pl.yaw += Math.max(-0.003, Math.min(0.003, (routeT(e.tip.x, e.tip.z) - routeT(e.back.x, e.back.z)) * 0.02));
        pl.step();
    }
    pl.step({}, 30);
    pl.step({ grab: true });
    pl.step({}, 90);
    expect(s.physics.heldIdOf(0), 'let go').toBe(-1);
}

/**
 * By input: the bucket (set-up: set down on the road 3.5 m short of the near rim) picked up and carried
 * along the road's line over the gorge to the far side. Whether it got over, held.
 */
function carryOver(s: LabSim): { over: boolean; furthest: number } {
    const bw = routeToWorld(near - 3.5, T + 0.4);
    s.physics.place(s.bucket.id, pose(bw.x, WALL.low + 0.1, bw.z));
    for (let k = 0; k < 30; k++) s.step(neutralCommand(s.tick + 1));
    const st = routeToWorld(near - 4.6, T);
    s.placePlayer(st.x, st.z, ROUTE_YAW);
    const pl = new Player(s);
    pl.yaw = ROUTE_YAW;
    pl.step({}, 20);
    expect(pl.grabBucket(), 'picked up the bucket').toBe(true);
    const ahead = routeToWorld(near + 1, T);
    pl.lookAt(ahead.x, s.player.y + EYE_HEIGHT, ahead.z, 30);
    let furthest = -Infinity;
    for (const u of [near - 2.2, near - 0.3, near + OUT - 0.3, gu, far - OUT + 0.3, far + 0.3, far + 1.8]) {
        const w = routeToWorld(u, T);
        const ok = pl.walkTo(w.x, w.z, 0.3, 1500, 0.5);
        furthest = Math.max(furthest, routeU(s.player.x, s.player.z));
        if (!ok) break;
    }
    pl.step({}, 60);
    const p = s.bucket.pose.p;
    return { over: s.physics.heldIdOf(0) === s.bucket.id && routeU(p.x, p.z) > far && p.y > WALL.low - 0.5, furthest };
}

/**
 * By input, the beaver waits on the near rim a surge's whole span: none comes (a bridge nailed into the
 * ground throughout sets off none). Then set-up: a loose plank laid across the deck over the pier, to
 * bring one.
 */
function noSurgeThenPlank(s: LabSim, pl: Player): void {
    for (let k = 0; k < TO_TELL + SURGE_TICKS; k++) pl.step();
    expect(s.hazards.surge!.count, 'a bridge nailed down throughout sets off no surge').toBe(0);
    const c = routeToWorld(gu, T);
    const top = Math.max(...['beam-5', 'beam-6', 'beam-7'].map((n) => at(s, n).y)) + BEAM_HALF.z + 0.1;
    s.physics.place(idOf(s, 'extra-plank-5'), pose(c.x, top, c.z, ACROSS_U));
    for (let k = 0; k < 60; k++) pl.step();
}

/**
 * By input, the beaver stands on the near rim (stepping in place: it only waits) while the surge comes
 * and goes. Returns when it set off (tick of the tell) and the joints' peak utilization meanwhile.
 */
function weather(
    s: LabSim,
    pl: Player
): { tell: number; peakUtil: number; before: number; brokeUp: number; brokeDown: number } {
    const sg = s.hazards.surge!;
    let tell = -1;
    let peakUtil = 0;
    let before = 0;
    /** Nails that broke while the pier beam was up at the deck, and once it was down in the gorge. */
    let brokeUp = 0;
    let brokeDown = 0;
    for (let k = 0; k < TO_TELL + SURGE_TICKS + 60 && !(tell >= 0 && sg.phase === SURGE_PHASE.idle); k++) {
        const nb = nailCount(s);
        pl.step();
        const lost = nb - nailCount(s);
        if (lost > 0) {
            if (at(s, 'beam-5').y > WALL.low - 0.5) brokeUp += lost;
            else brokeDown += lost;
        }
        if (tell < 0 && sg.phase !== SURGE_PHASE.idle) tell = s.tick;
        for (const [, st] of s.joints.health.states)
            if (sg.phase !== SURGE_PHASE.idle) peakUtil = Math.max(peakUtil, st.util);
            else if (tell < 0) before = Math.max(before, st.util);
    }
    return { tell, peakUtil, before, brokeUp, brokeDown };
}

describe('the gorge surge (#88)', { timeout: 900_000 }, () => {
    it('level data: it runs down the gorge past the crossing; its washup lies on the near bank, downstream, out of the gap', () => {
        const sp = VALLEY_HAZARDS.surge!;
        const mid = routeToWorld(gu, T);
        expect(sp.zone(mid.x, mid.z), 'over the crossing').toBe(true);
        const rim = routeToWorld(near - 0.5, T);
        expect(sp.zone(rim.x, rim.z), 'not on the rim').toBe(false);
        expect(sp.top - WALL.low).toBeCloseTo(GORGE_SURGE.over, 6);
        for (const w of sp.washup) {
            const u = routeU(w.x, w.z);
            const t = routeT(w.x, w.z);
            expect(u, 'on the near side').toBeLessThan(near - 1);
            expect(t, 'downstream of the road').toBeLessThan(T - 2);
            expect(sp.zone(w.x, w.z)).toBe(false);
            expect(w.y, 'up on the bank').toBeGreaterThan(WALL.low - 0.1);
        }
        // downstream is towards -t
        const d = routeToWorld(0, -1);
        const o = routeToWorld(0, 0);
        expect(sp.dir.x * (d.x - o.x) + sp.dir.z * (d.z - o.z)).toBeCloseTo(1, 6);
    });

    it('a lone loose pier beam: the surge comes by itself (its tell, then the push), sweeps it off and leaves it on the near bank', () => {
        const { s, pl } = gorge();
        pierBeam(s);
        const r = weather(s, pl);
        const b = at(s, 'beam-5');
        const w = VALLEY_HAZARDS.surge!.washup[0];
        console.log(
            `gorge surge, a lone loose pier beam: tell at ${r.tell}, left at u ${b.u.toFixed(2)} t ${b.t.toFixed(2)} (washup ${routeU(w.x, w.z).toFixed(2)}, ${routeT(w.x, w.z).toFixed(2)})`
        );
        expect(r.tell, 'it came').toBeGreaterThan(0);
        expect(hazardTexts(s)).toContain(SURGE_TELL_TEXT);
        expect(hazardTexts(s)).toContain(SURGE_ACTIVE_TEXT);
        expect(Math.hypot(b.x - w.x, b.z - w.z), 'left at the first washup spot').toBeLessThan(0.6);
        expect(s.hazards.surge!.moved).toBe(1);
    });

    for (const nails of [3, 2])
        it(`the nailed cantilevers (${nails} nails each) and the loose pier beam jammed between their tips: all hold, the nails well under their break`, () => {
            const { s, pl } = gorge();
            pierBeam(s);
            expect(cantilever(s, 'beam-6', near, 1, OUT, T, capTop, nails, NAIL_FROM)).toBe(nails);
            expect(cantilever(s, 'beam-7', far, -1, OUT, T, capTop, nails, NAIL_FROM)).toBe(nails);
            for (let k = 0; k < 60; k++) pl.step();
            const before = ['beam-5', 'beam-6', 'beam-7'].map((n) => at(s, n));
            const r = weather(s, pl);
            const moved = ['beam-5', 'beam-6', 'beam-7'].map((n, i) => {
                const a = at(s, n);
                return Math.hypot(a.x - before[i].x, a.y - before[i].y, a.z - before[i].z);
            });
            console.log(
                `gorge surge, cantilevers nailed ${nails} each, the pier beam jammed loose: tell at ${r.tell}; moved ${moved.map((m) => m.toFixed(3)).join(', ')} m (pier beam, near, far); peak nail utilization ${r.peakUtil.toFixed(3)} (before the surge ${r.before.toFixed(3)}); nails ${nailCount(s)}`
            );
            expect(r.tell, 'it came').toBeGreaterThan(0);
            expect(nailCount(s), 'every nail holds').toBe(2 * nails);
            expect(r.peakUtil, 'the nails well under their break').toBeLessThanOrEqual(0.5);
            expect(moved[0], 'the jammed pier beam held').toBeLessThan(0.4);
            expect(moved[1]).toBeLessThan(0.1);
            expect(moved[2]).toBeLessThan(0.1);
            expect(s.hazards.surge!.moved).toBe(0);
        });

    it('Epic 5’s layout laid with no nails (the cantilevers loose on the caps, the pier beam between them): all three swept, and left on the near bank', () => {
        const { s, pl } = gorge();
        pierBeam(s);
        expect(cantilever(s, 'beam-6', near, 1, OUT, T, capTop, 0, NAIL_FROM)).toBe(0);
        expect(cantilever(s, 'beam-7', far, -1, OUT, T, capTop, 0, NAIL_FROM)).toBe(0);
        for (let k = 0; k < 60; k++) pl.step();
        const r = weather(s, pl);
        const names = ['beam-5', 'beam-6', 'beam-7'];
        const spots = VALLEY_HAZARDS.surge!.washup;
        const left = names.map((n) => at(s, n));
        console.log(
            `gorge surge, Epic 5's layout with no nails: tell at ${r.tell}; left at ${left.map((a) => `(${a.u.toFixed(2)}, ${a.t.toFixed(2)})`).join(' ')}`
        );
        expect(r.tell).toBeGreaterThan(0);
        expect(s.hazards.surge!.moved, 'all three').toBe(3);
        for (const a of left)
            expect(Math.min(...spots.map((w) => Math.hypot(a.x - w.x, a.z - w.z))), 'on a washup spot').toBeLessThan(
                0.6
            );
    });

    it('the lever with its pier beam not nailed to the pier: swept whole, its loose span too, all left on the near bank; no nail gives while it is up at the deck', () => {
        const { s, pl } = gorge();
        expect(lever(s)).toBe(3);
        const r = weather(s, pl);
        const left = ['beam-5', 'beam-6', 'beam-7'].map((n) => at(s, n));
        console.log(
            `gorge surge, the lever (near span nailed 3 into the unanchored pier beam, far span loose): tell at ${r.tell}; left at ${left.map((a) => `(${a.u.toFixed(2)}, ${a.t.toFixed(2)})`).join(' ')}; washed up ${s.hazards.surge!.moved} lots; nails broken up at the deck ${r.brokeUp}, down in the gorge ${r.brokeDown} (a 4.6 m fall)`
        );
        expect(r.tell).toBeGreaterThan(0);
        expect(r.brokeUp, 'no nail gives to the push').toBe(0);
        for (const a of left) expect(a.u, 'off the gorge, on the near bank').toBeLessThan(near - 1);
    });

    /** Set-up: two beams nailed one on the other, and a third alone, down in the gorge; settled. */
    const downInTheGorge = (s: LabSim) => {
        const bed = routeToWorld(gu, T - 8);
        const y0 = WALL.low - 3;
        s.physics.place(idOf(s, 'beam-5'), pose(bed.x, y0, bed.z, ALONG_U));
        s.physics.place(idOf(s, 'beam-6'), pose(bed.x, y0 + 2 * BEAM_HALF.z + 0.005, bed.z, ALONG_U));
        const lone = routeToWorld(gu - 1, T - 10);
        s.physics.place(idOf(s, 'beam-7'), pose(lone.x, y0, lone.z, ALONG_U));
        for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
        let got = 0;
        for (let k = 0; k < 6 && got < 2; k++) {
            const p = routeToWorld(gu + 0.2 * (k - 2), T - 8);
            const before = nailCount(s);
            hammerAt(s.joints, { x: p.x, y: at(s, 'beam-6').y + BEAM_HALF.z + 0.05, z: p.z }, s.tick);
            if (nailCount(s) > before) got++;
        }
        expect(got, 'nailed (set-up)').toBe(2);
    };
    const groupOf = (s: LabSim) => (id: number) => {
        const out = [id];
        for (let k = 0; k < out.length; k++)
            for (const c of s.joints.graph.connections()) {
                const o = c.a === out[k] ? c.b : c.b === out[k] ? c.a : null;
                if (o !== null && o >= 0 && !out.includes(o)) out.push(o);
            }
        return { ids: out, anchored: false };
    };
    /** The deepest any two of these pieces sink into each other (m; negative: into), from Rapier's contacts. */
    const deepest = (s: LabSim, names: string[], others: string[]) => {
        let d = Infinity;
        for (const n of names)
            for (const o of others) {
                const b1 = s.physics.bodies.get(idOf(s, n))!;
                const b2 = s.physics.bodies.get(idOf(s, o))!;
                for (const c1 of b1.colliders)
                    for (const c2 of b2.colliders)
                        s.physics.world.contactPair(c1, c2, (m) => {
                            for (let k = 0; k < m.numContacts(); k++) d = Math.min(d, m.contactDist(k));
                        });
            }
        return d;
    };
    /** The lowest point of these pieces' shapes (m). */
    const lowest = (s: LabSim, names: string[]) =>
        Math.min(
            ...names.map((n) => {
                const b = s.physics.bodies.get(idOf(s, n))!;
                return shapeBox(b.shape!, b.body.translation(), b.body.rotation()).min.y;
            })
        );

    it('the washup moves a nailed group together, as it lies, where it clears what is put down there; 2 s on, nothing sinks into anything', () => {
        const s = new LabSim({ level: valleyLevel, hazards: false });
        s.step(neutralCommand(0));
        downInTheGorge(s);
        const a0 = at(s, 'beam-5');
        const b0 = at(s, 'beam-6');
        const names = ['beam-5', 'beam-6', 'beam-7'];
        const spots = VALLEY_HAZARDS.surge!.washup;
        const lots = washUpLots(
            s.physics,
            names.map((n) => idOf(s, n)),
            spots,
            (y) => y < WALL.low - 1,
            groupOf(s)
        );
        expect(
            lots.map((l) => l.length),
            'the pair, then the lone beam'
        ).toEqual([2, 1]);
        const a = at(s, 'beam-5');
        const b = at(s, 'beam-6');
        expect(nailCount(s), 'still nailed').toBe(2);
        expect(
            Math.hypot(a.x - b.x - (a0.x - b0.x), a.y - b.y - (a0.y - b0.y), a.z - b.z - (a0.z - b0.z)),
            'as they lay'
        ).toBeLessThan(1e-4);
        expect(Math.hypot(a.x - spots[0].x, a.z - spots[0].z), 'the pair at the first spot').toBeLessThan(1e-4);
        // the lone beam: the first spot clear of the pair (the pair lies along the road, across the
        // first row's spots)
        const c = at(s, 'beam-7');
        const k = spots.findIndex((w) => Math.hypot(c.x - w.x, c.z - w.z) < 1e-4);
        console.log(`the washup: the pair at spot 0, the lone beam at spot ${k}`);
        expect(k, 'on a spot').toBeGreaterThan(0);
        // between the lots (the pair's own two beams, nailed one on the other, are one lot): as put
        // down (a tick on, before the solver has pushed anything apart) and 2 s on
        s.step(neutralCommand(s.tick + 1));
        const d0 = deepest(s, ['beam-7'], ['beam-5', 'beam-6']);
        for (let n = 0; n < 119; n++) s.step(neutralCommand(s.tick + 1));
        const d = deepest(s, ['beam-7'], ['beam-5', 'beam-6']);
        const own = deepest(s, ['beam-5'], ['beam-6']);
        console.log(
            `the washup: the deepest contact between the lots as put down ${d0 === Infinity ? 'none' : d0.toFixed(4)} m, 2 s on ${d === Infinity ? 'none' : d.toFixed(4)} m (within the nailed pair, ${own === Infinity ? 'none' : own.toFixed(4)} m, as it lay)`
        );
        expect(d0, 'no lot put down into another').toBeGreaterThanOrEqual(-0.01);
        expect(d, 'nor sunk into one 2 s on').toBeGreaterThanOrEqual(-0.01);
    });

    it('a nailed group washed up tilted: its lowest point, not its lowest middle, goes where a piece alone would have its own', () => {
        const s = new LabSim({ level: valleyLevel, hazards: false });
        s.step(neutralCommand(0));
        downInTheGorge(s);
        // set-up: the pair turned 25 degrees about the road (rigidly, nails and all), as if it lay on a slope
        const lead = s.physics.bodies.get(idOf(s, 'beam-5'))!.body;
        const o = { ...lead.translation() };
        const tilt = quatFromAxisAngle(
            routeToWorld(1, 0).x - routeToWorld(0, 0).x,
            0,
            routeToWorld(1, 0).z - routeToWorld(0, 0).z,
            (25 * Math.PI) / 180
        );
        for (const n of ['beam-5', 'beam-6']) {
            const b = s.physics.bodies.get(idOf(s, n))!.body;
            const p = b.translation();
            const r = quatRotate(tilt, p.x - o.x, p.y - o.y, p.z - o.z, vec3());
            b.setTranslation({ x: o.x + r.x, y: o.y + r.y, z: o.z + r.z }, true);
            b.setRotation(quatMul(tilt, b.rotation()), true);
        }
        const spots = VALLEY_HAZARDS.surge!.washup;
        washUpLots(
            s.physics,
            ['beam-5', 'beam-6'].map((n) => idOf(s, n)),
            spots,
            (y) => y < WALL.low - 1,
            groupOf(s)
        );
        const b5 = s.physics.bodies.get(idOf(s, 'beam-5'))!;
        const floor = spots[0].y + shapeBox(b5.shape!, vec3(), b5.spawn.q).min.y;
        const lo = lowest(s, ['beam-5', 'beam-6']);
        console.log(
            `the tilted pair washed up: its lowest point ${(lo - floor).toFixed(4)} m from where a lone beam's would be`
        );
        expect(Math.abs(lo - floor), 'its lowest point on the floor').toBeLessThan(1e-4);
        expect(nailCount(s)).toBe(2);
    });

    it('layout (1) with the pier beam nailed to the pier (1 nail) and the cantilevers 3 each: no surge for it alone; a loose plank on it brings one, and the plank goes while all the bridge holds, the nails well under their break', () => {
        const { s, pl } = gorge();
        pierBeam(s);
        expect(nailPier(s, 1)).toBe(1);
        expect(cantilever(s, 'beam-6', near, 1, OUT, T, capTop, 3, NAIL_FROM)).toBe(3);
        expect(cantilever(s, 'beam-7', far, -1, OUT, T, capTop, 3, NAIL_FROM)).toBe(3);
        for (let k = 0; k < 60; k++) pl.step();
        noSurgeThenPlank(s, pl);
        const names = ['beam-5', 'beam-6', 'beam-7'];
        const before = names.map((n) => at(s, n));
        const r = weather(s, pl);
        const moved = names.map((n, i) => {
            const a = at(s, n);
            return Math.hypot(a.x - before[i].x, a.y - before[i].y, a.z - before[i].z);
        });
        console.log(
            `gorge surge, layout (1) all nailed: tell at ${r.tell}; moved ${moved.map((m) => m.toFixed(3)).join(', ')} m; peak nail utilization ${r.peakUtil.toFixed(3)} (before ${r.before.toFixed(3)}); nails ${nailCount(s)}`
        );
        expect(r.tell).toBeGreaterThan(0);
        expect(nailCount(s), 'every nail holds').toBe(7);
        expect(r.peakUtil).toBeLessThanOrEqual(0.5);
        for (const m of moved) expect(m).toBeLessThan(0.1);
        expect(s.hazards.surge!.moved, 'the loose plank swept and washed up').toBe(1);
    });

    it('the lever with everything nailed (the pier beam to the pier, both spans into it): no surge for it alone; with a loose plank on it, the plank goes and all the lever holds', () => {
        const { s, pl } = gorge();
        expect(stack(s, 0.6, 2, 1)).toBe(7);
        for (let k = 0; k < 60; k++) pl.step();
        noSurgeThenPlank(s, pl);
        const names = ['beam-5', 'beam-6', 'beam-7'];
        const before = names.map((n) => at(s, n));
        const r = weather(s, pl);
        const moved = names.map((n, i) => {
            const a = at(s, n);
            return Math.hypot(a.x - before[i].x, a.y - before[i].y, a.z - before[i].z);
        });
        console.log(
            `gorge surge, the lever all nailed: tell at ${r.tell}; moved ${moved.map((m) => m.toFixed(3)).join(', ')} m; peak nail utilization ${r.peakUtil.toFixed(3)} (before ${r.before.toFixed(3)}); nails ${nailCount(s)}`
        );
        expect(r.tell).toBeGreaterThan(0);
        expect(nailCount(s), 'every nail holds').toBe(7);
        expect(r.peakUtil).toBeLessThanOrEqual(0.5);
        for (const m of moved) expect(m).toBeLessThan(0.1);
        expect(s.hazards.surge!.moved, 'the loose plank swept and washed up').toBe(1);
    });

    it('the pier beam nailed once, the spans loose 0.3 m onto its ends (the layout that crosses): the spans are swept and washed up; the pier beam stays', () => {
        const { s, pl } = gorge();
        expect(stack(s, 0.3, 0, 1)).toBe(1);
        for (let k = 0; k < 60; k++) pl.step();
        const p0 = at(s, 'beam-5');
        const r = weather(s, pl);
        const p = at(s, 'beam-5');
        const spots = VALLEY_HAZARDS.surge!.washup;
        const spans = ['beam-6', 'beam-7'].map((n) => at(s, n));
        console.log(
            `gorge surge, the one-nail pier beam and loose spans: tell at ${r.tell}; the pier beam moved ${Math.hypot(p.x - p0.x, p.y - p0.y, p.z - p0.z).toFixed(3)} m; spans at ${spans.map((a) => `(${a.u.toFixed(2)}, ${a.t.toFixed(2)})`).join(' ')}; nails ${nailCount(s)}`
        );
        expect(r.tell).toBeGreaterThan(0);
        expect(nailCount(s), 'its nail holds').toBe(1);
        expect(Math.hypot(p.x - p0.x, p.y - p0.y, p.z - p0.z), 'the pier beam stays').toBeLessThan(0.1);
        expect(s.hazards.surge!.moved, 'both spans').toBe(2);
        for (const a of spans)
            expect(Math.min(...spots.map((w) => Math.hypot(a.x - w.x, a.z - w.z))), 'on a washup spot').toBeLessThan(
                0.6
            );
    });

    it('rebuilt after the surge, solo and by input: both spans fetched from the washup and laid, the near one nailed down at both ends and the pier beam nailed into the pier on the way; the bucket carried over', () => {
        const { s, pl } = gorge();
        expect(stack(s, 0.3, 0, 1)).toBe(1);
        for (let k = 0; k < 60; k++) pl.step();
        weather(s, pl);
        expect(s.hazards.surge!.moved, 'both spans swept').toBe(2);
        // the near span from the bank, laid from the near cap onto the pier beam's end
        fetchSpan(s, pl, 'beam-6');
        layNearSpan(s, pl, 'beam-6');
        const e6 = endsOf(s, 'beam-6');
        console.log(
            `gorge surge rebuilt: the near span laid by input, back end at u ${routeU(e6.back.x, e6.back.z).toFixed(2)} (${(e6.back.y - WALL.low).toFixed(2)} m up), tip at u ${routeU(e6.tip.x, e6.tip.z).toFixed(2)} (${(e6.tip.y - WALL.low).toFixed(2)} m up), ${(routeU(e6.tip.x, e6.tip.z) - (gu - BEAM_HALF.x)).toFixed(2)} m onto the pier beam`
        );
        expect(routeU(e6.back.x, e6.back.z), 'its back end on the near cap').toBeLessThan(near - 0.3);
        expect(e6.back.y, 'resting on the cap').toBeGreaterThan(capTop);
        expect(routeU(e6.tip.x, e6.tip.z) - (gu - BEAM_HALF.x), 'onto the pier beam').toBeGreaterThan(0.15);
        expect(e6.tip.y, 'resting on the pier beam').toBeGreaterThan(pierTop + 2 * BEAM_HALF.z);
        // nailed down: its back end into the cap (from behind it), its tip into the pier beam (from
        // out on it), then out onto the pier beam to nail that into the pier (a lone span on a
        // one-nail pier beam tips it: see the PR)
        const back = routeU(e6.back.x, e6.back.z);
        walkLine(s, pl, back - 0.45);
        const nBack = nailDown(s, pl, 'beam-6', [back + 0.06, back + 0.15, back + 0.24, back + 0.33], 4);
        const tip = routeU(e6.tip.x, e6.tip.z);
        // (0.9 m short of the tip: nearer, the lone span's tip end sinks under the beaver)
        walkLine(s, pl, tip - 0.9);
        const nTip = nailDown(s, pl, 'beam-6', [tip - 0.21, tip - 0.13, tip - 0.05], 4);
        walkLine(s, pl, gu - 0.45);
        const nPier = nailDown(s, pl, 'beam-5', [gu - 0.04, gu + 0.05, gu + 0.14], 3);
        console.log(
            `gorge surge rebuilt: nails by input, ${nBack} at the near span's back end, ${nTip} at its tip, ${nPier} more into the pier`
        );
        expect(nBack, 'its back end nailed into the cap').toBe(4);
        expect(nTip, 'its tip nailed into the pier beam').toBe(4);
        expect(nPier, 'the pier beam nailed into the pier').toBe(3);
        // back to the bank for the far span, out over the near span with it, and laid
        walkLine(s, pl, near - 3);
        fetchSpan(s, pl, 'beam-7');
        layFarSpan(s, pl, 'beam-7');
        const e7 = endsOf(s, 'beam-7');
        const nails = nailCount(s);
        console.log(
            `gorge surge rebuilt: the far span laid by input, back end at u ${routeU(e7.back.x, e7.back.z).toFixed(2)} (${(e7.back.y - WALL.low).toFixed(2)} m up, ${(gu + BEAM_HALF.x - routeU(e7.back.x, e7.back.z)).toFixed(2)} m onto the pier beam), tip at u ${routeU(e7.tip.x, e7.tip.z).toFixed(2)} (${(e7.tip.y - WALL.low).toFixed(2)} m up, ${(routeU(e7.tip.x, e7.tip.z) - far).toFixed(2)} m onto the far cap); ${nails} nails`
        );
        expect(nails, 'every nail held under the beaver carrying the span').toBe(1 + nBack + nTip + nPier);
        expect(gu + BEAM_HALF.x - routeU(e7.back.x, e7.back.z), 'its back end on the pier beam').toBeGreaterThan(0.15);
        expect(e7.back.y, 'resting on the pier beam').toBeGreaterThan(pierTop + 2 * BEAM_HALF.z);
        expect(routeU(e7.tip.x, e7.tip.z) - far, 'its tip onto the far cap').toBeGreaterThan(0.2);
        expect(e7.tip.y, 'resting on the cap').toBeGreaterThan(capTop);
        // the bucket carried over
        const r = carryOver(s);
        console.log(
            `gorge surge rebuilt: the bucket ${r.over ? 'over' : 'not over'}, furthest ${(r.furthest - near).toFixed(2)} m out; falls ${s.progress.falls}`
        );
        expect(r.over, 'the bucket over the rebuilt crossing').toBe(true);
        expect(s.progress.falls).toBe(0);
    });

    it('nothing over the gap, nothing comes; and none in the director’s quiet start', () => {
        const { s, pl } = gorge();
        for (let k = 0; k < TO_TELL + SURGE_TICKS; k++) pl.step();
        expect(s.hazards.surge!.count, 'nothing over the gap').toBe(0);
        // a beam over the gap from the very start: nothing before the quiet start is over
        const q = new LabSim({ level: valleyLevel });
        q.step(neutralCommand(0));
        q.progress.step = 3;
        const st = routeToWorld(near - 2, T - 1.5);
        q.placePlayer(st.x, st.z, ROUTE_YAW, 0);
        pierBeam(q);
        let first = -1;
        for (let k = 0; k < S(HAZARD.graceS) + TO_TELL && first < 0; k++) {
            q.step(neutralCommand(q.tick + 1));
            if (q.hazards.surge!.phase !== SURGE_PHASE.idle) first = q.tick;
        }
        expect(first, 'it comes').toBeGreaterThan(0);
        expect(first, 'not in the quiet start').toBeGreaterThanOrEqual(S(HAZARD.graceS));
    });

    it('deterministic: the same surge twice leaves the pier beam in the same place', () => {
        const run = () => {
            const { s, pl } = gorge();
            pierBeam(s);
            weather(s, pl);
            const b = s.physics.bodies.get(idOf(s, 'beam-5'))!.body;
            return { p: { ...b.translation() }, q: { ...b.rotation() }, tick: s.tick };
        };
        expect(run()).toEqual(run());
    });

    it('online: guests get its phase in the hazard state (tell, push, recede, gone); an older host’s state reads as none', async () => {
        expect(readHazardNet([0, 0, 0, 0, -1, 0, 1, 0.5], 0).surge, 'an older host').toBeUndefined();
        for (const ph of [0, 1, 2, 3]) {
            const back = readHazardNet(
                packHazardNet({ waterY: 0, flood: 0, gust: 0, gustDir: 0, gustSlot: -1, brake: 0, surge: ph }),
                0
            );
            expect(back.surge).toBe(ph);
            expect(back.weatherZone, 'no weather sent as none').toBe(-1);
        }
        const hub = new MemoryHub();
        const { s } = gorge();
        pierBeam(s);
        const hs = await HostSession.start(hub.transport('host'), s, 'valley', 'srge');
        const ad = listGames(hub.channel('lobby', 'watcher'))[0];
        let clock = 0;
        const gs = await GuestSession.join(hub.transport('guest'), new LabSim({ level: valleyLevel }), ad, {
            now: () => clock
        });
        const seen: number[] = [];
        for (let k = 0; k < TO_TELL + SURGE_TICKS + 60; k++) {
            gs.sendInput(neutralCommand(s.tick));
            s.step(neutralCommand(s.tick, ROUTE_YAW), hs.commandFor(1), [hs.commandFor(2), hs.commandFor(3)]);
            hs.afterStep((slot) => s.interactionIds(slot));
            clock += 1000 / 60;
            const ph = gs.hazard.surge;
            if (ph !== undefined && seen[seen.length - 1] !== ph) seen.push(ph);
        }
        console.log(`gorge surge online: the guest saw phases ${seen.join(' → ')}`);
        expect(seen).toEqual([0, 1, 2, 3, 0]);
        expect(gs.events.some((e) => e.kind === 'hazard' && e.text === SURGE_TELL_TEXT)).toBe(true);
        gs.leave();
        hs.stop();
    });
});
