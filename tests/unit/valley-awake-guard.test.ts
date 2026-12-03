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

/** Average awake dynamic bodies over the run (measured: 1.00, the same every run: the sim is deterministic). */
const AWAKE_BOUND = 1.5;
/** Physics ms per tick, the run's median tick (measured: see the log line; a wide margin for slower or
 * loaded machines). */
const PHYSICS_MS_CEILING = 5;

describe('a late Valley run keeps far bodies asleep (#89)', () => {
    it('bridges placed at three crossings, hazards on, the player at the summit: 60 s', () => {
        const s = new LabSim({ level: valleyLevel, hazards: true });
        s.step(neutralCommand(0));
        s.fpActive = true;
        bridge(s, DITCH.u, ['beam-0', 'beam-1']);
        bridge(s, GORGE.u, ['beam-2', 'beam-3', 'beam-4', 'beam-5']);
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
