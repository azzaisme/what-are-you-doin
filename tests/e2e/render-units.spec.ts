/**
 * Render units are freed when emptied (#105). The release soak found dynamic voxel units kept for
 * good once made: one is made whenever a moving thing enters a block of the grid (1.6 m a side), and
 * in the Valley two walks along the road took them from 99 to 251, each with three meshes and their
 * GPU buffers. tests/unit/dynamic-units.test.ts checks the renderer and the worker; this checks the
 * game.
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { DYNAMIC_EMPTY_MS } from '../../src/render/voxel-renderer.ts';

import { fastClock } from './fast-clock.ts';

type Lab = {
    ready: boolean;
    state: { paused: boolean; pausedTime: number };
    seek(t: number): void;
    action(id: string): void;
    teleport(x: number, z: number, yaw?: number): void;
    placeUte(x: number, z: number, yaw?: number): boolean;
    nearBuiltAt(x: number, z: number): boolean;
    voxelIdle(): boolean;
    verifyGrid(): Promise<{ vertices: number; misaligned: number }>;
    hazards(): { tick: number };
    entities(): Record<string, { x: number; z: number }>;
    stats(): { dynamicUnits: number; pendingEmpty: number; unitsCreated: number; unitsDestroyed: number };
    dynamicUnitOwners(): Promise<{ cm: number; key: number; owners: string[] }[]>;
};

const IGNORED = [/GPU stall due to ReadPixels/, /Powered by PlayCanvas/, /favicon/i, /status of 404/];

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

async function setPaused(page: Page, p: boolean): Promise<void> {
    if ((await lab(page, (l) => l.state.paused)) !== p) await lab(page, (l) => l.action('pause'));
}

/** Pauses and waits for the voxel pipeline to finish (a running world is rebuilt every frame). */
async function settle(page: Page): Promise<void> {
    await setPaused(page, true);
    await page.waitForTimeout(150);
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.voxelIdle(), null, {
        timeout: 120_000
    });
}

async function ticks(page: Page, n: number): Promise<void> {
    const t0 = await lab(page, (l) => l.hazards().tick);
    await page.waitForFunction(
        ([t, k]) => (window as unknown as { __riverLab: Lab }).__riverLab.hazards().tick >= t + k,
        [t0, n],
        { timeout: 600_000 }
    );
}

/**
 * Paused, runs voxel frames at the paused instant (game time does not move, nothing does) until no
 * emptied unit is left waiting (they are freed DYNAMIC_EMPTY_MS after they empty, on the wall
 * clock); returns how many frames it took.
 */
async function flush(page: Page): Promise<number> {
    await settle(page);
    let n = 0;
    const until = Date.now() + 15 * DYNAMIC_EMPTY_MS;
    while ((await lab(page, (l) => l.stats().pendingEmpty)) > 0 && Date.now() < until) {
        await lab(page, (l) => l.seek(l.state.pausedTime));
        await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.voxelIdle(), null, {
            timeout: 60_000
        });
        n++;
    }
    return n;
}

test.beforeEach(({ context, page }, info) => fastClock(context, page, info));

/**
 * Props that move on their own wherever the player is: the windsock swings in the wind, so how many
 * regions (units) it spans depends on the tick a snapshot lands on, and on a loaded machine the
 * pause lands on another tick (`ticks` waits for at least n). The walk compares the units held
 * without them.
 */
const LIVE_PROPS = ['windsock'];

/** The dynamic units held, those holding only live props apart, and a tally by what they hold. */
async function heldUnits(page: Page): Promise<{ count: number; live: number; by: Record<string, number> }> {
    const units = await lab(page, (l) => l.dynamicUnitOwners());
    const by: Record<string, number> = {};
    let live = 0;
    for (const u of units) {
        if (u.owners.length > 0 && u.owners.every((o) => LIVE_PROPS.includes(o))) live++;
        const k = `${u.cm}cm ${u.owners.join('+') || '(empty)'}`;
        by[k] = (by[k] ?? 0) + 1;
    }
    return { count: units.length - live, live, by };
}

/** The Valley's road frame to the world (valley.ts). */
const at = (u: number, t: number) => ({ x: -64 + (u + t) / Math.SQRT2, z: 62 + (t - u) / Math.SQRT2 });

