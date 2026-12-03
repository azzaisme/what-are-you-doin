/**
 * Release checks (#105, §10) that need a real browser: the 10 cm grid invariant where it had not been
 * checked (the Valley as it streams along its road, and split screen), and a soak in the yard: ten
 * minutes of game time with two players moving, jumping and grabbing by input, watching for growth
 * in voxel objects, physics bodies, entities and the JS heap. docs/releasing.md maps every release
 * check to its test.
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import config from '../../playwright.config.ts';

import { fastClock } from './fast-clock.ts';

type Lab = {
    ready: boolean;
    state: { paused: boolean; pausedTime: number };
    seek(t: number): void;
    action(id: string): void;
    teleport(x: number, z: number, yaw?: number): void;
    look(yaw: number, pitch: number): void;
    setPlayers(n: number): void;
    input2(c: Record<string, unknown>): void;
    afterStep(fn: (() => void) | null): void;
    nearBuiltAt(x: number, z: number): boolean;
    voxelIdle(): boolean;
    verifyGrid(): Promise<{ vertices: number; misaligned: number }>;
    hazards(): { tick: number };
    entities(): Record<string, { x: number; z: number }>;
    stats(): {
        heapMB: number | null;
        dynamicUnits: number;
        pendingEmpty: number;
        voxel: { objects: number; rejected: number };
        physics: { enabledBodies: number; activeBodies: number };
    };
};

const IGNORED = [
    /GPU stall due to ReadPixels/,
    /GL Driver Message/,
    /Powered by PlayCanvas/,
    /favicon/i,
    /status of 404/
];

async function boot(page: Page, query: string): Promise<string[]> {
    const problems: string[] = [];
    page.on('console', (m) => {
        if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED.some((r) => r.test(m.text())))
            problems.push(`${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await page.goto(`/${query}`);
    await page.waitForFunction(() => (window as unknown as { __riverLab?: Lab }).__riverLab?.ready === true, null, {
        timeout: 300_000
    });
    return problems;
}

const lab = <T>(page: Page, fn: (l: Lab) => T) =>
    page.evaluate(
        (src) => new Function('l', `return (${src})(l)`)((window as unknown as { __riverLab: Lab }).__riverLab),
        fn.toString()
    ) as Promise<T>;

/** Waits until the game has run `n` more simulation ticks (game time, not wall time). */
async function ticks(page: Page, n: number): Promise<void> {
    const t0 = await lab(page, (l) => l.hazards().tick);
    await page.waitForFunction(
        ([t, k]) => (window as unknown as { __riverLab: Lab }).__riverLab.hazards().tick >= t + k,
        [t0, n],
        { timeout: 600_000 }
    );
}

/** Pauses or resumes the game (the menu's pause, a toggle). */
async function setPaused(page: Page, p: boolean): Promise<void> {
    if ((await lab(page, (l) => l.state.paused)) !== p) await lab(page, (l) => l.action('pause'));
}

/**
 * Pauses the game and waits for the voxel pipeline to have nothing left to do (while the game runs,
 * a moving world is rebuilt every frame).
 */
async function settle(page: Page): Promise<void> {
    await setPaused(page, true);
    await page.waitForTimeout(150);
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.voxelIdle(), null, {
        timeout: 120_000
    });
}

/**
 * Paused, runs voxel frames at the paused instant (nothing moves) until no emptied render unit is
 * left waiting to be freed (they go 2 s after they empty, on the wall clock).
 */
async function flush(page: Page): Promise<void> {
    await settle(page);
    const until = Date.now() + 30_000;
    while ((await lab(page, (l) => l.stats().pendingEmpty)) > 0 && Date.now() < until) {
        await lab(page, (l) => l.seek(l.state.pausedTime));
        await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.voxelIdle(), null, {
            timeout: 60_000
        });
    }
}

test.beforeEach(({ context, page }, info) => fastClock(context, page, info));
// the soak reads the heap after a collection, and to the byte (harmless to the other checks)
const base = config.use?.launchOptions ?? {};
test.use({
    launchOptions: { ...base, args: [...(base.args ?? []), '--js-flags=--expose-gc', '--enable-precise-memory-info'] }
});

/** The Valley's road frame to the world (valley.ts), and where the road runs across it. */
const at = (u: number, t: number) => ({ x: -64 + (u + t) / Math.SQRT2, z: 62 + (t - u) / Math.SQRT2 });
function roadT(u: number): number {
    const ss = (a: number, b: number, x: number) => {
        const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return k * k * (3 - 2 * k);
    };
    if (u > 4 && u < 82) return 2.5 * Math.sin((u - 4) * 0.07) * ss(4, 12, u) * (1 - ss(74, 82, u));
    if (u > 140 && u < 192) return 4 * Math.sin((u - 140) * 0.09) * ss(140, 148, u) * (1 - ss(184, 192, u));
    return 0;
}

