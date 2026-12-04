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
import { neutralCommand } from '../../src/sim/commands.ts';
import { SURGE, SURGE_ACTIVE_TEXT, SURGE_PHASE, SURGE_TELL_TEXT } from '../../src/sim/hazard-surge.ts';
import { HAZARD, packHazardNet, readHazardNet } from '../../src/sim/hazards.ts';
import { LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { washUpLots } from '../../src/sim/washup.ts';
import { pose } from '../../src/voxels/math.ts';

import { hammerAt } from './bridge-helpers.ts';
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

    it('the washup moves a nailed group together, as it lies; a piece alone lies as it was laid out', () => {
        const s = new LabSim({ level: valleyLevel, hazards: false });
        s.step(neutralCommand(0));
        // set-up: two beams nailed one on the other, and a third alone, all down in the gorge
        const bed = routeToWorld(gu, T - 8);
        const flat = ALONG_U;
        const y0 = WALL.low - 3;
        s.physics.place(idOf(s, 'beam-5'), pose(bed.x, y0, bed.z, flat));
        s.physics.place(idOf(s, 'beam-6'), pose(bed.x, y0 + 2 * BEAM_HALF.z + 0.005, bed.z, flat));
        const lone = routeToWorld(gu - 1, T - 10);
        s.physics.place(idOf(s, 'beam-7'), pose(lone.x, y0, lone.z, flat));
        const lowY = (n: string) => at(s, n).y;
        // (let them settle on the bed)
        for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
        let got = 0;
        for (let k = 0; k < 6 && got < 2; k++) {
            const p = routeToWorld(gu + 0.2 * (k - 2), T - 8);
            const before = nailCount(s);
            hammerAt(s.joints, { x: p.x, y: lowY('beam-6') + BEAM_HALF.z + 0.05, z: p.z }, s.tick);
            if (nailCount(s) > before) got++;
        }
        expect(got, 'nailed (set-up)').toBe(2);
        const a0 = at(s, 'beam-5');
        const b0 = at(s, 'beam-6');
        const ids = ['beam-5', 'beam-6', 'beam-7'].map((n) => idOf(s, n));
        const spots = VALLEY_HAZARDS.surge!.washup;
        const group = (id: number) => {
            const out = [id];
            for (let k = 0; k < out.length; k++)
                for (const c of s.joints.graph.connections()) {
                    const o = c.a === out[k] ? c.b : c.b === out[k] ? c.a : null;
                    if (o !== null && o >= 0 && !out.includes(o)) out.push(o);
                }
            return { ids: out, anchored: false };
        };
        const lots = washUpLots(s.physics, ids, spots, (y) => y < WALL.low - 1, group);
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
        expect(Math.hypot(a.x - spots[0].x, a.z - spots[0].z), 'at the first spot').toBeLessThan(1e-4);
        const c = at(s, 'beam-7');
        expect(Math.hypot(c.x - spots[1].x, c.z - spots[1].z), 'the lone beam at the next').toBeLessThan(1e-4);
    });

    it('layout (1) with the pier beam nailed to the pier (1 nail) and the cantilevers 3 each: all of it holds, the nails well under their break', () => {
        const { s, pl } = gorge();
        pierBeam(s);
        expect(nailPier(s, 1)).toBe(1);
        expect(cantilever(s, 'beam-6', near, 1, OUT, T, capTop, 3, NAIL_FROM)).toBe(3);
        expect(cantilever(s, 'beam-7', far, -1, OUT, T, capTop, 3, NAIL_FROM)).toBe(3);
        for (let k = 0; k < 60; k++) pl.step();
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
        expect(s.hazards.surge!.moved).toBe(0);
    });

    it('the lever with everything nailed (the pier beam to the pier, both spans into it): all of it holds', () => {
        const { s, pl } = gorge();
        expect(stack(s, 0.6, 2, 1)).toBe(7);
        for (let k = 0; k < 60; k++) pl.step();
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
        expect(s.hazards.surge!.moved).toBe(0);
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