test('the Valley, walked twice from stage start to stage start: no emptied unit kept, as many as at the start; the grid holds where the player came back to', async ({
    page
}) => {
    test.setTimeout(1_200_000);
    const problems = await boot(page, '?level=valley&quality=low&noui&seed=7#cell100');
    await setPaused(page, false);
    // where each stage puts its players after a restart (VALLEY_STAGES), the first again at the end
    const stops: [number, number][] = [
        [-4.5, 1],
        [8, 0],
        [50, 0],
        [96, 1],
        [128, -2],
        [175, 0]
    ];
    const go = async ([u, t]: [number, number]) => {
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
        await ticks(page, 120);
    };
    await go(stops[0]);
    await flush(page);
    const start = await lab(page, (l) => l.stats());
    const heldStart = await heldUnits(page);
    await setPaused(page, false);
    const seen: number[] = [];
    for (let lap = 0; lap < 2; lap++)
        for (const s of [...stops.slice(1), stops[0]]) {
            await go(s);
            seen.push(await lab(page, (l) => l.stats().dynamicUnits));
        }
    const frames = await flush(page);
    const end = await lab(page, (l) => l.stats());
    const heldEnd = await heldUnits(page);
    const changed = [...new Set([...Object.keys(heldStart.by), ...Object.keys(heldEnd.by)])]
        .filter((k) => heldStart.by[k] !== heldEnd.by[k])
        .map((k) => `${k}: ${heldStart.by[k] ?? 0} -> ${heldEnd.by[k] ?? 0}`);
    console.info(
        `held without live props: ${heldStart.count} at the start, ${heldEnd.count} back ` +
            `(live props: ${heldStart.live} -> ${heldEnd.live}); changed: ${changed.join('; ') || 'none'}`
    );
    console.info(
        `dynamic units: ${start.dynamicUnits} at the first stage start, ${seen.join(' ')} along the way, ` +
            `${end.dynamicUnits} back (${frames} still frames to free the last emptied); made ${end.unitsCreated - start.unitsCreated}, freed ${end.unitsDestroyed - start.unitsDestroyed}`
    );
    // none left empty: each emptied unit freed once it has been empty for DYNAMIC_EMPTY_MS
    expect(end.pendingEmpty).toBe(0);
    // and as many as there are things to draw there: where they had piled up to 251 they are back by
    // the start count. Measured with particles in a unit of their own (#161): back to the start
    // count in all 8 runs on an idle machine (made 150, freed 150 each); the one unit not in the
    // start set was the windsock, swung from one region into the next. Before, particle cells left
    // in more regions than at the start ended 4 to 9 over in 6 runs (129e6e0, e35914f; at e35914f
    // 31 of 32 extra units held only particles). Under load the windsock alone moved the total by 2
    // (40 -> 38), so the comparison leaves out the units holding only live props (LIVE_PROPS), and
    // the rest must come back exactly. The exact return is also pinned in
    // tests/unit/dynamic-units.test.ts, where nothing else moves.
    expect(heldEnd.count, `units held without live props; changed: ${changed.join('; ')}`).toBe(heldStart.count);
    expect(end.unitsDestroyed - start.unitsDestroyed, 'units were freed on the way').toBeGreaterThan(0);
    // the player's own body left its units here and came back into them
    const g = await lab(page, (l) => l.verifyGrid());
    expect(g.vertices).toBeGreaterThan(10_000);
    expect(g.misaligned).toBe(0);
    expect(problems).toEqual([]);
});

/**
 * How often units are made and freed (a second of game time), measured over `seconds`.
 */
async function churn(page: Page, seconds: number): Promise<{ made: number; freed: number }> {
    const a = await lab(page, (l) => ({ ...l.stats(), tick: l.hazards().tick }));
    await ticks(page, seconds * 60);
    const b = await lab(page, (l) => ({ ...l.stats(), tick: l.hazards().tick }));
    const s = (b.tick - a.tick) / 60;
    return { made: (b.unitsCreated - a.unitsCreated) / s, freed: (b.unitsDestroyed - a.unitsDestroyed) / s };
}

// Measured: freed at once, an emptied unit was made again about 14 times a second here; kept 2 s
// (DYNAMIC_EMPTY_MS), about 6.5. What drifted into new units in the idle yard was the particle
// cells (wind-blown leaves and dust: 640 of the new units' contents over 30 s, against 14 for the
// windsock swinging over a border, and nothing else). Particles now draw in one unit of their own
// (#161): over 3 runs the idle yard made 0.16 a second and freed 0.13-0.16, the ute 0.16-0.17 both
// (e35914f, before: 6.84 / 7.82 and 7.82 / 7.78). The guard is under 1 a second, about 6 times the
// highest run. The robust guard against freeing too soon is the jiggle test in
// tests/unit/dynamic-units.test.ts (freed at once: 598 made and freed in 300 frames, against 2).
test('the idle yard, then the ute idling across a unit border: units made and freed under 1 a second', async ({
    page
}) => {
    test.setTimeout(600_000);
    const problems = await boot(page, '?level=yard&quality=low&noui&seed=7#cell100');
    await setPaused(page, false);
    await lab(page, (l) => l.teleport(-6, 10, 0));
    await ticks(page, 600);
    const idle = await churn(page, 30);
    // its middle on the border at x = 1.6 m (DYNAMIC_REGION), across it; the player well away
    expect(await lab(page, (l) => l.placeUte(1.6, -1, Math.PI / 2))).toBe(true);
    await ticks(page, 300);
    const ute = await churn(page, 30);
    console.info(
        `units made / freed a second: idle yard ${idle.made.toFixed(2)} / ${idle.freed.toFixed(2)}, ` +
            `the ute idling across a border ${ute.made.toFixed(2)} / ${ute.freed.toFixed(2)}`
    );
    for (const c of [idle, ute]) {
        expect(c.made).toBeLessThan(1);
        expect(c.freed).toBeLessThan(1);
    }
    expect(problems).toEqual([]);
});