test('the grid invariant holds in the Valley as it streams in at every stage start, from the creek to the summit', async ({
    page
}) => {
    test.setTimeout(1_200_000);
    const problems = await boot(page, '?level=valley&quality=low&noui#cell100');
    // live (the near world follows the camera as the game runs), moved with the test hook to where
    // each stage puts its players after a restart (VALLEY_STAGES, road coordinates; on dry ground:
    // a spot in the creek is fished out at once), and paused for each check: what is checked is
    // what streams in there
    await setPaused(page, false);
    const starts: [string, number, number][] = [
        ['Shallow Creek', -4.5, 1],
        ['Forest Road', 8, roadT(8)],
        ['Gorge', 50, roadT(50)],
        ['Old Industrial Works', 96, 1],
        ['Mountain Approach', 128, -2],
        ['Flower Summit', 175, roadT(175)]
    ];
    for (const [stage, u, t] of starts) {
        const p = at(u, t);
        await page.evaluate(
            ([x, z]) => (window as unknown as { __riverLab: Lab }).__riverLab.teleport(x, z, -Math.PI / 4),
            [p.x, p.z]
        );
        await page.waitForFunction(
            ([x, z]) => (window as unknown as { __riverLab: Lab }).__riverLab.nearBuiltAt(x, z),
            [p.x, p.z],
            { timeout: 300_000 }
        );
        await settle(page);
        const me = await lab(page, (l) => l.entities()['avatar-0']);
        expect(Math.hypot(me.x - p.x, me.z - p.z), `${stage}: the player is still there`).toBeLessThan(1);
        const g = await lab(page, (l) => l.verifyGrid());
        expect(g.vertices, `${stage}: something drawn`).toBeGreaterThan(10_000);
        expect(g.misaligned, `${stage}: every vertex on the grid`).toBe(0);
        await setPaused(page, false);
    }
    expect(problems).toEqual([]);
});

