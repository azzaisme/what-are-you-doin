import { beforeAll, describe, expect, it } from 'vitest';

import { CREVASSE, DITCH, GORGE, VALLEY_STAGES, valleyLevel } from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';

import { bridge } from './valley-play.ts';

beforeAll(() => initPhysics());

/**
 * Far bodies cost nothing (#89): the guard. Measured (docs/progress.md, #89): in a late Valley run
 * Rapier's own sleep keeps all but about one dynamic body asleep, and the game's systems leave
 * sleeping bodies alone, so a freeze system bought nothing (a prototype was slower). This keeps it
 * so: a system that starts keeping far bodies awake (wind on sleeping props, a hook that wakes every
 * piece) fails here.
 */

/**
 * Average awake dynamic bodies over the run (measured: 0.00 since #54 D2, the same every run: the
 * sim is deterministic; the bound is the one #89 set). Before, it was 1.00: beam-8, on the gorge's
 * beam pile, rocking on the hillside (three of the pile's four beams did, until it was given bearers).
 */
const AWAKE_BOUND = 1.5;
/** Physics ms per tick, the run's median tick (measured: see the log line; a wide margin for slower or
 * loaded machines). */
const PHYSICS_MS_CEILING = 5;

describe('a late Valley run keeps far bodies asleep (#89)', () => {
    it('at the start, the gorge’s beam pile sleeps on its bearers within 1 s and creeps not at all in 20 s', () => {
        // (measured: all four asleep from 0.53 s; laid on the bare hillside, three rocked at 0.3 rad/s
        // and crept 2.6 cm in 20 s, the whole run)
        const s = new LabSim({ level: valleyLevel, hazards: true });
        s.step(neutralCommand(0));
        const ids = ['beam-5', 'beam-6', 'beam-7', 'beam-8'].map((n) => s.entities.find((e) => e.name === n)!.id);
        const body = (id: number) => s.physics.bodies.get(id)!.body;
        for (let i = 0; i < 60; i++) s.step(neutralCommand(s.tick));
        for (const id of ids) expect(body(id).isSleeping(), `${id} asleep after 1 s`).toBe(true);
        const at = ids.map((id) => ({ ...body(id).translation() }));
        let awake = 0;
        for (let i = 0; i < 60 * 20; i++) {
            s.step(neutralCommand(s.tick));
            for (const id of ids) if (!body(id).isSleeping()) awake++;
        }
        expect(awake, 'awake ticks in the next 20 s').toBe(0);
        ids.forEach((id, k) => {
            const p = body(id).translation();
            expect(Math.hypot(p.x - at[k].x, p.y - at[k].y, p.z - at[k].z), `${id} crept`).toBeLessThan(0.003);
        });
    }, 120_000);

    it('bridges placed at three crossings, hazards on, the player at the summit: 60 s', () => {
        const s = new LabSim({ level: valleyLevel, hazards: true });
        s.step(neutralCommand(0));
        s.fpActive = true;
        bridge(s, DITCH.u, ['beam-0', 'beam-1']);
        // (three for the gorge since #54 D2: a beam across the pier and a cantilever nailed at each rim;
        // beam-5 stays on the pile, asleep on its bearers)
        bridge(s, GORGE.u, ['beam-2', 'beam-3', 'beam-4']);
        // (two cantilevers nailed at their back ends, nothing under their tips: they sleep since the
        // stress meter stopped reading their falling asleep as a load, #54 D2; before, they kept 2
        // bodies awake for ever)
        bridge(s, CREVASSE.u, ['beam-6', 'beam-7']);
        const summit = VALLEY_STAGES[6].bucket;
        s.placePlayer(summit.x, summit.z, 0);
        const pw = s.physics;
        // settle first (the placing wakes things), then the measured minute
        for (let i = 0; i < 300; i++) s.step(neutralCommand(s.tick));
        const n = 3600;
        let awake = 0;
        const ms: number[] = [];
        for (let i = 0; i < n; i++) {
            s.step(neutralCommand(s.tick));
            awake += pw.stats.activeBodies;
            ms.push(pw.stats.tickMs);
        }
        const avgAwake = awake / n;
        // the median tick: a loaded machine's stalls (GC, other processes) land in the tail, not here
        ms.sort((a, b) => a - b);
        const medianMs = ms[n >> 1];
        console.log(
            `awake guard: ${avgAwake.toFixed(2)} awake on average, ${medianMs.toFixed(3)} physics ms/tick (median)`
        );
        expect(avgAwake).toBeLessThanOrEqual(AWAKE_BOUND);
        expect(medianMs).toBeLessThan(PHYSICS_MS_CEILING);
    }, 300_000);
});
