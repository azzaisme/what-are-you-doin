/**
 * The release soak (#105): ten minutes of game time with four players in the yard and in the
 * Valley, walking, sprinting, jumping, grabbing and throwing by their commands every tick. Nothing
 * may pile up:
 *
 * - physics bodies (ours and Rapier's), colliders and entities stay exactly what they were;
 * - every player's position stays a number;
 * - the JS heap, read after a forced collection three times a game-minute, does not grow: the
 *   median of the last two minutes is within 10 % of the median of minutes 1–2 (minute 0 is
 *   warm-up). Measured here: yard 28.96 → 29.34 MB (+1.3 %), Valley 30.79 → 29.87 MB. 10 % of
 *   ~30 MB is 3 MB in eight minutes, so a leak of more than about 6 KB per second of play fails.
 *   Rapier keeps its world in WebAssembly memory, outside the JS heap: its body and collider counts
 *   cover that.
 *
 * The one list that grows is `sim.events`, the game's messages (toasts, hints). It is kept whole on
 * purpose: the HUD and the host read it by position (main.ts, net/session.ts), and only a reset
 * empties it. It grows with what players do, not with time: this hammering makes about 15 a minute
 * (some 100 bytes each); the test holds it under 60 a minute.
 *
 * In the yard the game is also hosted, with a guest that acknowledges: the host's history (snapshot
 * times, listings kept for acknowledgements, the guests' acks, the recent messages) stays bounded,
 * and the hazards' outcomes grow only with what happens (a rate, like the messages). The playtest log is capped (4000 entries) however long a session runs.
 *
 * Freezing far bodies (#89) was deferred (slower than Rapier's own sleep; tests/unit/
 * valley-awake-guard.test.ts guards that instead). If it ever lands, add a freeze and thaw cycle to
 * the Valley run here.
 *
 * The browser soak (voxel objects, render-side entities, the page's heap) is in
 * tests/e2e/release-checks.spec.ts. docs/releasing.md lists every release check.
 */

import v8 from 'node:v8';
import vm from 'node:vm';

import { beforeAll, describe, expect, it } from 'vitest';

import type { LevelDef } from '../../src/levels/level.ts';
import { timberYardLevel } from '../../src/levels/timber-yard.ts';
import { valleyLevel } from '../../src/levels/valley.ts';
import { NAIL_LISTED_KEPT } from '../../src/net/nail-sync.ts';
import { GuestSession, HostSession, LAG_WINDOW_MS, listGames } from '../../src/net/session.ts';
import { MemoryHub } from '../../src/net/transport.ts';
import { PlaytestLog } from '../../src/playtest/telemetry.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';

v8.setFlagsFromString('--expose_gc');
const gc = vm.runInNewContext('gc') as () => void;

beforeAll(() => initPhysics());

const MINUTE = 3600;

/** Player k's command at tick t: walk about, turn, strafe, sprint, jump, grab and throw. */
function cmd(k: number, t: number): PlayerCommand {
    return {
        ...neutralCommand(t, Math.sin(t / 400 + k * 1.7) * 3 + k, -0.25),
        moveZ: (t + k * 97) % 900 < 700 ? 1 : 0,
        moveX: Math.sin(t / 150 + k) * 0.5,
        sprint: (t + k * 31) % 600 < 200,
        jump: (t + k * 13) % 120 === 0,
        grab: (t + k * 41) % 240 === 0,
        throw: (t + k * 41) % 240 === 90
    };
}

type Counts = { bodies: number; rapierBodies: number; colliders: number; entities: number };