test('the grid invariant holds in split screen, two, three and four views, with the players moving', async ({
    page
}) => {
    test.setTimeout(600_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low#cell100');
    await setPaused(page, false);
    await lab(page, (l) => l.setPlayers(2));
    // both walk for two seconds (player 1 on the keyboard, player 2 by its commands every step),
    // then the views settle
    const where = () => lab(page, (l) => [l.entities()['avatar-0'], l.entities()['avatar-1']]);
    const before = await where();
    await lab(page, (l) => l.afterStep(() => l.input2({ moveZ: 1, yaw: 2 })));
    await page.keyboard.down('KeyW');
    await ticks(page, 120);
    await page.keyboard.up('KeyW');
    await lab(page, (l) => l.afterStep(null));
    const after = await where();
    for (const k of [0, 1])
        expect(
            Math.hypot(after[k].x - before[k].x, after[k].z - before[k].z),
            `player ${k + 1} walked`
        ).toBeGreaterThan(1);
    await settle(page);
    let g = await lab(page, (l) => l.verifyGrid());
    expect(g.vertices).toBeGreaterThan(10_000);
    expect(g.misaligned).toBe(0);
    // three and four views: player 1 walks on, the others stand where they joined
    for (const n of [3, 4]) {
        await setPaused(page, false);
        await page.evaluate((k) => (window as unknown as { __riverLab: Lab }).__riverLab.setPlayers(k), n);
        await page.keyboard.down('KeyW');
        await ticks(page, 60);
        await page.keyboard.up('KeyW');
        await settle(page);
        g = await lab(page, (l) => l.verifyGrid());
        expect(g.vertices, `${n} views`).toBeGreaterThan(10_000);
        expect(g.misaligned, `${n} views`).toBe(0);
    }
    expect(problems).toEqual([]);
});

test.describe('soak', () => {
    test('ten minutes of play in the yard, two players: no growth in voxel objects, bodies, entities or the JS heap', async ({
        page
    }) => {
        test.setTimeout(3_600_000);
        const problems = await boot(page, '?level=yard&t=0.01&quality=low#cell100');
        await setPaused(page, false);
        await lab(page, (l) => l.setPlayers(2));
        type Sample = {
            tick: number;
            objects: number;
            bodies: number;
            entities: number;
            heapMB: number;
            units: number;
            pending: number;
        };
        // each sample pauses the game, lets the voxel frames finish, collects garbage, reads, resumes
        const sample = async (): Promise<Sample> => {
            await settle(page);
            const s = await page.evaluate(() => {
                (window as unknown as { gc: () => void }).gc();
                (window as unknown as { gc: () => void }).gc();
                const l = (window as unknown as { __riverLab: Lab }).__riverLab;
                const s = l.stats();
                return {
                    tick: l.hazards().tick,
                    objects: s.voxel.objects,
                    bodies: s.physics.enabledBodies,
                    entities: Object.keys(l.entities()).length,
                    heapMB: s.heapMB ?? NaN,
                    units: s.dynamicUnits,
                    pending: s.pendingEmpty
                };
            });
            await setPaused(page, false);
            return s;
        };
        await flush(page);
        const start = await sample();
        expect(start.heapMB, 'the heap is readable').toBeGreaterThan(0);
        const samples: Sample[] = [];
        // ten minutes of game time: player 1 walks on the keyboard, turning, jumping and grabbing
        // now and then; player 2 walks, turns, jumps, grabs and throws by its commands every step
        await lab(page, (l) =>
            l.afterStep(() => {
                const t = l.hazards().tick;
                l.input2({
                    moveZ: t % 900 < 700 ? 1 : 0,
                    yaw: Math.sin(t / 400) * 3,
                    sprint: t % 600 < 200,
                    jump: t % 120 === 0,
                    grab: t % 240 === 0,
                    throw: t % 240 === 90
                });
            })
        );
        await page.keyboard.down('KeyW');
        let n = 0;
        while ((await lab(page, (l) => l.hazards().tick)) - start.tick < 10 * 3600) {
            n++;
            await lab(page, (l) => l.look(Math.sin(Date.now() / 7000) * 3, -0.3));
            if (n % 3 === 0) await page.keyboard.press('Space');
            if (n % 5 === 0) await page.keyboard.press('KeyE');
            await ticks(page, 120);
            if (n % 5 === 0) samples.push(await sample());
        }
        await page.keyboard.up('KeyW');
        await lab(page, (l) => l.afterStep(null));
        await flush(page);
        const end = await sample();
        const minute = (m: number) => samples.filter((s) => Math.floor((s.tick - start.tick) / 3600) === m);
        const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
        const minutes = (a: number, b: number) => [...Array(b - a + 1).keys()].flatMap((k) => minute(a + k));
        const early = minutes(3, 4);
        const late = minutes(8, 9);
        const first = median(early.map((s) => s.heapMB));
        const last = median(late.map((s) => s.heapMB));
        console.info(
            `soak: ${samples.length} samples over ${((end.tick - start.tick) / 3600).toFixed(1)} min; ` +
                `objects ${start.objects} -> ${end.objects}, bodies ${start.bodies} -> ${end.bodies}, ` +
                `entities ${start.entities} -> ${end.entities}, dynamic render units ${start.units} -> ${end.units} ` +
                `(${end.pending} waiting; at most ${Math.max(...samples.map((x) => x.units))} on the way); heap median minutes 3-4 ${first.toFixed(2)} MB, ` +
                `minutes 8-9 ${last.toFixed(2)} MB; heap by game-minute: ` +
                samples.map((x) => `${((x.tick - start.tick) / 3600).toFixed(1)}:${x.heapMB.toFixed(0)}`).join(' ')
        );
        // what is in the world is what was there: nothing piles up or goes missing
        expect(end.objects).toBe(start.objects);
        expect(end.entities).toBe(start.entities);
        expect(end.bodies).toBeLessThanOrEqual(start.bodies);
        for (const s of samples) {
            expect(s.entities).toBe(start.entities);
            expect(s.objects).toBe(start.objects);
        }
        // render units: none left empty once their 2 s are up, exactly. How many there are depends on
        // where the players and what they carried ended up (measured: 70 at the start, 81 at the
        // end, 136 at most on the way), so the start and the end are not compared; the exact return
        // to the start is pinned where nothing else moves (tests/unit/dynamic-units.test.ts). Before
        // #161 they only grew: here the units with something in them in minutes 8-9 are no more
        // than in minutes 3-4.
        expect(end.pending).toBe(0);
        // (mid-run samples count units with something in them: not those waiting out their 2 s)
        const held = (xs: Sample[]) => median(xs.map((s) => s.units - s.pending));
        expect(held(late)).toBeLessThanOrEqual(held(early) + 5);
        // the page's heap after a collection: the median of the last two minutes within 15 % of the
        // median of minutes 3-4. The first minutes fill the page (measured: about 123 MB at the start,
        // 176 MB at minute 4, then about 2 MB a minute to 193 MB at minute 10). Heap snapshots put
        // the later growth in render units that are never freed (voxel-renderer.ts: a dynamic unit is
        // kept once a moving thing has entered its chunk), bounded by the yard's size. 15 % of
        // ~180 MB over five minutes catches a leak of about 90 KB a second (a planted 240 KB/s one
        // fails it); the simulation's own soak (tests/unit/soak.test.ts) is the fine one, at about
        // 6 KB a second.
        expect(early.length).toBeGreaterThan(3);
        expect(late.length).toBeGreaterThan(3);
        expect(last).toBeLessThanOrEqual(first * 1.15);
        expect(problems).toEqual([]);
    });
});
