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

/** Set-up: a beam from each rim to the pier, loose (two per span, side by side). */
function looseSpans(s: LabSim): string[] {
    const names = ['beam-5', 'beam-6', 'beam-7', 'beam-8'];
    let n = 0;
    for (const m of [(near + gu - GORGE.pierHalfU) / 2, (far + gu + GORGE.pierHalfU) / 2])
        for (const dt of [-0.11, 0.11]) {
            const w = routeToWorld(m, T + dt);
            s.physics.place(idOf(s, names[n++]), pose(w.x, capTop + BEAM_HALF.z + 0.03, w.z, ALONG_U));
        }
    for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
    return names;
}

/**
 * Set-up: the lever (Epic 5's other layout): the pier beam loose on the pier, a span from each side
 * resting 0.6 m onto its ends; the near one nailed into it (3 nails), the far one loose.
 */
function lever(s: LabSim): number {
    pierBeam(s);
    const ov = 0.6;
    const top = Math.max(pierTop + 2 * BEAM_HALF.z, capTop) + BEAM_HALF.z + 0.03;
    for (const [name, dir] of [
        ['beam-6', -1],
        ['beam-7', 1]
    ] as const) {
        const c = routeToWorld(gu + dir * (2 * BEAM_HALF.x - ov), T);
        s.physics.place(idOf(s, name), pose(c.x, top, c.z, ALONG_U));
    }
    for (let k = 0; k < 60; k++) s.step(neutralCommand(s.tick + 1));
    const y = at(s, 'beam-6').y;
    let got = 0;
    for (let k = 0; k < 12 && got < 3; k++) {
        const p = routeToWorld(gu - (BEAM_HALF.x - ov + 0.07 + 0.08 * (k >> 1)), T + (k % 2 ? 0.05 : -0.05));
        const before = nailCount(s);
        hammerAt(s.joints, { x: p.x, y: y + BEAM_HALF.z + 0.05, z: p.z }, s.tick);
        if (nailCount(s) > before) got++;
    }
    for (let k = 0; k < 120; k++) s.step(neutralCommand(s.tick + 1));
    return got;
}

/**
 * By input, the beaver stands on the near rim (stepping in place: it only waits) while the surge comes
 * and goes. Returns when it set off (tick of the tell) and the joints' peak utilization meanwhile.
 */
function weather(s: LabSim, pl: Player): { tell: number; peakUtil: number; before: number } {
    const sg = s.hazards.surge!;
    let tell = -1;
    let peakUtil = 0;
    let before = 0;
    for (let k = 0; k < TO_TELL + SURGE_TICKS + 60 && !(tell >= 0 && sg.phase === SURGE_PHASE.idle); k++) {
        pl.step();
        if (tell < 0 && sg.phase !== SURGE_PHASE.idle) tell = s.tick;
        for (const [, st] of s.joints.health.states)
            if (sg.phase !== SURGE_PHASE.idle) peakUtil = Math.max(peakUtil, st.util);
            else if (tell < 0) before = Math.max(before, st.util);
    }
    return { tell, peakUtil, before };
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

    it('the lever (its pier beam unanchored): swept whole, its loose span too; its nails hold, and the nailed pair is washed up together', () => {
        const { s, pl } = gorge();
        expect(lever(s)).toBe(3);
        const r = weather(s, pl);
        const p = at(s, 'beam-5');
        const n = at(s, 'beam-6');
        const f = at(s, 'beam-7');
        console.log(
            `gorge surge, the lever (near span nailed 3 into the loose pier beam, far span loose): tell at ${r.tell}; pier beam (${p.u.toFixed(2)}, ${p.t.toFixed(2)}, y ${(p.y - WALL.low).toFixed(2)}), near span (${n.u.toFixed(2)}, ${n.t.toFixed(2)}), far span (${f.u.toFixed(2)}, ${f.t.toFixed(2)}); peak nail utilization ${r.peakUtil.toFixed(3)}; washed up ${s.hazards.surge!.moved}`
        );
        expect(r.tell).toBeGreaterThan(0);
        expect(nailCount(s), 'its nails hold, through the push and the washup').toBe(3);
        expect(s.hazards.surge!.moved, 'two lots: the nailed pair, the loose span').toBe(2);
        for (const a of [p, n, f]) expect(a.u, 'off the gorge, on the near bank').toBeLessThan(near - 1);
        // (still 2.6 m apart, middle to middle, as nailed: shifted together as it lay)
        expect(
            Math.abs(Math.hypot(n.x - p.x, n.y - p.y, n.z - p.z) - (2 * BEAM_HALF.x - 0.6)),
            'the pair as it was nailed'
        ).toBeLessThan(0.15);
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