function counts(s: LabSim): Counts {
    const w = (s.physics as unknown as { world: { bodies: { len(): number }; colliders: { len(): number } } }).world;
    return {
        bodies: s.physics.bodies.size,
        rapierBodies: w.bodies.len(),
        colliders: w.colliders.len(),
        entities: s.entities.length
    };
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

describe('release soak: ten minutes, four players', () => {
    for (const [name, level] of [
        ['the yard', timberYardLevel],
        ['the Valley', valleyLevel]
    ] as [string, LevelDef][])
        it(
            `${name}: no growth in bodies, colliders, entities, the JS heap, or any history kept`,
            { timeout: 900_000 },
            async () => {
                const s = new LabSim({ level });
                s.step(neutralCommand(0));
                s.fpActive = true;
                for (let k = 1; k < 4; k++) s.setSlotActive(k, true);
                // the yard is hosted, with a guest that acknowledges (it takes the next free slot)
                let hs: HostSession | null = null;
                let guest: GuestSession | null = null;
                if (level === timberYardLevel) {
                    const hub = new MemoryHub();
                    // (on the game's clock: the test runs faster than real time, a player's game doesn't)
                    hs = await HostSession.start(hub.transport('host'), s, 'yard', 'soak', () => (s.tick * 1000) / 60);
                    guest = await GuestSession.join(
                        hub.transport('guest'),
                        new LabSim({ level }),
                        listGames(hub.channel('lobby', 'w'))[0]
                    );
                }
                const start = counts(s);
                const outcomes0 = s.hazards.outcomes.length;
                let received = 0;
                const heap: { minute: number; mb: number }[] = [];
                const events0 = s.events.length;
                for (let t = 1; t <= 10 * MINUTE; t++) {
                    s.step(cmd(0, t), cmd(1, t), [cmd(2, t), cmd(3, t)]);
                    hs?.afterStep((slot) => s.interactionIds(slot));
                    if (t % (MINUTE / 3) === 0) {
                        const at = `minute ${(t / MINUTE).toFixed(1)}`;
                        expect(counts(s), at).toEqual(start);
                        if (hs && guest) {
                            const h = hs as unknown as {
                                sentAt: Map<number, number>;
                                acks: Map<string, number>;
                                recent: unknown[];
                                encoder: { listedAt: Map<number, number[]> };
                                nailSync: { listedAt: Map<number, unknown> };
                            };
                            // snapshot times for the last LAG_WINDOW_MS (one every 3 ticks), listings
                            // for 128 snapshots, one ack per guest, three messages
                            expect(h.sentAt.size, at).toBeLessThanOrEqual((LAG_WINDOW_MS / 1000) * 20 + 1);
                            expect(h.encoder.listedAt.size, at).toBeLessThanOrEqual(129);
                            // the nails' listings: NAIL_LISTED_KEPT (20 s of snapshots), however long the session
                            expect(h.nailSync.listedAt.size, at).toBeLessThanOrEqual(NAIL_LISTED_KEPT);
                            expect(h.acks.size, at).toBeLessThanOrEqual(1);
                            expect(h.recent.length, at).toBeLessThanOrEqual(3);
                            expect(guest.events.length, at).toBeLessThanOrEqual(3);
                            // and the guest keeps receiving
                            expect(guest.received, at).toBeGreaterThan(received);
                            received = guest.received;
                        }
                        for (const p of s.players.slice(0, 4))
                            expect(Number.isFinite(p.x + p.y + p.z), 'a player position').toBe(true);
                        gc();
                        heap.push({ minute: Math.floor((t - 1) / MINUTE), mb: process.memoryUsage().heapUsed / 1e6 });
                    }
                }
                const first = median(heap.filter((h) => h.minute === 1 || h.minute === 2).map((h) => h.mb));
                const last = median(heap.filter((h) => h.minute >= 8).map((h) => h.mb));
                const perMinute = (s.events.length - events0) / 10;
                const outcomesPerMinute = (s.hazards.outcomes.length - outcomes0) / 10;
                console.info(
                    `soak ${name}: heap ${first.toFixed(2)} -> ${last.toFixed(2)} MB ` +
                        `(${(((last - first) / first) * 100).toFixed(1)} %), ${perMinute} events and ` +
                        `${outcomesPerMinute} hazard outcomes a minute${guest ? `, ${guest.received} snapshots to the guest` : ''}, ` +
                        JSON.stringify(start)
                );
                // the players did things (a soak of standing still proves nothing)
                expect(perMinute).toBeGreaterThan(1);
                expect(perMinute).toBeLessThan(60);
                expect(outcomesPerMinute).toBeLessThan(60);
                expect(last).toBeLessThanOrEqual(first * 1.1);
                hs?.stop();
                guest?.leave();
            }
        );
});

describe('the playtest log', () => {
    it('holds at most 4000 entries however long the session (20,000 noted)', () => {
        const log = new PlaytestLog({ level: 'Timber Yard' }, 0);
        for (let k = 0; k < 20_000; k++) log.note(k * 100, 'grab', `P1 took the beam-${k % 16}`);
        const entries = (log as unknown as { entries: unknown[] }).entries;
        expect(entries.length).toBeLessThanOrEqual(4000);
        expect(log.text(2_000_000).length).toBeLessThan(4000 * 200);
    });
});
