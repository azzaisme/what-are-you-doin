import path from 'node:path';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import pngjs from 'pngjs';

import { fastClock, REALCLOCK } from './fast-clock.ts';
import { startRelay } from './nostr-relay.ts';

const { PNG } = pngjs;

// Browser smoke and invariants. Runs against the production build (vite preview) in headless
// Chrome with SwiftShader. Visual quality is judged from captured screenshots by a human; these
// tests check boot, absence of errors, grid invariants and deterministic reconstruction.

type Lab = {
    ready: boolean;
    seek(t: number): void;
    set(id: string, v: unknown): void;
    stats(): Record<string, unknown> & { voxel: Record<string, number>; staticCells: number; dynamicCells: number };
    verifyGrid(): Promise<{ vertices: number; misaligned: number }>;
    dynamicHash(): Promise<number>;
    voxelIdle(): boolean;
    setFirstPerson(x: number, z: number, yaw: number, pitch: number): void;
    entities(): Record<
        string,
        { visible: boolean; x: number; y: number; z: number; axis: { x: number; y: number; z: number } }
    >;
    input(c: Record<string, unknown>): void;
    action(id: string): void;
    paused(): boolean;
    player(): { x: number; y: number; z: number; pitch: number; holding: number; grounded: boolean; eyeHeight: number };
    look(yaw: number, pitch: number): void;
    level: string;
    progress(): { goalReached: boolean; falls: number; recoveries: number; events: string[] };
    water(): { volume: number; poured: number };
    placeProp(name: string, x: number, y: number, z: number, yaw?: number): boolean;
    interaction(): {
        holding: string | null;
        target: string | null;
        shared: boolean;
        driving: boolean;
        seat: number;
        nail: number;
    };
    ropes(): {
        ropes: number;
        knots: number;
        carried: boolean;
        drawn: number;
        lines: { x: number; y: number; z: number }[][];
        hud: { tap: string; hold: string; out: number };
    };
    joints(): {
        connections: number;
        nails: number;
        drawn: number;
        preview: unknown;
        outlines: number[][];
        viewLayers: string[][];
        slot2: number;
        structure: { on: boolean; recording: boolean; joints: number; forces: number; contacts: number };
    };
    teleport(x: number, z: number, yaw?: number): void;
    ute(): { x: number; y: number; z: number; yaw: number; speed: number; driver: number; drivable: boolean };
    hazards(): {
        waterY: number;
        flood: number;
        gust: number;
        floods: number;
        planeY: number;
        tick: number;
        tree: number;
        treeSince: number;
    };
    placeUte(x: number, z: number, yaw?: number): boolean;
    audio(): { started: boolean; context: string; played: number; recent: string[]; loops: Record<string, number> };
    standStatic(): Promise<{ drawn: string; trunk: number }[][]>;
    wood(): {
        trees: { phase: string; cut: number; lean: number; tiltX: number; tiltZ: number }[];
        sawmill: { phase: string; stopped: string; mode: string; taken: number; planks: number } | null;
    };
};

const IGNORED = [
    /GPU stall due to ReadPixels/,
    /GL Driver Message/,
    /Powered by PlayCanvas/,
    /favicon/i,
    /status of 404/
];

async function boot(page: Page, query = '?level=lab&t=4&noui'): Promise<string[]> {
    const problems: string[] = [];
    page.on('console', (m) => {
        if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED.some((r) => r.test(m.text())))
            problems.push(`${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await page.goto(`/${query}`);
    await page.waitForFunction(() => (window as unknown as { __riverLab?: Lab }).__riverLab?.ready === true, null, {
        timeout: 150_000
    });
    await idle(page);
    await page.waitForTimeout(1500);
    return problems;
}

/** Voxel frames are built in a worker: wait until none is in flight. */
async function idle(page: Page): Promise<void> {
    await page.waitForTimeout(150);
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.voxelIdle(), null, {
        timeout: 60_000
    });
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
        { timeout: 120_000 }
    );
}

// the fast clock (and a smaller page) for every test without @realtime (or @realclock: the clock only) in
// its title: see fast-clock.ts
test.beforeEach(({ context, page }, info) => fastClock(context, page, info));

test('boots the River Lab with no console errors and a non-blank frame @realtime', async ({ page }) => {
    const problems = await boot(page);
    const shot = await page.screenshot();
    expect(shot.byteLength).toBeGreaterThan(50_000); // a blank canvas compresses to a few kB
    // colour sanity: vertex colours must reach the screen (a lost colour stream renders white)
    const png = PNG.sync.read(shot);
    let green = 0;
    let saturated = 0;
    const n = png.width * png.height;
    for (let i = 0; i < n; i++) {
        const r = png.data[i * 4];
        const g = png.data[i * 4 + 1];
        const b = png.data[i * 4 + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max > 40 && (max - min) / max > 0.35) saturated++;
        if (g > r * 1.15 && g > b * 1.15) green++;
    }
    expect(saturated / n).toBeGreaterThan(0.3);
    expect(green / n).toBeGreaterThan(0.12); // measured 0.19 at 5 cm, about 0.3 at 10 cm; a white-out is ~0
    const s = await lab(page, (l) => l.stats());
    expect(s.staticCells).toBeGreaterThan(1_000_000);
    expect(s.voxel.objects).toBe(7);
    expect(s.voxel.rejected).toBe(0);
    expect(s.voxel.maskRejected).toBe(0);
    // feet and wheels may dip a cell into the ground at fine cell sizes; the dynamic cell wins and
    // the static cell reappears afterwards (compositor policy). Physics props rest on the analytic
    // terrain, which lies 0-1 cell below the voxel ground surface, so resting props share at most one
    // layer of cells with the ground (measured 123 at 5 cm; the plank's footprint alone is ~190).
    // Several layers (a sinking prop) would be well over this bound.
    expect(s.voxel.dynStaticOverlaps).toBeLessThan(400);
    expect(problems).toEqual([]);
});

test('every uploaded vertex lies on the global 10 cm grid and render units never move', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.verifyGrid());
    expect(r.vertices).toBeGreaterThan(10_000);
    expect(r.misaligned).toBe(0);
});

test('the grid overlay draws every lattice at its own cell size, in its own frame (#108)', async ({ page }) => {
    const problems = await boot(page, '?level=lab&t=0.01&noui');
    type G = { cell: number; invCell: number[]; frame: number[][]; root: number[] };
    type L = Lab & { gridLattices(): G[] };
    await lab(page, (l) => l.set('gridLines', true));
    const base = (await lab(page, (l) => l.stats())).cellCm / 100;
    const g = await page.evaluate(() => (window as unknown as { __riverLab: L }).__riverLab.gridLattices());
    // your limbs and the bucket at 1 cm, the world at the base size, the ute at twice it
    expect(g.map((x) => x.cell).sort((a, b) => a - b)).toEqual([0.01, 0.01, base, 2 * base]);
    for (const x of g) {
        expect(x.invCell.length).toBeGreaterThan(0);
        for (const v of x.invCell) expect(v).toBeCloseTo(1 / x.cell, 6);
    }
    // in first person, turning between voxel frames moves your limbs' lattice (VoxelClient.lockBody):
    // its overlay follows its root, and every other lattice stays at the origin
    if (await lab(page, (l) => l.paused())) await lab(page, (l) => l.action('pause')); // resume
    const plank = (await lab(page, (l) => l.entities())).plank;
    await page.evaluate(
        ([x, z]) => (window as unknown as { __riverLab: Lab }).__riverLab.setFirstPerson(x, z + 1.6, 0, -0.3),
        [plank.x, plank.z]
    );
    await ticks(page, 60);
    const samples = await page.evaluate(async () => {
        const w = window as unknown as { __riverLab: L };
        const out: G[][] = [];
        for (let i = 0; i < 40; i++) {
            w.__riverLab.look(0.05 * i, -0.3);
            await new Promise<void>((r) => requestAnimationFrame(() => r()));
            out.push(w.__riverLab.gridLattices());
        }
        return out;
    });
    let moved = 0;
    for (const frame of samples)
        for (const x of frame) {
            const turned = Math.hypot(x.root[0], x.root[2]) > 1e-4 || Math.abs(Math.sin(x.root[3] / 2)) > 1e-4;
            if (turned) moved++;
            for (const f of x.frame) {
                for (let k = 0; k < 3; k++) expect(f[k]).toBeCloseTo(x.root[k], 4);
                // the same turn (the root's Euler angle comes back in another 2 pi range)
                expect(Math.abs(Math.sin((f[3] - x.root[3]) / 2))).toBeLessThan(1e-4);
            }
        }
    // the frames above covered your lattice while it was moved
    expect(moved).toBeGreaterThan(0);
    expect(problems).toEqual([]);
});

test('objects on different lattices resolve by priority: the 1 cm bucket in the 5 cm paw (#107)', async ({ page }) => {
    // the Epic 1 scripted River Lab: the beaver walks its loop with the bucket hanging from its paw
    const problems = await boot(page, '?level=lab&props=scripted&t=4&noui');
    type L = Lab & { latticeHidden(): Promise<Record<string, number>> };
    for (const t of [2, 4, 6]) {
        await page.evaluate((t) => (window as unknown as { __riverLab: Lab }).__riverLab.seek(t), t);
        await idle(page);
        const hidden = await page.evaluate(() => (window as unknown as { __riverLab: L }).__riverLab.latticeHidden());
        // the bucket (priority 4) outranks the beaver (3): the paw's 5 cm cells inside the handle give
        // way, and the bucket keeps every 1 cm cell
        expect(hidden.beaver, `t=${t}`).toBeGreaterThan(0);
        expect(hidden.bucket, `t=${t}`).toBeUndefined();
    }
    const s = await lab(page, (l) => l.stats());
    expect(s.voxel.latticeMasks).toBeGreaterThan(0);
    expect(s.voxel.rejected).toBe(0);
    expect(s.voxel.maskRejected).toBe(0);
    const g = await page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.verifyGrid());
    expect(g.misaligned).toBe(0);
    expect(problems).toEqual([]);
});

test('one lattice for everything (?tiers=off) needs no lattice priority', async ({ page }) => {
    const problems = await boot(page, '?level=lab&props=scripted&t=4&noui&tiers=off');
    type L = Lab & { latticeHidden(): Promise<Record<string, number>> };
    expect(await page.evaluate(() => (window as unknown as { __riverLab: L }).__riverLab.latticeHidden())).toEqual({});
    expect((await lab(page, (l) => l.stats())).voxel.latticeMasks).toBe(0);
    expect(problems).toEqual([]);
});

test('reconstruction is deterministic for a time and changes as objects move', async ({ page }) => {
    await boot(page);
    const at = async (t: number) => {
        await lab(page, (l) => l.seek(0));
        await page.evaluate((t) => (window as unknown as { __riverLab: Lab }).__riverLab.seek(t), t);
        await idle(page);
        return page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.dynamicHash());
    };
    const a1 = await at(6.25);
    const b = await at(7.0);
    const a2 = await at(6.25);
    expect(a2).toBe(a1);
    expect(b).not.toBe(a1);
});

test('debug controls: reference mode, voxel rates, sampling policies and stress objects', async ({ page }) => {
    const problems = await boot(page);
    await lab(page, (l) => l.set('reference', true));
    await idle(page);
    expect((await lab(page, (l) => l.stats())).dynamicCells).toBe(0);
    await lab(page, (l) => l.set('reference', false));
    for (const hz of ['12', '30', '60', '20'])
        await page.evaluate((hz) => (window as unknown as { __riverLab: Lab }).__riverLab.set('hz', hz), hz);
    for (const p of ['center', 'coverage25', 'conservative', 'coverage50']) {
        await page.evaluate((p) => (window as unknown as { __riverLab: Lab }).__riverLab.set('policy', p), p);
        await page.waitForTimeout(300);
    }
    await lab(page, (l) => l.set('stress', '25'));
    await lab(page, (l) => l.seek(5));
    await idle(page);
    const s = await lab(page, (l) => l.stats());
    expect(s.voxel.objects).toBe(32);
    expect(s.voxel.rejected).toBe(0);
    expect(s.voxel.maskRejected).toBe(0);
    expect(problems).toEqual([]);
});

test('first-person mode carries a voxelized plank', async ({ page }) => {
    const problems = await boot(page);
    await lab(page, (l) => l.setFirstPerson(0, 6, 0, -0.1));
    await lab(page, (l) => l.set('carry', true));
    await page.waitForTimeout(1500); // (the lab is paused here: the plank is drawn, not simulated)
    const e = await lab(page, (l) => l.entities());
    expect(e['held-plank'].visible).toBe(true);
    expect(problems).toEqual([]);
});

test('voxel size is a quality setting: #cell100 loads the 10 cm world', async ({ page }) => {
    const problems = await boot(page, '?level=lab&t=4&noui#cell100');
    const s = await lab(page, (l) => l.stats());
    expect(s.cellCm).toBe(10);
    expect(s.staticCells).toBeGreaterThan(1_000_000);
    expect(s.staticCells).toBeLessThan(2_000_000);
    const g = await page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.verifyGrid());
    expect(g.misaligned).toBe(0);
    expect(problems).toEqual([]);
});

test('default voxel size is 5 cm with the slider range 5-10 cm', async ({ page }) => {
    await boot(page);
    const s = await lab(page, (l) => l.stats());
    expect(s.cellCm).toBe(5);
    expect(s.staticCells).toBeGreaterThan(5_000_000);
    // the voxel size is in Settings > Video (this page hides the UI: Esc opens the menu)
    await page.keyboard.press('Escape');
    await page.locator('.settings-tabs button', { hasText: 'Video' }).click();
    const range = page.locator('.settings-row', { hasText: 'Voxel size' }).locator('input[type=range]');
    await expect(range).toHaveAttribute('min', '5');
    await expect(range).toHaveAttribute('max', '10');
});

test('settings menu: mouse, keyboard and gamepad reach every setting, and it is saved', async ({ page }) => {
    test.setTimeout(600_000); // two boots of the game page (with Epic 6's stand, ~4.5 min in software GL here)
    // a stand-in gamepad the page reads through navigator.getGamepads
    await page.addInitScript(() => {
        const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
        const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
        (window as unknown as { __pad: typeof pad }).__pad = pad;
        navigator.getGamepads = () => [pad as unknown as Gamepad];
    });
    const problems = await boot(page, '?level=yard&t=1&quality=low#cell100');
    // run live from here (?t= seeks and pauses): opening the menu pauses solo play, closing resumes it
    await lab(page, (l) => l.action('pause'));
    expect(await lab(page, (l) => (l as unknown as { paused(): boolean }).paused())).toBe(false);
    const backdrop = page.locator('.settings-backdrop');
    // the game reads pads once per rendered frame (well over 150 ms in software GL on CI): hold each
    // button until the page has drawn a frame, then release it for another
    const frames = () =>
        page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const setButton = (i: number, v: boolean) =>
        page.evaluate(
            ([i, v]) => {
                (window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[i].pressed = v;
            },
            [i, v] as [number, boolean]
        );
    const press = async (b: number) => {
        await setButton(b, true);
        await frames();
        await setButton(b, false);
        await frames();
    };
    // mouse: the Settings button opens it, Resume closes it; solo play pauses meanwhile
    await page.locator('.settings-chip').click();
    await expect(backdrop).toBeVisible();
    await expect(page.locator('[role=dialog]')).toHaveAttribute('aria-modal', 'true');
    expect(await lab(page, (l) => (l as unknown as { paused(): boolean }).paused())).toBe(true);
    await page.locator('.settings-row button', { hasText: 'Resume' }).click();
    await expect(backdrop).toBeHidden();
    // keyboard: Esc opens; E through the sections to Video; down to the field of view, right to
    // widen it; Esc closes
    await page.keyboard.press('Escape');
    await expect(backdrop).toBeVisible();
    await expect(page.locator('.settings-row.current')).toContainText('Resume');
    const tabNow = page.locator('.settings-tabs [aria-selected=true]');
    for (let n = 0; n < 6 && (await tabNow.textContent()) !== 'Video'; n++) await page.keyboard.press('KeyE');
    await expect(tabNow).toHaveText('Video');
    const fov = page.locator('.settings-row', { hasText: 'Field of view' });
    while (!(await fov.evaluate((e) => e.classList.contains('current')))) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(fov.locator('output')).toHaveText('54°');
    await page.keyboard.press('Escape');
    await expect(backdrop).toBeHidden();
    expect(await lab(page, (l) => (l as unknown as { paused(): boolean }).paused())).toBe(false);
    // gamepad: Start opens (on the section used last); RB to Controls; down to "Invert gamepad Y";
    // A switches it on; B closes
    await press(9);
    await expect(backdrop).toBeVisible();
    const selected = page.locator('.settings-tabs [aria-selected=true]');
    await expect(selected).toHaveText('Video');
    await press(5);
    await expect(selected).toHaveText('Sound');
    await press(5);
    await expect(selected).toHaveText('Interface');
    await press(5);
    await press(5);
    await expect(selected).toHaveText('Controls');
    const invert = page.locator('.settings-row', { hasText: 'Invert gamepad Y' });
    for (let n = 0; n < 6 && !(await invert.evaluate((e) => e.classList.contains('current'))); n++) await press(13);
    await press(0);
    await expect(invert.locator('[role=switch]')).toHaveAttribute('aria-checked', 'true');
    await press(1);
    await expect(backdrop).toBeHidden();
    // the A that pressed the switch did not make anyone join or jump
    expect(await lab(page, (l) => l.stats().voxel.rejected)).toBe(0);
    // saved: a reload keeps both
    await page.reload();
    await page.waitForFunction(
        () => (window as unknown as { __riverLab?: { ready?: boolean } }).__riverLab?.ready === true,
        null,
        { timeout: 150_000 }
    );
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('uncivil.settings') ?? '{}'));
    expect(saved).toEqual({ fov: 54, invertPadY: true });
    await page.locator('.settings-chip').click();
    await page.locator('.settings-tabs button', { hasText: 'Video' }).click();
    await expect(fov.locator('output')).toHaveText('54°');
    expect(problems).toEqual([]);
});

// (the normal clock: it catches the top of each jump between frames, so a frame must not hold a whole jump)
test('remappable controls: rebind a key and a pad button in Settings; they work and are saved @realclock', async ({
    page
}) => {
    test.setTimeout(600_000); // two boots of the game page
    await page.addInitScript(() => {
        const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
        const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
        (window as unknown as { __pad: typeof pad }).__pad = pad;
        navigator.getGamepads = () => [pad as unknown as Gamepad];
    });
    const problems = await boot(page, '?level=yard&t=1&quality=low#cell100');
    await lab(page, (l) => l.action('pause'));
    const frames = () =>
        page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const setButton = (i: number, v: boolean) =>
        page.evaluate(
            ([i, v]) => {
                (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad.buttons[
                    i
                ].pressed = v;
            },
            [i, v] as [number, boolean]
        );
    const press = async (b: number) => {
        await setButton(b, true);
        await frames();
        await setButton(b, false);
        await frames();
    };
    const eyeY = () =>
        page.evaluate(
            () =>
                (
                    window as unknown as { __riverLab: { entities(): Record<string, { y: number }> } }
                ).__riverLab.entities().player.y
        );
    const backdrop = page.locator('.settings-backdrop');
    await page.locator('.settings-chip').click();
    await page.locator('.settings-tabs button', { hasText: 'Keys' }).click();
    // Jump's first slot: press it, then F
    const jump = page.locator('.settings-row', { hasText: 'Jump' });
    await jump.locator('.settings-bind').first().click();
    await expect(jump.locator('.settings-bind').first()).toHaveText('Press a key…');
    await page.keyboard.press('KeyF');
    await expect(jump.locator('.settings-bind').first()).toHaveText('F');
    // W onto Jump's second slot: taken off Move forward, and the menu says so
    await jump.locator('.settings-bind').nth(1).click();
    await page.keyboard.press('KeyW');
    await expect(jump.locator('.settings-bind').nth(1)).toHaveText('W');
    await expect(page.locator('.settings-status')).toContainText('W was Move forward');
    await expect(
        page.locator('.settings-row', { hasText: 'Move forward' }).locator('.settings-bind').first()
    ).toHaveText('—');
    // Esc cancels a capture without closing the menu; Backspace clears a slot
    await jump.locator('.settings-bind').nth(1).click();
    await page.keyboard.press('Escape');
    await expect(backdrop).toBeVisible();
    await expect(jump.locator('.settings-bind').nth(1)).toHaveText('W');
    await jump.locator('.settings-bind').nth(1).click();
    await page.keyboard.press('Backspace');
    await expect(jump.locator('.settings-bind').nth(1)).toHaveText('—');
    // the pad's Jump: A on it (pad navigation), then X
    await page.locator('.settings-tabs button', { hasText: 'Pad' }).click();
    const padJump = page.locator('.settings-row', { hasText: 'Jump' });
    await padJump.locator('.settings-bind').first().focus();
    await press(0);
    await expect(padJump.locator('.settings-bind').first()).toHaveText('Press a button…');
    await press(2);
    await expect(padJump.locator('.settings-bind').first()).toHaveText('X');
    await expect(page.locator('.settings-status')).toContainText('X was Launch the ragdoll');
    await page.keyboard.press('Escape');
    await expect(backdrop).toBeHidden();

    // in the game: F jumps, Space does not any more; the hint says F (keys go to the page, not the
    // Settings button the menu handed focus back to)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.locator('#hud-help')).toContainText('F jump');
    const ground = await eyeY();
    await page.keyboard.press('Space');
    for (let n = 0; n < 10; n++) await frames();
    expect(Math.abs((await eyeY()) - ground)).toBeLessThan(0.05);
    let top = ground;
    await page.keyboard.down('KeyF');
    for (let n = 0; n < 20 && top < ground + 0.2; n++) {
        await frames();
        top = Math.max(top, await eyeY());
    }
    await page.keyboard.up('KeyF');
    expect(top).toBeGreaterThan(ground + 0.2);

    // saved: a reload keeps them; reset puts the defaults back
    await page.reload();
    await page.waitForFunction(
        () => (window as unknown as { __riverLab?: { ready?: boolean } }).__riverLab?.ready === true,
        null,
        { timeout: 150_000 }
    );
    // the reload seeks and pauses again (?t=): run live, as before it
    if (await lab(page, (l) => (l as unknown as { paused(): boolean }).paused()))
        await lab(page, (l) => l.action('pause'));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('uncivil.bindings') ?? '{}'));
    expect(saved.keys.jump).toEqual(['KeyF', '']);
    expect(saved.keys.forward).toEqual(['', 'ArrowUp']);
    expect(saved.pad.jump).toEqual([2, -1]);
    await page.locator('.settings-chip').click();
    await page.locator('.settings-tabs button', { hasText: 'Keys' }).click();
    await expect(jump.locator('.settings-bind').first()).toHaveText('F');
    const stored = () => page.evaluate(() => localStorage.getItem('uncivil.bindings'));
    const mode = () =>
        page.evaluate(() => (window as unknown as { __riverLab: { state: { mode: string } } }).__riverLab.state.mode);

    // a bound key beats the game's hotkey: V on Jump jumps instead of switching to the orbit view,
    // and the hint stops offering "V orbit"
    await jump.locator('.settings-bind').nth(1).click();
    await page.keyboard.press('KeyV');
    await expect(jump.locator('.settings-bind').nth(1)).toHaveText('V');
    await page.keyboard.press('Escape');
    await expect(backdrop).toBeHidden();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.locator('#hud-help')).not.toContainText('orbit');
    const ground2 = await eyeY();
    let top2 = ground2;
    await page.keyboard.down('KeyV');
    for (let n = 0; n < 20 && top2 < ground2 + 0.2; n++) {
        await frames();
        top2 = Math.max(top2, await eyeY());
    }
    await page.keyboard.up('KeyV');
    expect(top2).toBeGreaterThan(ground2 + 0.2);
    expect(await mode()).toBe('firstPerson');

    // Reset keys: the keys come back (V orbits again), the pad keeps its change
    await page.locator('.settings-chip').click();
    await page.locator('.settings-tabs button', { hasText: 'Keys' }).click();
    await page.locator('.settings-row button', { hasText: 'Reset keys to defaults' }).click();
    await expect(jump.locator('.settings-bind').first()).toHaveText('Space');
    expect(JSON.parse((await stored())!)).toEqual({ pad: { jump: [2, -1], ragdoll: [-1, -1] } });
    await expect(page.locator('#hud-help')).toContainText('V orbit');
    // Reset gamepad buttons: the pad's too; nothing left stored
    await page.locator('.settings-tabs button', { hasText: 'Pad' }).click();
    await page.locator('.settings-row button', { hasText: 'Reset gamepad buttons to defaults' }).click();
    await expect(padJump.locator('.settings-bind').first()).toHaveText('A');
    expect(await stored()).toBeNull();
    // Reset all settings resets the bindings as well
    await page.locator('.settings-tabs button', { hasText: 'Keys' }).click();
    await jump.locator('.settings-bind').first().click();
    await page.keyboard.press('KeyF');
    await expect(jump.locator('.settings-bind').first()).toHaveText('F');
    expect(await stored()).not.toBeNull();
    await page.locator('.settings-tabs button', { hasText: 'Interface' }).click();
    await page.locator('.settings-row button', { hasText: 'Reset all settings' }).click();
    expect(await stored()).toBeNull();
    await page.locator('.settings-tabs button', { hasText: 'Keys' }).click();
    await expect(jump.locator('.settings-bind').first()).toHaveText('Space');
    expect(problems).toEqual([]);
});

test('UI boxes never overlap: small and large portrait phones, portrait tablet, desktop and landscape phone', async ({
    page
}) => {
    const problems = await boot(page, '?level=yard&t=4&debug&quality=low#cell100');
    type Rect = { l: number; t: number; r: number; b: number };
    const rects = () =>
        page.evaluate(() => {
            const out: Record<string, { l: number; t: number; r: number; b: number } | null> = {};
            for (const s of ['.hud', '.debug-panel', '.settings-chip', '.debug-chip']) {
                const e = document.querySelector(s) as HTMLElement | null;
                if (!e || getComputedStyle(e).display === 'none') {
                    out[s] = null;
                    continue;
                }
                // the HUD's visible extent is its text, not the full line box
                const range = document.createRange();
                range.selectNodeContents(e);
                const b = s === '.hud' ? range.getBoundingClientRect() : e.getBoundingClientRect();
                out[s] = { l: b.left, t: b.top, r: b.right, b: b.bottom };
            }
            return out;
        });
    const hit = (a: Rect, b: Rect) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    const assertLayout = async (label: string, w: number, h: number) => {
        const r = await rects();
        const names = Object.keys(r).filter((k) => r[k]);
        for (const n of names) {
            const b = r[n]!;
            expect(
                b.l >= 0 && b.t >= 0 && b.r <= w + 0.5 && b.b <= h + 0.5,
                `${label}: ${n} inside the viewport ${JSON.stringify(b)}`
            ).toBe(true);
            for (const m of names) if (m < n) expect(hit(r[n]!, r[m]!), `${label}: ${n} overlaps ${m}`).toBe(false);
        }
        return r;
    };
    for (const [w, h] of [
        [360, 740],
        [390, 844],
        [768, 1408],
        [1280, 720],
        [844, 390]
    ]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(400);
        await lab(page, (l) => (l as unknown as { showPanel(v: boolean): void }).showPanel(true));
        // the layout follows the HUD and dock sizes a frame after a resize (ResizeObserver); slow
        // software-GL frames on CI can take longer than a fixed wait, so retry until it settles
        await expect(async () => {
            const open = await assertLayout(`${w}x${h} panel open`, w, h);
            expect(open['.debug-panel']).not.toBeNull();
            expect(open['.hud']).not.toBeNull();
        }).toPass({ timeout: 20_000 });
        await lab(page, (l) => (l as unknown as { showPanel(v: boolean): void }).showPanel(false));
        await expect(async () => {
            await assertLayout(`${w}x${h} panel closed`, w, h);
        }).toPass({ timeout: 20_000 });
    }
    // the settings menu at 360 px: the Keys section's rows stay inside the dialog, and the six section
    // tabs scroll with the current one fully in view
    await page.setViewportSize({ width: 360, height: 740 });
    await page.locator('.settings-chip').click();
    await page.locator('.settings-tabs button', { hasText: 'Keys' }).click();
    await expect(async () => {
        const fit = await page.evaluate(() => {
            const d = document.querySelector('.settings')!.getBoundingClientRect();
            const bar = document.querySelector('.settings-tabs')!.getBoundingClientRect();
            const sel = document.querySelector('.settings-tabs [aria-selected=true]')!.getBoundingClientRect();
            const out = [...document.querySelectorAll('.settings-panel *')].filter((e) => {
                const b = e.getBoundingClientRect();
                return b.width > 0 && (b.left < d.left - 0.5 || b.right > d.right + 0.5);
            }).length;
            return {
                out,
                selIn: sel.left >= bar.left - 0.5 && sel.right <= bar.right + 0.5,
                page: document.documentElement.scrollWidth
            };
        });
        expect(fit.out).toBe(0);
        expect(fit.selIn).toBe(true);
        expect(fit.page).toBeLessThanOrEqual(360);
    }).toPass({ timeout: 20_000 });
    for (const t of ['Interface', 'Game']) {
        await page.locator('.settings-tabs button', { hasText: t }).click();
        const inView = await page.evaluate(() => {
            const bar = document.querySelector('.settings-tabs')!.getBoundingClientRect();
            const sel = document.querySelector('.settings-tabs [aria-selected=true]')!.getBoundingClientRect();
            return sel.left >= bar.left - 0.5 && sel.right <= bar.right + 0.5;
        });
        expect(inView, `${t} tab in view`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('.settings-backdrop')).toBeHidden();
    // narrow screens get >= 40 px touch targets
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.debug-chip').click();
    await page.waitForTimeout(200);
    for (const s of ['.debug-chip', '.settings-chip', '.debug-grid button']) {
        const box = await page.locator(s).first().boundingBox();
        expect(box!.height, `${s} touch height`).toBeGreaterThanOrEqual(40);
    }
    // the chip toggles the panel, H hides everything
    expect(await page.locator('.debug-panel').isVisible()).toBe(true);
    await page.locator('.debug-chip').click();
    expect(await page.locator('.debug-panel').isVisible()).toBe(false);
    await page.keyboard.press('KeyH');
    expect(await page.locator('.settings-chip').isVisible()).toBe(false);
    expect(await page.locator('.hud').isVisible()).toBe(false);
    await page.keyboard.press('KeyH');
    expect(await page.locator('.settings-chip').isVisible()).toBe(true);
    expect(problems).toEqual([]);
});

test('physics sandbox: grab and carry the plank, launch the ragdoll, switch to scripted props', async ({ page }) => {
    const problems = await boot(page, '?level=lab&t=0.01&quality=low&noui#cell100');
    await lab(page, (l) => l.action('pause')); // resume: the sandbox runs live from here
    await ticks(page, 180); // props settle
    const plank = (await lab(page, (l) => l.entities())).plank;
    // empty hands first (#110): standing somewhere with carry on hands you the comfort plank, and
    // turning carry off drops it in front of you, where it can lie across the aim at the test plank
    await lab(page, (l) => l.set('carry', false));
    // stand 1.6 m from the plank facing it, aim the crosshair at it through the look input, and
    // grab only once the crosshair is on it. Wherever the comfort plank (or anything else) lies, a
    // blocked view is tried from the next side (#110)
    let aimed = false;
    let yaw = 0;
    for (let k = 0; k < 8 && !aimed; k++) {
        yaw = (k * Math.PI) / 4;
        const x = plank.x + 1.6 * Math.sin(yaw);
        const z = plank.z + 1.6 * Math.cos(yaw);
        await page.evaluate(
            ([x, z, yaw]) => (window as unknown as { __riverLab: Lab }).__riverLab.setFirstPerson(x, z, yaw, -0.3),
            [x, z, yaw]
        );
        await ticks(page, 90);
        const p = await lab(page, (l) => l.player());
        if (!p.grounded) continue;
        const pitch = -Math.atan2(p.y + p.eyeHeight - plank.y, Math.hypot(plank.x - p.x, plank.z - p.z));
        await page.evaluate(
            ([yaw, pitch]) => (window as unknown as { __riverLab: Lab }).__riverLab.look(yaw, pitch),
            [yaw, pitch]
        );
        for (let tries = 0; tries < 3 && !aimed; tries++) {
            await ticks(page, 30);
            aimed = (await lab(page, (l) => l.interaction())).target === 'plank';
        }
    }
    expect(aimed).toBe(true);
    // grab once the crosshair is on it (not on the comfort plank the carry toggle just put away)
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().target === 'plank',
        null,
        { timeout: 60_000 }
    );
    await lab(page, (l) => l.input({ grab: true }));
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.player().holding === 4,
        null,
        {
            timeout: 60_000
        }
    );
    // look ahead: the hold point follows the view, so the plank is lifted to chest height
    await page.evaluate((yaw) => (window as unknown as { __riverLab: Lab }).__riverLab.look(yaw, 0), yaw);
    // lifted off the ground (software GL runs ~1 fps, so wait on sim progress, not wall time)
    await page.waitForFunction(
        (y0) => (window as unknown as { __riverLab: Lab }).__riverLab.entities().plank.y > y0 + 0.3,
        plank.y,
        { timeout: 120_000 }
    );
    expect((await lab(page, (l) => l.player())).holding).toBe(4);
    await lab(page, (l) => l.input({ throw: true }));
    // wait on sim progress, not wall time (slow CI runners simulate less per second)
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.player().holding === -1,
        null,
        {
            timeout: 60_000
        }
    );

    await lab(page, (l) => l.action('ragdoll'));
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.entities()['dummy-body'].visible,
        null,
        { timeout: 60_000 }
    );
    // the ragdoll's parts reach the voxel frames (wait on it, not wall time)
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.stats().voxel.objects >= 14,
        null,
        { timeout: 60_000 }
    );
    const e = await lab(page, (l) => l.entities());
    expect(e['dummy-body'].visible).toBe(true);
    let s = await lab(page, (l) => l.stats());
    expect(s.voxel.objects).toBeGreaterThanOrEqual(14);
    expect(s.voxel.rejected).toBe(0);
    expect(s.voxel.maskRejected).toBe(0);

    await lab(page, (l) => l.set('props', 'scripted'));
    await lab(page, (l) => l.seek(5));
    await idle(page);
    s = await lab(page, (l) => l.stats());
    expect((await lab(page, (l) => l.entities())).plank.y).toBeGreaterThan(1.2); // the hovering specimen
    expect(s.voxel.objects).toBeGreaterThanOrEqual(7); // Epic 1 props (plus the comfort plank if carried)
    expect(problems).toEqual([]);
});

test('level 1, the Timber Yard: starts in first person with the objective, and the bucket delivery completes it', async ({
    page
}) => {
    const problems = await boot(page, '?level=yard&t=0.01&quality=low#cell100');
    expect(await lab(page, (l) => l.level)).toBe('yard');
    const st = await lab(page, (l) => l.state as unknown as { mode: string });
    expect(st.mode).toBe('firstPerson');
    await expect(page.locator('#hud-objective')).toContainText('bucket of water across the creek');
    // the bucket starts full, and the HUD says so (Epic 7)
    await expect(page.locator('#hud-water')).toContainText('10.0 L');
    // (the voxel objects are counted below, once the game runs and the goose is on its patch)
    const s = await lab(page, (l) => l.stats());
    expect(s.voxel.rejected).toBe(0);
    expect(s.voxel.maskRejected).toBe(0);
    const g = await page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.verifyGrid());
    expect(g.misaligned).toBe(0);
    // let the sim run (?t= seeks and pauses)
    await lab(page, (l) => l.action('pause'));
    // beaver, ute, bucket, six planks, two beams, three logs, the crate, the windsock, and logging:
    // the axe, the sawmill and the six stand markers (their cut band hidden until a tree is bitten),
    // Epic 5's seven deck planks by the bridge and its log dolly: 32; and once the game runs, the
    // goose on its patch (#78) and your own beaver body (drawn without its head): wait for the voxel
    // frame that has them (paused at the seek, the frames show the 32)
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.stats().voxel.objects === 34,
        null,
        { timeout: 60_000 }
    );
    expect((await lab(page, (l) => l.stats())).voxel.objects).toBe(34);
    // deliver the bucket by hand (teleport)
    await lab(page, (l) => l.placeProp('bucket', -1, 1.2, -7));
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.progress().goalReached,
        null,
        { timeout: 120_000 }
    );
    await expect(page.locator('#hud-objective')).toHaveClass(/done/);
    await expect(page.locator('.toast')).toContainText('delivered');
    await expect(page.locator('.toast')).toContainText('L of water');
    expect(problems).toEqual([]);
});

test('the Timber Yard fights back: the finished bridge brings the flood, with its siren; sound starts on a key', async ({
    page
}) => {
    const problems = await boot(page, '?level=yard&t=0.01&quality=low&seed=1#cell100');
    // no sound (and no audio context) before the player does something: browser and itch.io rules
    expect((await lab(page, (l) => l.audio())).context).toBe('locked');
    await page.keyboard.press('Shift');
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.audio().started, null, {
        timeout: 10_000
    });
    // past the quiet start, lay both beams across the gap; the simulation runs on (seeking: software
    // rendering here runs only a few ticks a second)
    await lab(page, (l) => l.seek(21));
    await lab(page, (l) => {
        l.placeProp('beam-0', -1.105, 0.62, -2, Math.PI / 2);
        l.placeProp('beam-1', -0.895, 0.62, -2, Math.PI / 2);
    });
    // (a finished bridge, 1 s still, then the siren within 3-5 s: the delay varies with the seed)
    await lab(page, (l) => l.seek(28));
    expect((await lab(page, (l) => l.hazards())).floods).toBe(1);
    await expect(page.locator('.toast')).toContainText('siren');
    // the river's surface rises on screen with the simulation's water
    await lab(page, (l) => l.seek(40));
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.hazards().planeY > -0.2,
        null,
        { timeout: 30_000 }
    );
    const hz = await lab(page, (l) => l.hazards());
    expect(Math.abs(hz.planeY - hz.waterY)).toBeLessThan(0.05);
    const a = await lab(page, (l) => l.audio());
    expect(a.recent).toContain('siren');
    expect(a.context).toBe('running');
    // the playtest log recorded it; a facilitator's note goes in with its time
    await page.locator('.settings-chip').click();
    await page.locator('.settings-row button', { hasText: 'Playtest log' }).click();
    const logText = page.locator('.playtest textarea');
    await expect(logText).toHaveValue(/Playtest summary[\s\S]*floods: 1[\s\S]*siren/);
    await page.locator('.playtest input').fill('saw the siren');
    await page.locator('.playtest form button').click();
    await expect(logText).toHaveValue(/note +saw the siren/);
    expect(problems).toEqual([]);
});

test('the Timber Yard ute: get in, drive it with the keyboard, get out', async ({ page }) => {
    test.setTimeout(300_000);
    // ?t= seeks and pauses (so boot can wait for the voxels); the pause action resumes it
    const problems = await boot(page, '?level=yard&t=0.01&quality=low#cell100');
    await lab(page, (l) => l.action('pause'));
    const u0 = await lab(page, (l) => l.ute());
    expect(u0.drivable).toBe(true);
    expect(u0.driver).toBe(-1);
    // stand by the driver's door (the ute's right, local -x) and look at it
    const sx = -Math.cos(u0.yaw);
    const sz = Math.sin(u0.yaw);
    await page.evaluate(
        ([x, z, yaw]) => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab;
            l.teleport(x, z, yaw);
            // down at the door from a beaver's 1.22 m eye
            l.look(yaw, -0.35);
        },
        [u0.x + sx * 2.2, u0.z + sz * 2.2, Math.atan2(sx, sz)]
    );
    // (no pointer lock in a headless browser, so read the prompt's source rather than the HUD)
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().target === 'ute',
        null,
        { timeout: 60_000 }
    );
    await lab(page, (l) => l.input({ grab: true }));
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.ute().driver === 0, null, {
        timeout: 30_000
    });
    expect(await lab(page, (l) => l.interaction().driving)).toBe(true);
    // look ahead along the ute and drive forward
    await page.evaluate(
        (yaw) => (window as unknown as { __riverLab: Lab }).__riverLab.look(yaw + Math.PI, -0.1),
        u0.yaw
    );
    await page.keyboard.down('KeyW');
    await page.waitForFunction(
        ([x, z]) => {
            const u = (window as unknown as { __riverLab: Lab }).__riverLab.ute();
            return Math.hypot(u.x - x, u.z - z) > 2;
        },
        [u0.x, u0.z],
        { timeout: 120_000 }
    );
    await page.keyboard.up('KeyW');
    await ticks(page, 120);
    await page.screenshot({ path: 'test-results/ute-driving.png' });
    // get out
    await lab(page, (l) => l.input({ grab: true }));
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.ute().driver === -1, null, {
        timeout: 30_000
    });
    const p = await lab(page, (l) => l.player());
    const u1 = await lab(page, (l) => l.ute());
    expect(Math.hypot(p.x - u1.x, p.z - u1.z)).toBeGreaterThan(1);
    expect(problems).toEqual([]);
});

test('the Timber Yard rope (#176): X ties a beam, walked out it pays out, X ties it to the ground and it is drawn; X held on it cuts it', async ({
    page
}) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low#cell100');
    await lab(page, (l) => l.action('pause'));
    const p0 = await lab(page, (l) => l.player());
    // a beam flat on the ground 1 m in front of you (yaw 0 looks along -z), looked at steeply
    await page.evaluate(
        ([x, y, z, eye]) => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab;
            l.teleport(x, z, 0);
            l.placeProp('beam-0', x, y + 0.1, z - 1, 0);
            l.look(0, -Math.atan2(eye - 0.1, 1));
        },
        [p0.x, p0.y, p0.z, p0.eyeHeight]
    );
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.ropes().hud.tap === 'tie-first',
        null,
        { timeout: 60_000 }
    );
    await page.keyboard.press('KeyX');
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.ropes().carried, null, {
        timeout: 30_000
    });
    // back off 3 m and look at the ground in front: the rope pays out, drawn to the hands
    await page.evaluate(
        ([x, z, eye]) => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab;
            l.teleport(x, z + 3, 0);
            l.look(0, -Math.atan2(eye, 1.4));
        },
        [p0.x, p0.z, p0.eyeHeight]
    );
    await page.waitForFunction(
        () => {
            const r = (window as unknown as { __riverLab: Lab }).__riverLab.ropes();
            return r.hud.tap === 'tie' && r.hud.out > 2 && r.drawn === 1;
        },
        null,
        { timeout: 60_000 }
    );
    await page.keyboard.press('KeyX');
    await page.waitForFunction(
        () => {
            const r = (window as unknown as { __riverLab: Lab }).__riverLab.ropes();
            return r.ropes === 1 && !r.carried && r.drawn === 1;
        },
        null,
        { timeout: 30_000 }
    );
    await page.screenshot({ path: 'test-results/rope-tied.png' });
    // look at its middle from beside it: a hold would cut it; X held, it is cut
    await page.evaluate(() => {
        const l = (window as unknown as { __riverLab: Lab }).__riverLab;
        const line = l.ropes().lines[0];
        const m = line[Math.floor(line.length / 2)];
        l.teleport(m.x + 1.6, m.z, Math.PI / 2);
        const p = l.player();
        const eye = { x: p.x, y: p.y + p.eyeHeight, z: p.z };
        const dx = m.x - eye.x;
        const dz = m.z - eye.z;
        l.look(Math.atan2(-dx, -dz), Math.atan2(m.y - eye.y, Math.hypot(dx, dz)));
    });
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.ropes().hud.hold === 'cut',
        null,
        { timeout: 60_000 }
    );
    await page.keyboard.down('KeyX');
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.ropes().ropes === 0, null, {
        timeout: 30_000
    });
    await page.keyboard.up('KeyX');
    await ticks(page, 30);
    // let go of: no tap after the hold (nothing tied on)
    expect(await lab(page, (l) => l.ropes())).toMatchObject({ ropes: 0, carried: false, drawn: 0 });
    expect(problems).toEqual([]);
});

test('the Timber Yard hammer: look at a beam, F nails it down and the nail head shows', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low#cell100');
    await lab(page, (l) => l.action('pause'));
    const p0 = await lab(page, (l) => l.player());
    // a beam on its edge on the ground 0.6 m in front of you (yaw 0 looks along -z), across your
    // view; look steeply down at the near side of its top, so the nail comes out of its bottom
    await page.evaluate(
        ([x, y, z, eye]) => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab;
            l.teleport(x, z, 0);
            l.placeProp('beam-0', x, y + 0.3, z - 0.6, 0);
            l.look(0, -Math.atan2(eye - 0.2, 0.55));
        },
        [p0.x, p0.y, p0.z, p0.eyeHeight]
    );
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().nail === 1,
        null,
        { timeout: 60_000 }
    );
    expect(await lab(page, (l) => l.joints().nails)).toBe(0);
    await page.keyboard.press('KeyF');
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.joints().nails === 1, null, {
        timeout: 30_000
    });
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.joints().drawn === 1, null, {
        timeout: 30_000
    });
    // the same spot again is refused: still one nail
    await page.keyboard.press('KeyF');
    await ticks(page, 30);
    expect(await lab(page, (l) => l.joints())).toMatchObject({ connections: 1, nails: 1 });
    expect(await lab(page, (l) => l.interaction().nail)).toBeGreaterThan(1);
    await page.screenshot({ path: 'test-results/hammer-nail.png' });
    // the structural debug overlay (#51): F4 draws the joint, F4 again turns it (and the meter's
    // contact recording) off
    expect(await lab(page, (l) => l.joints().structure)).toMatchObject({ on: false, recording: false, joints: 0 });
    await page.keyboard.press('F4');
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.joints().structure.joints === 1,
        null,
        { timeout: 30_000 }
    );
    expect(await lab(page, (l) => l.joints().structure)).toMatchObject({ on: true, recording: true });
    await page.screenshot({ path: 'test-results/structure-overlay.png' });
    await page.keyboard.press('F4');
    await page.waitForTimeout(200);
    expect(await lab(page, (l) => l.joints().structure)).toMatchObject({ on: false, recording: false, joints: 0 });
    expect(problems).toEqual([]);
});

test('the Valley: one streamed map, stages advance in order and the world follows the player', async ({ page }) => {
    const problems = await boot(page, '?level=valley&t=0.01&quality=low#cell100');
    expect(await lab(page, (l) => l.level)).toBe('valley');
    await expect(page.locator('#hud-objective')).toContainText('1/7 Timber Yard');
    type V = Lab & { teleport(x: number, z: number, yaw?: number): void; nearTiles(): number };
    const v = <T>(fn: (l: V) => T) => lab(page, fn as unknown as (l: Lab) => T);
    const tilesAtStart = await v((l) => l.nearTiles());
    expect(tilesAtStart).toBeGreaterThan(10);
    // stage 1: the bucket by the flag at the old bridge (route frame u -4.8, t -3.4)
    await lab(page, (l) => l.action('pause'));
    const at = (u: number, t: number) => ({ x: -64 + (u + t) / Math.SQRT2, z: 62 + (t - u) / Math.SQRT2 });
    const g = at(-4.8, -3.4);
    await page.evaluate(
        (p) => (window as unknown as { __riverLab: Lab }).__riverLab.placeProp('bucket', p.x, 1.2, p.z),
        g
    );
    await expect(page.locator('#hud-objective')).toContainText('2/7 Shallow Creek', { timeout: 120_000 });
    await expect(page.locator('.toast')).toContainText('Timber Yard done');
    // walk (teleport) up to the gorge: the near world streams in around the player
    const gorge = at(80, 0);
    await page.evaluate(
        (p) =>
            (
                window as unknown as { __riverLab: { teleport(x: number, z: number, yaw: number): void } }
            ).__riverLab.teleport(p.x, p.z, -Math.PI / 4),
        gorge
    );
    await page.waitForFunction(
        (p) => {
            const l = (
                window as unknown as {
                    __riverLab: { player(): { x: number; z: number }; nearBuiltAt(x: number, z: number): boolean };
                }
            ).__riverLab;
            return Math.hypot(l.player().x - p.x, l.player().z - p.z) < 2 && l.nearBuiltAt(p.x, p.z);
        },
        gorge,
        { timeout: 180_000 }
    );
    const s = await lab(page, (l) => l.stats());
    expect(s.voxel.rejected).toBe(0);
    expect(s.voxel.maskRejected).toBe(0);
    expect(problems).toEqual([]);
});

test('the Valley draws whole tile columns: draw calls at the start, settled (#109)', async ({ page }) => {
    const problems = await boot(page, '?level=valley&t=0.01&quality=low&noui#cell100');
    type V = Lab & { nearTiles(): number };
    // run until the near world stops streaming (10 s with no new tile), then hold still
    await lab(page, (l) => l.action('pause'));
    let last = -1;
    let stable = 0;
    for (let i = 0; i < 300 && stable < 10; i++) {
        await page.waitForTimeout(1000);
        const n = await lab(page, (l) => (l as V).nearTiles());
        stable = n === last ? stable + 1 : 0;
        last = n;
    }
    await lab(page, (l) => l.action('pause'));
    await page.waitForTimeout(3000);
    const s = await lab(page, (l) => l.stats());
    // measured 2026-12-03 at 1280 x 720 with 57 tiles built, three runs: 1,213, 1,214 and 1,234
    // draw calls, 335, 335 and 339 drawables (moving objects and particles vary). With 3.2 m tall
    // units (the base, feec62f) the same scene drew 1,845 and 550. The ceilings are the highest
    // run plus 2%
    expect(last).toBe(57);
    expect(s.drawCalls as number).toBeLessThanOrEqual(1259);
    expect(s.drawables as number).toBeLessThanOrEqual(346);
    // each static unit is culled and shadowed by the box the worker sent: it covers what the unit
    // draws, and reaches at most one band (3.2 m near, 12.8 m far) beyond it each way (a face on a
    // band's edge belongs to the band below), not the whole 51.2 m column the unit is made as
    type B = { far: boolean; boxMinY: number; boxMaxY: number; vMinY: number; vMaxY: number };
    const bounds = await page.evaluate(() =>
        (window as unknown as { __riverLab: { staticUnitBounds(): B[] } }).__riverLab.staticUnitBounds()
    );
    expect(bounds.filter((b) => !b.far).length).toBeGreaterThan(50);
    expect(bounds.filter((b) => b.far).length).toBeGreaterThan(50);
    for (const b of bounds) {
        const band = b.far ? 12.8 : 3.2;
        expect(b.boxMinY).toBeLessThanOrEqual(b.vMinY + 1e-3);
        expect(b.boxMaxY).toBeGreaterThanOrEqual(b.vMaxY - 1e-3);
        expect(b.vMinY - b.boxMinY).toBeLessThanOrEqual(band + 1e-3);
        expect(b.boxMaxY - b.vMaxY).toBeLessThanOrEqual(band + 1e-3);
    }
    expect(s.voxel.rejected).toBe(0);
    expect(s.voxel.maskRejected).toBe(0);
    expect(problems).toEqual([]);
});

test('the water cameras draw no shadow pass of their own: they sample the main camera’s cascades; in split screen every camera keeps its own (#24)', async ({
    page
}) => {
    test.setTimeout(600_000);
    await page.addInitScript({ path: path.resolve('.claude/skills/inspect-runtime/scripts/devtools-hook.js') });
    const problems = await boot(page, '?level=valley&t=0.01&quality=high&noui#cell100');
    type W = Lab & {
        nearTiles(): number;
        setPlayers(n: number): void;
        waterShadows(on?: boolean): { installed: boolean; enabled: boolean; reason: string };
        set(id: string, v: string | number | boolean): void;
    };
    // the near world built round the start (it is streamed in), then the counts
    let last = -1;
    let stable = 0;
    for (let i = 0; i < 300 && stable < 6; i++) {
        await page.waitForTimeout(1000);
        const n = await lab(page, (l) => (l as W).nearTiles());
        stable = n === last ? stable + 1 : 0;
        last = n;
    }
    /** Over 5 frames: the sun's shadow passes (one per cascade) per camera, and draw calls a frame. */
    const passes = () =>
        page.evaluate(async () => {
            type R = {
                renderFace(
                    light: unknown,
                    camera: { node?: { name: string } } | null,
                    face: number,
                    clear: boolean
                ): void;
            };
            const apps = (globalThis as unknown as { __playcanvasApps: Map<unknown, unknown> }).__playcanvasApps;
            const app = [...apps.keys()][0] as {
                renderer: { shadowRenderer: R };
                graphicsDevice: { draw(...a: unknown[]): unknown };
                stats: { drawCallCount: number };
                once(e: string, f: () => void): void;
            };
            const sr = app.renderer.shadowRenderer;
            const counts: Record<string, number> = {};
            /** Draw calls made in each camera's shadow passes. */
            const shadowDraws: Record<string, number> = {};
            let inPass: string | null = null;
            const face = sr.renderFace;
            sr.renderFace = function (this: R, light, camera, f, clear) {
                const k = camera?.node?.name ?? '(none)';
                counts[k] = (counts[k] ?? 0) + 1;
                inPass = k;
                face.call(this, light, camera, f, clear);
                inPass = null;
            };
            const dev = app.graphicsDevice;
            const draw = dev.draw;
            dev.draw = function (this: unknown, ...a: unknown[]) {
                if (inPass) shadowDraws[inPass] = (shadowDraws[inPass] ?? 0) + 1;
                return draw.apply(this, a);
            };
            const frame = () => new Promise<void>((r) => app.once('frameend', r));
            await frame();
            let draws = 0;
            for (const k of Object.keys(counts)) delete counts[k];
            for (const k of Object.keys(shadowDraws)) delete shadowDraws[k];
            for (let i = 0; i < 5; i++) {
                await frame();
                draws += app.stats.drawCallCount;
            }
            sr.renderFace = face;
            dev.draw = draw;
            for (const k of Object.keys(shadowDraws)) shadowDraws[k] /= 5;
            return { counts, shadowDraws, draws: draws / 5 };
        });
    /** For each water camera: whether the sun gives it the main camera's shadow data. */
    const sameData = () =>
        page.evaluate(() => {
            type Cam = { camera?: { camera: object } } | null;
            const apps = (globalThis as unknown as { __playcanvasApps: Map<unknown, unknown> }).__playcanvasApps;
            const app = [...apps.keys()][0] as {
                root: {
                    findByName(n: string): { light: { light: { getRenderData(c: object, f: number): object } } };
                    find(f: (n: { script?: { has?(s: string): boolean } }) => boolean): {
                        script: { water: { cameraEntity: Cam; _reflectionEntity: Cam; _refractionEntity: Cam } };
                    }[];
                };
            };
            const sun = app.root.findByName('Sun').light.light;
            const w = app.root.find((n) => !!n.script?.has?.('water'))[0].script.water;
            const main = w.cameraEntity!.camera!.camera;
            const out: Record<string, boolean> = {};
            for (const [k, e] of [
                ['River:WaterReflection', w._reflectionEntity],
                ['River:WaterRefraction', w._refractionEntity]
            ] as const) {
                const c = e?.camera?.camera;
                if (c) out[k] = sun.getRenderData(c, 0) === sun.getRenderData(main, 0);
            }
            return out;
        });
    /** The water's reflection source and refraction (and sets the source, if given). */
    const waterSetting = (source?: string) =>
        page.evaluate((src) => {
            const apps = (globalThis as unknown as { __playcanvasApps: Map<unknown, unknown> }).__playcanvasApps;
            const app = [...apps.keys()][0] as {
                root: {
                    find(f: (n: { script?: { has?(s: string): boolean } }) => boolean): {
                        script: { water: { reflectionSource: string; refraction: boolean } };
                    }[];
                };
            };
            const w = app.root.find((n) => !!n.script?.has?.('water'))[0].script.water;
            if (src) w.reflectionSource = src;
            return { reflectionSource: w.reflectionSource, refraction: w.refraction };
        }, source);
    /**
     * The shadow resolution changed (as a quality change does): the light's shadow map is destroyed,
     * and the culler makes a blank one. Shadow passes per camera in the frame after the change and
     * in the one after that.
     */
    const resolutionChange = () =>
        page.evaluate(async () => {
            type R = { renderFace(light: unknown, camera: { node?: { name: string } } | null, ...a: unknown[]): void };
            const apps = (globalThis as unknown as { __playcanvasApps: Map<unknown, unknown> }).__playcanvasApps;
            const app = [...apps.keys()][0] as {
                renderer: { shadowRenderer: R };
                root: { findByName(n: string): { light: { shadowResolution: number } } };
                once(e: string, f: () => void): void;
            };
            const sr = app.renderer.shadowRenderer;
            const sun = app.root.findByName('Sun').light;
            const frame = () => new Promise<void>((r) => app.once('frameend', r));
            let counts: Record<string, number> = {};
            const face = sr.renderFace;
            sr.renderFace = function (this: R, light, camera, ...a) {
                const k = camera?.node?.name ?? '(none)';
                counts[k] = (counts[k] ?? 0) + 1;
                face.call(this, light, camera, ...a);
            };
            await frame();
            const was = sun.shadowResolution;
            sun.shadowResolution = was / 2;
            counts = {};
            await frame();
            const first = counts;
            counts = {};
            await frame();
            const second = counts;
            sr.renderFace = face;
            sun.shadowResolution = was;
            await frame();
            await frame();
            return { first, second };
        });
    const water = ['River:WaterReflection', 'River:WaterRefraction'];
    expect(await lab(page, (l) => (l as W).waterShadows())).toEqual({ installed: true, enabled: true, reason: '' });
    const shared = await passes();
    // the water's cameras use the main camera's shadow data (its render data, the same object)
    expect(await sameData()).toEqual({ 'River:WaterReflection': true, 'River:WaterRefraction': true });
    // a frame that begins with no shadow map (destroyed by the change; the culler makes a blank one):
    // the water's cameras draw their own that frame, rather than sample the blank map, and share again
    // in the next
    const change = await resolutionChange();
    console.info(`shadow resolution changed: ${JSON.stringify(change)}`);
    for (const w of water) expect(change.first[w], `${w}, the frame after the change`).toBe(change.first.MainCamera);
    expect(change.first.MainCamera).toBe(3);
    for (const w of water) expect(change.second[w] ?? 0, `${w}, the frame after that`).toBe(0);
    expect(change.second.MainCamera).toBe(3);
    // the engine default, for comparison (the water's cameras draw the cascades again each)
    await lab(page, (l) => (l as W).waterShadows(false));
    const engine = await passes();
    await lab(page, (l) => (l as W).waterShadows(true));
    console.info(
        `shadow passes in 5 frames: ${JSON.stringify(shared.counts)} (engine default ${JSON.stringify(engine.counts)}); ` +
            `draw calls a frame ${shared.draws} (engine default ${engine.draws})`
    );
    // the measure sees the water cameras' passes when they are drawn: 3 cascades a frame each
    for (const w of water) expect(engine.counts[w], `${w}, engine default`).toBe(15);
    for (const w of water) expect(shared.counts[w] ?? 0, w).toBe(0);
    expect(shared.counts.MainCamera).toBe(15);
    // and the frame draws that much less: what the water cameras' shadow passes drew (measured at
    // the start, High, 1280 x 720: 2,320 draw calls a frame with the default, 1,166 shared); 10% of
    // slack for the world moving between the two counts
    const saved = water.reduce((n, w) => n + (engine.shadowDraws[w] ?? 0), 0);
    expect(saved).toBeGreaterThan(200);
    expect(engine.draws - shared.draws).toBeGreaterThan(saved * 0.9);
    // two views: the sun's shadow map is the light's, drawn again for each player's camera, so the
    // water would sample whichever view drew last. The quality setting must not turn the planar
    // water back on (it reflects the sky in split screen), and forced on, it shares nothing
    await lab(page, (l) => (l as W).setPlayers(2));
    await lab(page, (l) => (l as W).set('quality', 'high'));
    await page.waitForTimeout(2000);
    expect(await waterSetting()).toEqual({ reflectionSource: 'sky', refraction: false });
    const split = await passes();
    console.info(`split screen, shadow passes in 5 frames: ${JSON.stringify(split.counts)}`);
    expect(split.counts.MainCamera).toBe(15);
    expect(split.counts.Player2Camera).toBe(15);
    await waterSetting('planar');
    await page.waitForTimeout(2000);
    const forced = await passes();
    console.info(`split screen, planar reflection forced on: ${JSON.stringify(forced.counts)}`);
    expect(forced.counts['River:WaterReflection'], 'its own pass').toBe(15);
    expect(forced.counts.MainCamera).toBe(15);
    expect(forced.counts.Player2Camera).toBe(15);
    expect((await sameData())['River:WaterReflection'], 'its own shadow data').toBe(false);
    await waterSetting('sky');
    await lab(page, (l) => (l as W).setPlayers(1));
    expect(problems).toEqual([]);
});

test('?bench: the measuring tour measures its spots and shows the results', async ({ page }) => {
    // the Timber Yard has no journey stages, so the tour is its start only (the Valley adds seven);
    // one second of measuring
    // not boot(): the tour runs the game, so the voxel worker never goes idle
    const problems: string[] = [];
    page.on('console', (m) => {
        if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED.some((r) => r.test(m.text())))
            problems.push(`${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await page.goto('/?level=yard&t=0.01&noui&bench&benchS=1');
    await page.waitForFunction(
        () => (window as unknown as { __benchRows?: unknown[] }).__benchRows !== undefined,
        null,
        {
            timeout: 240_000
        }
    );
    const rows = await page.evaluate(
        () =>
            (window as unknown as { __benchRows: { spot: string; drawCalls: number; frameMsAvg: number }[] })
                .__benchRows
    );
    expect(rows.map((r) => r.spot)).toEqual(['start']);
    for (const r of rows) {
        expect(r.drawCalls).toBeGreaterThan(0);
        expect(r.frameMsAvg).toBeGreaterThan(0);
    }
    await expect(page.locator('#bench-results')).toContainText('draw calls');
    expect(problems).toEqual([]);
});

test('local co-op: split screen renders both views, player 2 moves with their own commands @realtime', async ({
    page
}) => {
    const problems = await boot(page, '?level=yard&t=0.01&quality=low&noui#cell100');
    await lab(page, (l) => l.action('pause'));
    await lab(page, (l) => (l as unknown as { setPlayers(n: number): void }).setPlayers(2));
    // face different ways: player 1 north to the creek, player 2 west towards the shed
    await lab(page, (l) => {
        l.look(0, -0.1);
        (l as unknown as { look2(y: number, p: number): void }).look2(1.57, -0.1);
    });
    await page.waitForTimeout(4000);
    const shot = PNG.sync.read(await page.screenshot());
    const rowBrightness = (y: number) => {
        let sum = 0;
        for (let x = 0; x < shot.width; x += 8) {
            const i = (y * shot.width + x) * 4;
            sum += shot.data[i] + shot.data[i + 1] + shot.data[i + 2];
        }
        return sum / (shot.width / 8) / 3;
    };
    // both halves draw a lit scene (a failed split leaves one half black)
    expect(rowBrightness(Math.floor(shot.height * 0.3))).toBeGreaterThan(30);
    expect(rowBrightness(Math.floor(shot.height * 0.8))).toBeGreaterThan(30);
    // and they are different views
    expect(
        Math.abs(rowBrightness(Math.floor(shot.height * 0.3)) - rowBrightness(Math.floor(shot.height * 0.8)))
    ).toBeGreaterThan(1);
    const s = await lab(page, (l) => l.stats());
    expect(s.voxel.objects).toBe(35); // the yard's 33 (with the goose) plus two voxel beaver bodies
    // player 2 walks on their own commands
    const before = await page.evaluate(
        () =>
            (
                window as unknown as { __riverLab: { entities(): Record<string, { x: number; z: number }> } }
            ).__riverLab.entities()['avatar-1']
    );
    // keep walking until player 2 has moved (slow CI runners simulate less per wall second)
    let moved = 0;
    for (let i = 0; i < 240 && moved <= 0.1; i++) {
        await lab(page, (l) =>
            (l as unknown as { input2(c: Record<string, unknown>): void }).input2({ moveZ: 1, yaw: 1.57 })
        );
        await page.waitForTimeout(250);
        const after = await page.evaluate(
            () =>
                (
                    window as unknown as { __riverLab: { entities(): Record<string, { x: number; z: number }> } }
                ).__riverLab.entities()['avatar-1']
        );
        moved = Math.hypot(after.x - before.x, after.z - before.z);
    }
    expect(moved).toBeGreaterThan(0.1);
    // back to one player: one full view, player 2's body gone (player 1 keeps theirs, drawn
    // without the head for their own camera)
    await lab(page, (l) => (l as unknown as { setPlayers(n: number): void }).setPlayers(1));
    // player 2's body leaves with the next applied voxel frame (wait on it: slow CI runners lag)
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.stats().voxel.objects === 34,
        null,
        { timeout: 60_000 }
    );
    expect(problems).toEqual([]);
});

test("split screen: player 2's hammer aim shows player 2's nail outline in player 2's view only @realtime", async ({
    page
}) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low&noui#cell100');
    await lab(page, (l) => l.action('pause'));
    await lab(page, (l) => (l as unknown as { setPlayers(n: number): void }).setPlayers(2));
    const slot2 = await lab(page, (l) => l.joints().slot2);
    expect(slot2).toBeGreaterThan(0);
    // player 2 stands over a beam on the ground and looks down at it; player 1 looks at the same
    // beam from 3 m away (out of hammer reach), so a shared outline would show in both views
    const p0 = await lab(page, (l) => l.player());
    await page.evaluate(
        ([x, y, z, eye]) => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab as Lab & {
                teleport2(x: number, z: number, yaw: number): void;
                look2(yaw: number, pitch: number): void;
            };
            l.look(Math.atan2(-3, 0.6), -Math.atan2(eye - 0.2, Math.hypot(3, 0.6)));
            l.teleport2(x + 3, z, 0);
            l.placeProp('beam-0', x + 3, y + 0.3, z - 0.6, 0);
            l.look2(0, -Math.atan2(eye - 0.2, 0.55));
        },
        [p0.x, p0.y, p0.z, p0.eyeHeight]
    );
    await page.waitForFunction(
        (s2) => {
            const o = (window as unknown as { __riverLab: Lab }).__riverLab.joints().outlines;
            return o[1]?.length === 1 && o[1][0] === s2;
        },
        slot2,
        { timeout: 60_000 }
    );
    // player 1's view (the top camera) draws no outline, player 2's (the bottom camera) draws
    // player 2's; each camera renders its own outline layer and not the other's
    const j = await lab(page, (l) => l.joints());
    expect(j.outlines).toEqual([[], [slot2]]);
    expect(j.viewLayers).toEqual([['View1'], ['View2']]);
    // and on screen: the pixels that change with the outline (on, off, on, off, on, with uneven
    // waits: the same in every shot with it and in every shot without, and different between;
    // animated things, a creature or the water, differ between shots either way) are all in the
    // bottom half
    const show = (on: boolean, frames: number) =>
        page.evaluate(
            async ([v, k]) => {
                (
                    window as unknown as { __riverLab: { showNailOutlines(on: boolean): void } }
                ).__riverLab.showNailOutlines(v as boolean);
                for (let f = 0; f < (k as number); f++) await new Promise((r) => requestAnimationFrame(r));
            },
            [on, frames]
        );
    const shots: string[] = [];
    for (const [on, frames] of [
        [true, 3],
        [false, 5],
        [true, 4],
        [false, 7],
        [true, 6]
    ] as const) {
        await show(on, frames);
        shots.push((await page.screenshot()).toString('base64'));
    }
    const changed = await page.evaluate(async (pngs) => {
        const data = await Promise.all(
            pngs.map(async (png) => {
                const img = new Image();
                img.src = `data:image/png;base64,${png}`;
                await img.decode();
                const c = document.createElement('canvas');
                c.width = img.width;
                c.height = img.height;
                const g = c.getContext('2d')!;
                g.drawImage(img, 0, 0);
                return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
            })
        );
        const ons = [data[0], data[2], data[4]];
        const offs = [data[1], data[3]];
        const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray, i: number) =>
            Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        const { w, h } = data[0];
        const half = [0, 0];
        for (let i = 0; i < data[0].d.length; i += 4) {
            const steady =
                diff(ons[0].d, ons[1].d, i) < 8 && diff(ons[0].d, ons[2].d, i) < 8 && diff(offs[0].d, offs[1].d, i) < 8;
            if (steady && diff(ons[0].d, offs[0].d, i) > 25) half[(i / 4 / w) * 2 < h ? 0 : 1]++;
        }
        return half;
    }, shots);
    console.log(`outline pixels: top ${changed[0]}, bottom ${changed[1]}`);
    // (a stray pixel or two of noise at most; the outline itself is 16 here, and drawn into the
    // wrong view it shows there)
    expect(changed[0]).toBeLessThanOrEqual(3);
    expect(changed[1]).toBeGreaterThan(10);
    expect(problems).toEqual([]);
});

// ?net=local links pages of one browser with BroadcastChannel (the same sessions run over the
// claude.ai room in the published artifact); ?net=p2p is the itch.io transport, WebRTC between the
// pages, signalled through a local Nostr relay instead of the public ones
for (const transport of ['local', 'p2p'] as const)
    test(`online co-op (${transport}): a second device joins the host, plays as player 2 and renders the host world${transport === 'p2p' ? ` ${REALCLOCK}` : ''}`, async ({
        page,
        context
    }) => {
        // two full game pages in software GL: on a busy CI runner this has taken 1–5 minutes
        test.setTimeout(600_000);
        const relay = transport === 'p2p' ? await startRelay() : null;
        const query =
            transport === 'p2p'
                ? `?level=yard&t=0.01&quality=low&net=p2p&ice=local&relays=${encodeURIComponent(relay!.url)}#cell100`
                : '?level=yard&t=0.01&quality=low&net=local#cell100';
        const problems = await boot(page, query);
        const guest = await context.newPage();
        const guestProblems: string[] = [];
        guest.on('pageerror', (e) => guestProblems.push(e.message));
        await guest.goto(`/${query}`);
        await guest.waitForFunction(
            () => (window as unknown as { __riverLab?: Lab }).__riverLab?.ready === true,
            null,
            {
                timeout: 150_000
            }
        );
        type Net = {
            net: {
                host(): Promise<void>;
                games(): { code: string }[];
                join(c: string): Promise<void>;
                connect(): Promise<void>;
                leave(): void;
                status(): { hosting: string | null; guests: number; guest: { slot: number; received: number } | null };
            };
        };
        const net = (p: Page, src: string, arg?: unknown) =>
            p.evaluate(
                ([s, a]) =>
                    new Function('l', 'a', `return (${s})(l, a)`)(
                        (window as unknown as { __riverLab: Net }).__riverLab,
                        a
                    ),
                [src, arg] as const
            );

        await lab(page, (l) => l.action('pause'));
        // the peer-to-peer lobby connects when the online panel opens (here: by hand)
        await Promise.all([net(page, '(l) => l.net.connect()'), net(guest, '(l) => l.net.connect()')]);
        await net(page, '(l) => l.net.host()');
        const code = ((await net(page, '(l) => l.net.status()')) as { hosting: string }).hosting;
        expect(code).toMatch(/^[a-z0-9]{4}$/);
        await guest.waitForFunction(
            (c) => (window as unknown as { __riverLab: Net }).__riverLab.net.games().some((g) => g.code === c),
            code,
            { timeout: 120_000 }
        );
        await net(guest, '(l, c) => l.net.join(c)', code);
        await guest.waitForFunction(
            () => ((window as unknown as { __riverLab: Net }).__riverLab.net.status().guest?.received ?? 0) > 5,
            null,
            { timeout: 120_000 }
        );
        const g = (await net(guest, '(l) => l.net.status()')) as { guest: { slot: number } };
        expect(g.guest.slot).toBe(1);
        expect(((await net(page, '(l) => l.net.status()')) as { guests: number }).guests).toBe(1);

        // the guest's input moves player 2 on the host
        const where = () =>
            page.evaluate(
                () =>
                    (
                        window as unknown as {
                            __riverLab: { entities(): Record<string, { x: number; z: number; visible: boolean }> };
                        }
                    ).__riverLab.entities()['avatar-1']
            );
        const before = await where();
        expect(before.visible).toBe(true);
        // hold W on the guest until player 2 has moved on the host: a held key reaches every guest
        // command, however few frames a slow CI runner draws (one-tick inputs barely moved it)
        await net(guest, '(l) => l.look(3.14, -0.1)');
        await guest.keyboard.down('KeyW');
        let moved = 0;
        for (let i = 0; i < 200 && moved <= 0.3; i++) {
            await guest.waitForTimeout(300);
            const after = await where();
            moved = Math.hypot(after.x - before.x, after.z - before.z);
        }
        await guest.keyboard.up('KeyW');
        expect(moved).toBeGreaterThan(0.3);
        // the guest renders the host's world: both beaver bodies and every prop, all on the grid
        // (voxel frames lag the snapshots in software GL, so wait for the frame that has both beavers)
        await guest.waitForFunction(
            () => (window as unknown as { __riverLab: Lab }).__riverLab.stats().voxel.objects === 35,
            null,
            { timeout: 60_000 }
        );
        const gs = await guest.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.stats());
        expect(gs.voxel.rejected).toBe(0);
        expect(gs.voxel.maskRejected).toBe(0);
        expect(
            (await guest.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.verifyGrid())).misaligned
        ).toBe(0);

        // leaving frees the slot on the host
        await net(guest, '(l) => l.net.leave()');
        await page.waitForFunction(
            () => (window as unknown as { __riverLab: Net }).__riverLab.net.status().guests === 0,
            null,
            { timeout: 30_000 }
        );
        await relay?.close();
        expect(problems).toEqual([]);
        expect(guestProblems).toEqual([]);
    });

// a bad network on purpose (?netsim: 150-250 ms one way, 10 % of updates lost), and a guest who
// reloads mid-game: the host keeps their player, and the same tab gets it back
test('online co-op over a bad network: the guest reloads and rejoins as the same player', async ({ page, context }) => {
    test.setTimeout(600_000);
    const query = '?level=yard&t=0.01&quality=low&net=local&netsim=150,100,0.1#cell100';
    const problems = await boot(page, query);
    const guest = await context.newPage();
    const guestProblems: string[] = [];
    guest.on('pageerror', (e) => guestProblems.push(e.message));
    const ready = (p: Page) =>
        p.waitForFunction(() => (window as unknown as { __riverLab?: Lab }).__riverLab?.ready === true, null, {
            timeout: 150_000
        });
    await guest.goto(`/${query}`);
    await ready(guest);
    type Status = {
        hosting: string | null;
        guests: number;
        dropped: number[];
        lag: (number | null)[];
        guest: { slot: number; received: number; lagMs: number | null } | null;
    };
    type Net = {
        net: {
            host(): Promise<void>;
            games(): { code: string }[];
            join(c: string): Promise<void>;
            status(): Status;
        };
    };
    const status = (p: Page) => p.evaluate(() => (window as unknown as { __riverLab: Net }).__riverLab.net.status());
    const until = (p: Page, src: string, timeout = 120_000) =>
        p.waitForFunction(
            (s) =>
                new Function('st', `return ${s}`)((window as unknown as { __riverLab: Net }).__riverLab.net.status()),
            src,
            { timeout, polling: 250 }
        );

    await page.evaluate(() => (window as unknown as { __riverLab: Net }).__riverLab.net.host());
    const code = (await status(page)).hosting!;
    await guest.waitForFunction(
        (c) => (window as unknown as { __riverLab: Net }).__riverLab.net.games().some((g) => g.code === c),
        code,
        { timeout: 120_000 }
    );
    await guest.evaluate((c) => (window as unknown as { __riverLab: Net }).__riverLab.net.join(c), code);
    await until(guest, '(st.guest?.received ?? 0) > 5');
    expect((await status(guest)).guest!.slot).toBe(1);
    // both sides measure the round trip: at least the two one-way delays
    await until(page, 'st.lag[0] !== null && st.lag[0] !== undefined');
    expect((await status(page)).lag[0]).toBeGreaterThanOrEqual(250);
    await until(guest, 'st.guest?.lagMs !== null');

    // player 2 walks well away from where a newcomer would appear (beside the host)
    const avatar2 = () =>
        page.evaluate(
            () =>
                (
                    window as unknown as {
                        __riverLab: { entities(): Record<string, { x: number; z: number }> };
                    }
                ).__riverLab.entities()['avatar-1']
        );
    const start = await avatar2();
    await guest.evaluate(() =>
        (window as unknown as { __riverLab: { look(y: number, p: number): void } }).__riverLab.look(3.14, -0.1)
    );
    await guest.keyboard.down('KeyW');
    let away = 0;
    for (let i = 0; i < 200 && away <= 1.5; i++) {
        await guest.waitForTimeout(300);
        const p = await avatar2();
        away = Math.hypot(p.x - start.x, p.z - start.z);
    }
    await guest.keyboard.up('KeyW');
    // (a fresh join would appear back on the start spot: 1.5 m off is well clear of 0.5 m)
    expect(away).toBeGreaterThan(1.5);
    // the last of the walk arrives and the player stops: still for a second of game time (the
    // delayed inputs arrive within about 0.4 s)
    let left = await avatar2();
    for (let still = false; !still;) {
        await ticks(page, 60);
        const p = await avatar2();
        still = Math.hypot(p.x - left.x, p.z - left.z) < 0.001;
        left = p;
    }

    // the guest reloads: the host holds player 2 where they stood...
    await guest.reload();
    await until(page, 'st.dropped.length === 1', 30_000);
    expect((await status(page)).dropped).toEqual([1]);
    expect((await status(page)).guests).toBe(0);
    // ...and the reloaded page gets that player back, still there (a fresh join would appear beside the host)
    await ready(guest);
    await until(guest, '(st.guest?.received ?? 0) > 5');
    expect((await status(guest)).guest!.slot).toBe(1);
    await until(page, 'st.guests === 1 && st.dropped.length === 0', 30_000);
    const back = await avatar2();
    expect(Math.hypot(back.x - left.x, back.z - left.z)).toBeLessThan(0.5);
    expect(problems).toEqual([]);
    expect(guestProblems).toEqual([]);
});

test('online co-op: the host’s flood reaches the guest — its river rises, the siren toast and sound', async ({
    page,
    context
}) => {
    test.setTimeout(600_000);
    const query = '?level=yard&t=0.01&quality=low&net=local&seed=7#cell100';
    const problems = await boot(page, query);
    const guest = await context.newPage();
    const guestProblems: string[] = [];
    guest.on('console', (m) => {
        if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED.some((r) => r.test(m.text())))
            guestProblems.push(`${m.type()}: ${m.text()}`);
    });
    guest.on('pageerror', (e) => guestProblems.push(`pageerror: ${e.message}`));
    await guest.goto(`/${query}`);
    await guest.waitForFunction(() => (window as unknown as { __riverLab?: Lab }).__riverLab?.ready === true, null, {
        timeout: 150_000
    });
    type Net = {
        net: {
            host(): Promise<void>;
            games(): { code: string }[];
            join(c: string): Promise<void>;
            connect(): Promise<void>;
            status(): { hosting: string | null; guest: { slot: number; received: number } | null };
        };
    };
    const call = (p: Page, src: string, arg?: unknown) =>
        p.evaluate(
            ([s2, a]) =>
                new Function('l', 'a', `return (${s2})(l, a)`)(
                    (window as unknown as { __riverLab: Net & Lab }).__riverLab,
                    a
                ),
            [src, arg] as const
        );
    // the host plays on from the quiet start's end
    await lab(page, (l) => l.seek(21));
    await lab(page, (l) => l.action('pause'));
    await Promise.all([call(page, '(l) => l.net.connect()'), call(guest, '(l) => l.net.connect()')]);
    await call(page, '(l) => l.net.host()');
    const code = ((await call(page, '(l) => l.net.status()')) as { hosting: string }).hosting;
    await guest.waitForFunction(
        (c) => (window as unknown as { __riverLab: Net }).__riverLab.net.games().some((g) => g.code === c),
        code,
        { timeout: 120_000 }
    );
    await call(guest, '(l, c) => l.net.join(c)', code);
    await guest.waitForFunction(
        () => ((window as unknown as { __riverLab: Net }).__riverLab.net.status().guest?.received ?? 0) > 5,
        null,
        { timeout: 120_000 }
    );
    // the guest's player presses a key: its sound may start (browser rules)
    await guest.keyboard.press('Shift');
    await guest.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.audio().started, null, {
        timeout: 10_000
    });
    const baseY = (await lab(guest, (l) => l.hazards())).planeY;
    // the host finishes the bridge
    await lab(page, (l) => {
        l.placeProp('beam-0', -1.105, 0.62, -2, Math.PI / 2);
        l.placeProp('beam-1', -0.895, 0.62, -2, Math.PI / 2);
    });
    // two game pages in software GL simulate only a couple of ticks a second: the host seeks ahead
    // (deterministic) past the siren, then plays on, sending its state to the guest
    const now = (await lab(page, (l) => l.hazards())).tick / 60;
    await page.evaluate((t) => {
        const l = (window as unknown as { __riverLab: Lab }).__riverLab;
        l.seek(t + 7);
        l.action('pause');
    }, now);
    await guest.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.hazards().flood >= 1,
        null,
        { timeout: 120_000 }
    );
    await expect(guest.locator('.toast')).toContainText('siren');
    // and on into the rising water
    const later = (await lab(page, (l) => l.hazards())).tick / 60;
    const seekY = await page.evaluate((t) => {
        const l = (window as unknown as { __riverLab: Lab }).__riverLab;
        l.seek(t + 10);
        l.action('pause');
        return l.hazards().waterY;
    }, later);
    expect(seekY).toBeGreaterThan(baseY + 0.02);
    // a seek steps the host's sim without sending a state (only its frames send them), so wait for
    // the guest's river to reach where the seek left the host's (still rising or at the peak), not
    // just for it to start rising on states from before the seek
    await guest.waitForFunction(
        (y) => (window as unknown as { __riverLab: Lab }).__riverLab.hazards().planeY > y - 0.01,
        seekY,
        { timeout: 300_000 }
    );
    const ga = await lab(guest, (l) => l.audio());
    expect(ga.recent).toContain('siren');
    // the guest's water follows the host's: pause the host (it sends a state after each step, so
    // none after this; `pause` toggles, so only if it is running), let the guest settle on the last
    // state and render it, then compare tightly
    await lab(page, (l) => {
        if (!l.paused()) l.action('pause');
    });
    const hh = await lab(page, (l) => l.hazards());
    const gap = async () => {
        const g = await lab(guest, (l) => l.hazards());
        const h = await lab(page, (l) => ({ ...l.hazards(), paused: l.paused() }));
        return {
            hostPaused: h.paused,
            hostTicks: h.tick - hh.tick,
            water: Math.round(Math.abs(g.waterY - h.waterY) * 1000) / 1000,
            plane: Math.round(Math.abs(g.planeY - g.waterY) * 1000) / 1000
        };
    };
    // (the numbers are in the failure message if it never settles)
    const settled = async () => {
        const g = await gap();
        return g.hostPaused && g.hostTicks === 0 && g.water <= 0.01 && g.plane <= 0.01 ? 'settled' : JSON.stringify(g);
    };
    await expect.poll(settled, { timeout: 120_000, intervals: [1000] }).toBe('settled');
    const final = await gap();
    expect(final.water).toBeLessThanOrEqual(0.01);
    expect(final.plane).toBeLessThanOrEqual(0.01);
    expect(problems).toEqual([]);
    expect(guestProblems).toEqual([]);
});

test('online co-op: a nail the host drives shows on the guest, as one nail head (#53)', async ({ page, context }) => {
    test.setTimeout(600_000);
    const query = '?level=yard&t=0.01&quality=low&net=local#cell100';
    const problems = await boot(page, query);
    const guest = await context.newPage();
    const guestProblems: string[] = [];
    guest.on('pageerror', (e) => guestProblems.push(e.message));
    await guest.goto(`/${query}`);
    await guest.waitForFunction(() => (window as unknown as { __riverLab?: Lab }).__riverLab?.ready === true, null, {
        timeout: 150_000
    });
    type Net = {
        net: {
            host(): Promise<void>;
            games(): { code: string }[];
            join(c: string): Promise<void>;
            connect(): Promise<void>;
            status(): { hosting: string | null; guests: number; guest: { slot: number; received: number } | null };
        };
    };
    const net = (p: Page, src: string, arg?: unknown) =>
        p.evaluate(
            ([s, a]) =>
                new Function('l', 'a', `return (${s})(l, a)`)((window as unknown as { __riverLab: Net }).__riverLab, a),
            [src, arg] as const
        );
    await lab(page, (l) => l.action('pause'));
    await Promise.all([net(page, '(l) => l.net.connect()'), net(guest, '(l) => l.net.connect()')]);
    await net(page, '(l) => l.net.host()');
    const code = ((await net(page, '(l) => l.net.status()')) as { hosting: string }).hosting;
    await guest.waitForFunction(
        (c) => (window as unknown as { __riverLab: Net }).__riverLab.net.games().some((g) => g.code === c),
        code,
        { timeout: 120_000 }
    );
    await net(guest, '(l, c) => l.net.join(c)', code);
    await guest.waitForFunction(
        () => ((window as unknown as { __riverLab: Net }).__riverLab.net.status().guest?.received ?? 0) > 5,
        null,
        { timeout: 120_000 }
    );
    // nothing nailed yet: the guest draws no nail head
    expect(await lab(guest, (l) => l.joints().drawn)).toBe(0);
    // on the host, as the hammer test: a beam on its edge in front of you, look down at it, F
    const p0 = await lab(page, (l) => l.player());
    await page.evaluate(
        ([x, y, z, eye]) => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab;
            l.teleport(x, z, 0);
            l.placeProp('beam-0', x, y + 0.3, z - 0.6, 0);
            l.look(0, -Math.atan2(eye - 0.2, 0.55));
        },
        [p0.x, p0.y, p0.z, p0.eyeHeight]
    );
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().nail === 1,
        null,
        {
            timeout: 60_000
        }
    );
    await page.keyboard.press('KeyF');
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.joints().nails === 1, null, {
        timeout: 30_000
    });
    // the guest, which runs no joints of its own, draws the host's nail: one nail head
    await guest.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.joints().drawn === 1,
        null,
        {
            timeout: 60_000
        }
    );
    expect(await lab(guest, (l) => l.joints().nails)).toBe(0);
    await guest.screenshot({ path: 'test-results/guest-nail.png' });
    expect(problems).toEqual([]);
    expect(guestProblems).toEqual([]);
});

test("online co-op in the Valley: the guest streams its own world and follows the host's stages", async ({
    page,
    context
}) => {
    test.setTimeout(600_000);
    const query = '?level=valley&t=0.01&quality=low&net=local#cell100';
    const problems = await boot(page, query);
    const call = (p: Page, src: string, arg?: unknown) =>
        p.evaluate(
            ([s, a]) =>
                new Function('l', 'a', `return (${s})(l, a)`)(
                    (window as unknown as { __riverLab: unknown }).__riverLab,
                    a
                ),
            [src, arg] as const
        );
    await lab(page, (l) => l.action('pause'));
    await call(page, '(l) => l.net.connect()');
    await call(page, '(l) => l.net.host()');
    const code = ((await call(page, '(l) => l.net.status()')) as { hosting: string }).hosting;
    // the host's sim completes stage 1 before the guest's page loads (two Valley pages streaming at
    // once in software GL leave the host only a few frames a second)
    await page.evaluate(() =>
        (window as unknown as { __riverLab: Lab }).__riverLab.placeProp(
            'bucket',
            -64 + (-4.8 - 3.4) / Math.SQRT2,
            1.2,
            62 + (-3.4 + 4.8) / Math.SQRT2
        )
    );
    await expect(page.locator('#hud-objective')).toContainText('2/7', { timeout: 180_000 });
    // a second device joins: its objective is the host's stage, and its near world is its own
    const guest = await context.newPage();
    const guestProblems: string[] = [];
    guest.on('pageerror', (e) => guestProblems.push(e.message));
    await guest.goto(`/${query}`);
    await guest.waitForFunction(() => (window as unknown as { __riverLab?: Lab }).__riverLab?.ready === true, null, {
        timeout: 150_000
    });
    await call(guest, '(l) => l.net.connect()');
    await guest.waitForFunction(
        (c) =>
            (window as unknown as { __riverLab: { net: { games(): { code: string }[] } } }).__riverLab.net
                .games()
                .some((g) => g.code === c),
        code,
        { timeout: 120_000 }
    );
    await call(guest, '(l, c) => l.net.join(c)', code);
    await guest.waitForFunction(
        () =>
            ((
                window as unknown as { __riverLab: { net: { status(): { guest: { received: number } | null } } } }
            ).__riverLab.net.status().guest?.received ?? 0) > 5,
        null,
        { timeout: 120_000 }
    );
    await expect(guest.locator('#hud-objective')).toContainText('2/7 Shallow Creek', { timeout: 60_000 });
    // both devices show the host's water (Epic 7: the volume travels in the host state, to 0.01 L):
    // the host's line has its litres, and the guest's whole line (bar and litres) is the host's
    const hostLitres = (Math.round((await lab(page, (l) => l.water())).volume * 100) / 100).toFixed(1);
    await expect(page.locator('#hud-water')).toContainText(`${hostLitres} L`);
    const hostLine = await page.locator('#hud-water').textContent();
    expect(hostLine).toMatch(/^Bucket [▮▯]{10} /);
    await expect(guest.locator('#hud-water')).toHaveText(hostLine!, { timeout: 30_000 });
    expect(await call(guest, '(l) => l.nearTiles()')).toBeGreaterThan(10);
    const gs = await guest.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.stats());
    expect(gs.voxel.rejected).toBe(0);
    expect(gs.voxel.maskRejected).toBe(0);
    await call(guest, '(l) => l.net.leave()');
    expect(problems).toEqual([]);
    expect(guestProblems).toEqual([]);
});

test('a first visit starts the tutorial: step-by-step objective, the Levels menu lists the rest', async ({ page }) => {
    const problems = await boot(page, '?t=0.01&quality=low#cell100');
    expect(await lab(page, (l) => (l as unknown as { level: string }).level)).toBe('tutorial');
    await expect(page.locator('#hud-objective')).toContainText('Step 1/8');
    const s = await lab(page, (l) => l.stats());
    expect(s.voxel.rejected).toBe(0);
    expect(s.voxel.maskRejected).toBe(0);
    await page.locator('.levels-chip').click();
    await expect(page.locator('.levels-panel')).toContainText('Timber Yard');
    await expect(page.locator('.levels-panel')).toContainText('Tutorial (playing)');
    expect(problems).toEqual([]);
});

test('the level designer opens on the starter level and places a box with a click', async ({ page }) => {
    const problems = await boot(page, '?level=custom&edit=1&quality=low#cell100');
    await expect(page.locator('.designer')).toContainText('Level designer');
    await page.locator('.designer-tools button', { hasText: 'Box' }).click();
    const box = (await page.locator('canvas').boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.6);
    const pieces = await lab(
        page,
        (l) => (l as unknown as { designer: { d: { pieces: unknown[] } } }).designer.d.pieces.length
    );
    expect(pieces).toBe(1);
    await expect(page.locator('.designer')).toContainText('not built yet');
    expect(problems).toEqual([]);
});

test('logging in the Timber Yard: chew a pine down, the voxel tree becomes a stump and a log; the sawmill lever sets beams', async ({
    page
}) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low#cell100');
    await lab(page, (l) => l.action('pause'));
    expect((await lab(page, (l) => l.wood())).trees.length).toBe(6);
    // stand west of tree 2 (13.1, 7.3), looking at its trunk
    await lab(page, (l) => {
        l.teleport(12.1, 7.3, -Math.PI / 2);
        l.look(-Math.PI / 2, -0.75);
    });
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().target === 'tree-2',
        null,
        { timeout: 60_000 }
    );
    await page.screenshot({ path: 'test-results/logging-standing.png' });
    // a bite at a time: a bite takes 0.3 s of game time and presses in between are swallowed (the
    // software renderer runs the game slower than real time), so press again until it lands
    const tree2 = () => lab(page, (l) => l.wood().trees[2]);
    for (let n = 1; n <= 10 && (await tree2()).phase === 'standing'; n++) {
        for (let tries = 0; tries < 30; tries++) {
            await lab(page, (l) => l.input({ grab: true }));
            await page.waitForTimeout(500);
            const w = await tree2();
            if (w.phase === 'down' || w.cut >= n / 10 - 1e-6) break;
        }
    }
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.wood().trees[2].phase === 'down',
        null,
        { timeout: 60_000 }
    );
    // the felled log lies east; the static tree has gone from the voxel world, a stump stays (the
    // worker side is unit tested: tests/unit/forestry.test.ts; here, look at the screenshot)
    await ticks(page, 240);
    await lab(page, (l) => l.look(-Math.PI / 2 + 0.3, -0.45));
    await ticks(page, 90);
    await page.screenshot({ path: 'test-results/logging-felled.png' });
    // a grab press that landed after the fall picks the log up (on a slow software renderer the
    // presses queue up), and full hands never aim at the lever: let go first
    for (let tries = 0; tries < 20 && (await lab(page, (l) => l.interaction().holding)) !== null; tries++) {
        await lab(page, (l) => l.input({ grab: true }));
        await page.waitForTimeout(500);
    }
    expect(await lab(page, (l) => l.interaction().holding)).toBeNull();
    // the sawmill's lever: walk up to the near post and grab it to set the saw to beams
    await lab(page, (l) => {
        // the lever is on the near (north) post: stand north of it, facing south (+z)
        l.teleport(4.8, 7.6, Math.PI);
        l.look(Math.PI, -0.2);
    });
    // look down until the view is on the lever (where depends on the body's eye height). The sim
    // reads the look when it steps, so wait for it to step at each pitch: on a slow software
    // renderer a fixed wait can sweep past the lever before the sim ever looks there
    const sweep: string[] = [];
    for (let p = -0.2; p > -1.0; p -= 0.04) {
        const t0 = await page.evaluate((pitch) => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab;
            l.look(Math.PI, pitch);
            return l.hazards().tick;
        }, p);
        await page.waitForFunction(
            (t) => (window as unknown as { __riverLab: Lab }).__riverLab.hazards().tick >= t + 2,
            t0,
            { timeout: 30_000 }
        );
        const seen = await lab(page, (l) => {
            const pl = l.player();
            const it = l.interaction();
            return `pitch ${pl.pitch.toFixed(2)} at (${pl.x.toFixed(2)}, ${pl.y.toFixed(2)}, ${pl.z.toFixed(2)}): target ${it.target}, holding ${it.holding}`;
        });
        sweep.push(seen);
        if (seen.includes('target sawmill')) break;
    }
    // if the sweep missed, the failure says what the player saw at each pitch
    expect(sweep.at(-1), sweep.join('\n')).toContain('target sawmill');
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().target === 'sawmill',
        null,
        { timeout: 60_000 }
    );
    await page.screenshot({ path: 'test-results/logging-sawmill.png' });
    for (let tries = 0; tries < 20 && (await lab(page, (l) => l.wood().sawmill?.mode)) !== 'beam'; tries++) {
        await lab(page, (l) => l.input({ grab: true }));
        await page.waitForTimeout(500);
    }
    expect((await lab(page, (l) => l.wood())).sawmill?.mode).toBe('beam');
    expect(problems).toEqual([]);
});

/** Waits until a prop has moved under 5 mm over 30 sim ticks (it has come to rest; wind may nudge it). */
async function atRest(page: Page, name: string): Promise<void> {
    for (let k = 0; k < 20; k++) {
        const a = (await lab(page, (l) => l.entities()))[name];
        await ticks(page, 30);
        const b = (await lab(page, (l) => l.entities()))[name];
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.005) return;
    }
    throw new Error(`${name} never came to rest`);
}

/**
 * Walks by holding a key (a real key press) and lets go of it on the very sim step after which
 * `until(player, arg)` holds: the page's step hook sends the key-up there, so the next step already
 * has the key released (the fast clock runs many steps a frame; a per-frame check would overshoot).
 */
async function walkUntil<A>(
    page: Page,
    key: string,
    until: (p: { x: number; y: number; z: number }, arg: A) => boolean,
    arg: A
): Promise<void> {
    type Hooked = Lab & { afterStep(fn: (() => void) | null): void };
    await page.evaluate(
        ([src, code, a]) => {
            const w = window as unknown as { __riverLab: Hooked; __walkDone?: number };
            const l = w.__riverLab;
            const test = new Function('p', 'a', `return (${src})(p, a)`) as (p: unknown, a: unknown) => boolean;
            delete w.__walkDone;
            l.afterStep(() => {
                if (!test(l.player(), a)) return;
                window.dispatchEvent(new KeyboardEvent('keyup', { code: code as string }));
                l.afterStep(null);
                w.__walkDone = l.hazards().tick;
            });
        },
        [until.toString(), key, arg] as const
    );
    await page.keyboard.down(key);
    await page.waitForFunction(() => (window as unknown as { __walkDone?: number }).__walkDone !== undefined, null, {
        timeout: 120_000
    });
    await page.keyboard.up(key);
}

test('the tutorial: the 3.8 m long plank, grabbed by its near end and let go a step before the ditch, spans it bank to bank, and you walk over', async ({
    page
}) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=tutorial&t=0.01&quality=low#cell100');
    await lab(page, (l) => l.action('pause'));
    // the ditch's lips (tutorial.ts: a 1.8 m ditch along z = -10, its banks dropping over 0.25 m)
    const LIP_NEAR = -8.85;
    const LIP_FAR = -11.15;
    const HALF = 1.9;
    const pk = (await lab(page, (l) => l.entities()))['long-plank'];
    // stand 0.4 m off the plank's near end (it lies along the lane, pointing across the ditch), look
    // at it near that end and take it
    await page.evaluate(
        ([x, y, z, half]) => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab;
            l.teleport(x, z + half + 0.4, 0);
            const p = l.player();
            l.look(0, -Math.atan2(p.y + p.eyeHeight - (y + 0.05), 0.6));
        },
        [pk.x, pk.y, pk.z, HALF]
    );
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().target === 'long-plank',
        null,
        { timeout: 60_000 }
    );
    await lab(page, (l) => l.input({ grab: true }));
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().holding === 'long-plank',
        null,
        { timeout: 30_000 }
    );
    // walk it toward the ditch (W) and stop a step before the edge: toes about 0.7 m short
    await walkUntil(page, 'KeyW', (p, stop) => p.z <= stop, LIP_NEAR + 0.7 + 0.3);
    await ticks(page, 20);
    const toes = (await lab(page, (l) => l.player())).z - 0.3 - LIP_NEAR;
    expect(toes).toBeGreaterThan(0.4);
    expect(toes).toBeLessThan(1.0);
    await lab(page, (l) => l.input({ grab: true }));
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().holding === null,
        null,
        { timeout: 30_000 }
    );
    await atRest(page, 'long-plank');
    // it lies flat on both banks, 0.3 m or more past each lip: its two ends from its long axis
    const laid = (await lab(page, (l) => l.entities()))['long-plank'];
    const ends = [1, -1].map((k) => ({ y: laid.y + k * HALF * laid.axis.y, z: laid.z + k * HALF * laid.axis.z }));
    const near = Math.max(...ends.map((e) => e.z));
    const far = Math.min(...ends.map((e) => e.z));
    expect(near - LIP_NEAR).toBeGreaterThan(0.3);
    expect(LIP_FAR - far).toBeGreaterThan(0.3);
    // level (both ends at the same height) and along the lane, across the ditch
    expect(Math.abs(laid.axis.y)).toBeLessThan(0.03);
    expect(Math.abs(laid.axis.z)).toBeGreaterThan(0.99);
    expect(Math.abs(laid.y - pk.y)).toBeLessThan(0.03);
    // a picture of it across the ditch, over your shoulder (C) from where you let go
    await page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.look(0, -0.45));
    await page.keyboard.press('KeyC');
    await ticks(page, 10);
    await idleFrames(page);
    await page.screenshot({ path: 'test-results/tutorial-plank-span.png' });
    await page.keyboard.press('KeyC');
    // walk over it (W): it lies straight ahead
    await page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.look(0, 0));
    await walkUntil(page, 'KeyW', (p, far) => p.z < far - 1, LIP_FAR);
    expect(await lab(page, (l) => l.progress().falls)).toBe(0);
    expect(problems).toEqual([]);
});

/** A few rendered frames (the screenshot shows the view after the last look). */
async function idleFrames(page: Page): Promise<void> {
    await page.evaluate(
        () =>
            new Promise<void>((done) => {
                let n = 0;
                const f = () => (++n >= 5 ? done() : requestAnimationFrame(f));
                requestAnimationFrame(f);
            })
    );
}

test('the falling tree in the Timber Yard: a bite with the ute by the stand, and the pine leans over towards it', async ({
    page
}) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low#cell100');
    // past the quiet start, with the ute parked east of tree 1 (16.0, 4.5)
    await lab(page, (l) => {
        l.placeUte(20.5, 4.5, 0);
        // the software renderer runs slower than real time: step the sim past the quiet start,
        // then let it run on (seek pauses it)
        l.seek(21);
        l.action('pause');
    });
    expect(await lab(page, (l) => l.paused())).toBe(false);
    // chew it from the west, the far side from the ute
    await lab(page, (l) => {
        // (forward is (-sin yaw, -cos yaw): facing +x)
        l.teleport(14.9, 4.5, -Math.PI / 2);
        l.look(-Math.PI / 2, -0.75);
    });
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().target === 'tree-1',
        null,
        { timeout: 60_000 }
    );
    const cells0 = (await lab(page, (l) => l.stats())).dynamicCells;
    // (held still as soon as the crack is seen, to look at it)
    let crack = await lab(page, (l) => l.hazards());
    for (let tries = 0; tries < 30 && crack.tree === 0; tries++) {
        await lab(page, (l) => l.input({ grab: true }));
        await page.waitForTimeout(500);
        crack = await lab(page, (l) => {
            const h = l.hazards();
            if (h.tree === 1) l.action('pause');
            return h;
        });
    }
    expect(crack.tree).toBe(1);
    expect(await lab(page, (l) => l.paused())).toBe(true);
    await lab(page, (l) => {
        // south-east of it, outside its crown, looking at it diagonally (forward is
        // (-sin yaw, -cos yaw)): the lean towards the ute (east) tips it to the left
        l.teleport(20.0, 1.5, Math.atan2(4, -3));
        l.look(Math.atan2(4, -3), 0.3);
    });
    await idle(page);
    await page.screenshot({ path: 'test-results/falling-tree-crack.png' });
    // the tell: the static tree is gone and the marker draws it, leaning further over time. Step the
    // simulation (deterministic) to 5 s into the 7 s tell and hold it there to look at it
    const lean0 = (await lab(page, (l) => l.wood())).trees[1];
    await page.evaluate(
        (t) => (window as unknown as { __riverLab: Lab }).__riverLab.seek(t),
        (crack.treeSince + 5 * 60) / 60
    );
    expect(await lab(page, (l) => l.hazards().tree)).toBe(1);
    await idle(page);
    await page.screenshot({ path: 'test-results/falling-tree-leaning.png' });
    const lean1 = (await lab(page, (l) => l.wood())).trees[1];
    // the lean, in the browser: most of the way into it, and tilted towards the ute (east, +x)
    // well past the tree's own lean (none for tree 1)
    expect(lean1.phase).toBe('standing');
    expect(lean1.lean).toBeGreaterThan(0.6);
    expect(lean1.lean).toBeGreaterThan(lean0.lean);
    expect(lean1.tiltX).toBeGreaterThan(0.1);
    expect(Math.abs(lean1.tiltZ)).toBeLessThan(0.02);
    // the static tree is gone from every worker lane (its marker draws it), its trunk cell empty
    // (lanes that draw no stand, such as a far lattice, list none)
    const lanes = (
        await page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.standStatic())
    ).filter((l) => l.length > 0);
    expect(lanes.length).toBeGreaterThan(0);
    for (const stand of lanes) {
        expect(stand[1]).toEqual({ drawn: 'none', trunk: 0 });
        // a neighbour still stands in the static layer
        expect(stand[3].drawn).toBe('standing');
        expect(stand[3].trunk).not.toBe(0);
    }
    const cells1 = (await lab(page, (l) => l.stats())).dynamicCells;
    // a whole tree's worth of moving cells (at 10 cm: its trunk and four needle tiers)
    expect(cells1 - cells0).toBeGreaterThan(1000);
    expect(problems).toEqual([]);
});

test('the road closure in the Valley: the sign swings to closed, a barrier stands across the forest road', async ({
    page
}) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=valley&t=0.01&quality=low#cell100');
    // past the quiet start (seek steps the sim by ticks, then let it run on)
    await lab(page, (l) => {
        l.seek(21);
        l.action('pause');
    });
    // step onto the creek crossing, in the tell's window (route u = 0: world -64, 62)
    await lab(page, (l) => l.teleport(-64, 62, 0));
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.hazards().closure >= 1,
        null,
        { timeout: 120_000 }
    );
    // let the sign swing over (1.2 s of sim), then look at it from the road short of the junction
    // (straight on, 4 m short of it, route u = 5: world -58.4, 60.6), and at the barrier from 6 m short
    // of it (u = 16: world -51.4, 52.0); forward is (-sin yaw, -cos yaw)
    await lab(page, (l) => {
        l.seek(l.hazards().tick / 60 + 1.5);
        // run on (seek pauses): the camera follows the snapshots
        l.action('pause');
    });
    for (const [x, z, yaw, file] of [
        [-58.35, 60.58, Math.atan2(-1, 1), 'road-closure-sign'],
        [-51.37, 52.0, -0.872, 'road-closure-barrier']
    ] as const) {
        await page.evaluate(
            ([px, pz, py]) => {
                const l = (window as unknown as { __riverLab: Lab }).__riverLab;
                l.teleport(px, pz, py);
                l.look(py, -0.08);
            },
            [x, z, yaw] as const
        );
        const t0 = await lab(page, (l) => l.hazards().tick);
        await page.waitForFunction(
            (t) => (window as unknown as { __riverLab: Lab }).__riverLab.hazards().tick > t + 6,
            t0,
            { timeout: 120_000 }
        );
        // (the streamed world keeps building while the sim runs: give it a moment)
        await page.waitForTimeout(4000);
        await page.screenshot({ path: `test-results/${file}.png` });
    }
    expect(await lab(page, (l) => l.hazards().closureSign)).toBeCloseTo(1, 2);
    const e = await lab(page, (l) => l.entities());
    expect(e['barrier'].visible).toBe(true);
    expect(e['closure-sign'].visible).toBe(true);
    expect(problems).toEqual([]);
});

// ---------------------------------------------------------------------------- Voxels: Off (#24)

type VoxLab = Lab & {
    voxels(): {
        on: boolean;
        smoothLoaded: boolean;
        smooth: { meshes: number; objectParts: number };
        voxelRoots: number;
        particles: number;
        particleMaterials: Record<string, number>;
    };
    setVoxels(on: boolean): Promise<void>;
    smoothParts(name: string): number;
    smoothPart(name: string, part: number): { shown: boolean; triangles: number; minY: number; maxY: number } | null;
    smoothStand(n: number): { tree: boolean; stump: boolean };
    smoothCoverage(): {
        static: { units: number; triangles: number };
        objects: number;
        missing: string[];
        misplaced: string[];
        particles: number;
        particleTriangles: number;
        particleSource: number;
    };
    setBucketLitres(litres: number): void;
    failNextSmoothBuild(): void;
};
const vox = <T>(page: Page, fn: (l: VoxLab) => T) => lab(page, fn as unknown as (l: Lab) => T);

/**
 * With Voxels: Off, the smooth world is all there: ground and scenery as static units with
 * triangles, a part shown for every object the sim shows (stand trees are static units; your own
 * avatar is hidden in first person), and the scene's particles drawn. Waits until every object
 * has a snapshot to be drawn from.
 */
async function expectSmoothWorld(page: Page, minStaticTriangles: number, particles: boolean): Promise<void> {
    await page
        .waitForFunction(
            () => (window as unknown as { __riverLab: VoxLab }).__riverLab.smoothCoverage().missing.length === 0,
            null,
            { timeout: 60_000 }
        )
        .catch(() => undefined);
    const c = await vox(page, (l) => l.smoothCoverage());
    console.log(`smooth coverage: ${JSON.stringify(c)}`);
    expect(c.static.units).toBeGreaterThan(0);
    expect(c.static.triangles).toBeGreaterThan(minStaticTriangles);
    expect(c.objects).toBeGreaterThan(0);
    expect(c.missing).toEqual([]);
    // and every part shown is where the sim has its object
    expect(c.misplaced).toEqual([]);
    if (particles) {
        // the scene makes particles (leaves on the wind), and they are drawn
        await page.waitForFunction(
            () => (window as unknown as { __riverLab: VoxLab }).__riverLab.smoothCoverage().particleSource > 0,
            null,
            { timeout: 60_000 }
        );
        await page.waitForFunction(
            () => {
                const k = (window as unknown as { __riverLab: VoxLab }).__riverLab.smoothCoverage();
                // every one drawn: a cube (12 triangles) each
                return (
                    k.particleSource > 0 &&
                    k.particles === k.particleSource &&
                    k.particleTriangles === 12 * k.particleSource
                );
            },
            null,
            { timeout: 60_000 }
        );
    }
}

test('Voxels: Off switches the yard to plain smooth meshes live, and back', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=4&view=orbit&noui');
    const on0 = await vox(page, (l) => l.voxels());
    expect(on0.on).toBe(true);
    expect(on0.voxelRoots).toBeGreaterThan(0);
    await page.screenshot({ path: 'test-results/voxels-on-yard.png' });
    await page.evaluate(() => (window as unknown as { __riverLab: VoxLab }).__riverLab.setVoxels(false));
    await page.waitForTimeout(1500);
    const off = await vox(page, (l) => l.voxels());
    // the voxel lattices are gone, smooth ground, scenery and objects are drawn instead
    expect(off.on).toBe(false);
    expect(off.voxelRoots).toBe(0);
    expect(off.smoothLoaded).toBe(true);
    expect(off.smooth.meshes).toBeGreaterThan(20);
    expect(off.smooth.objectParts).toBeGreaterThan(20);
    expect((await lab(page, (l) => l.stats())).drawCalls as number).toBeGreaterThan(0);
    await expectSmoothWorld(page, 1000, true);
    await page.screenshot({ path: 'test-results/voxels-off-yard.png' });
    // and back: the lattices again, no smooth meshes drawn
    await page.evaluate(() => (window as unknown as { __riverLab: VoxLab }).__riverLab.setVoxels(true));
    await idle(page);
    const on1 = await vox(page, (l) => l.voxels());
    expect(on1.on).toBe(true);
    expect(on1.voxelRoots).toBe(on0.voxelRoots);
    expect(on1.smooth.meshes).toBe(0);
    const g = await page.evaluate(() => (window as unknown as { __riverLab: Lab }).__riverLab.verifyGrid());
    expect(g.misaligned).toBe(0);
    expect(problems).toEqual([]);
});

for (const level of ['lab', 'valley'] as const)
    test(`Voxels: Off in the ${level === 'lab' ? 'River Lab' : 'Valley'}: smooth meshes, no console errors`, async ({
        page
    }) => {
        test.setTimeout(300_000);
        const problems = await boot(page, `?level=${level}&t=0.01&quality=low&voxels=off#cell100`);
        await page.waitForFunction(
            () => (window as unknown as { __riverLab: VoxLab }).__riverLab.voxels().smoothLoaded,
            null,
            { timeout: 180_000 }
        );
        await lab(page, (l) => l.action('pause'));
        await page.waitForTimeout(3000);
        const v = await vox(page, (l) => l.voxels());
        expect(v.on).toBe(false);
        expect(v.voxelRoots).toBe(0);
        expect(v.smooth.meshes).toBeGreaterThan(20);
        // the Valley's wind carries leaves from the start; the River Lab makes none until something lands
        await expectSmoothWorld(page, 1000, level === 'valley');
        expect(problems).toEqual([]);
    });

test("Voxels: Off: the bucket's water is drawn, and its surface rises with the litres", async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low&voxels=off#cell100');
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: VoxLab }).__riverLab.voxels().smoothLoaded,
        null,
        { timeout: 180_000 }
    );
    if (await lab(page, (l) => l.paused())) await lab(page, (l) => l.action('pause')); // resume
    // the water's surface above the bucket's bottom for its litres (src/assets/props.ts)
    const level = (litres: number) => 0.02 + litres / (Math.PI * 0.13 * 0.13 * 1000);
    const water = async (litres: number) => {
        await page.evaluate((v) => (window as unknown as { __riverLab: VoxLab }).__riverLab.setBucketLitres(v), litres);
        await ticks(page, 20);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const bucket = (await lab(page, (l) => l.entities())).bucket;
        const part = await vox(page, (l) => l.smoothPart('bucket', 1));
        return { bucket, part: part! };
    };
    const full = await water(10);
    const some = await water(4);
    console.log(`bucket water: ${JSON.stringify({ full, some })}`);
    for (const [w, litres] of [
        [full, 10],
        [some, 4]
    ] as const) {
        // drawn, with triangles, its surface where the litres put it (the bucket stands upright)
        expect(w.part.shown, `${litres} L`).toBe(true);
        expect(w.part.triangles, `${litres} L`).toBeGreaterThan(50);
        expect(w.part.maxY - w.bucket.y, `${litres} L`).toBeCloseTo(level(litres), 2);
    }
    expect(full.part.maxY - some.part.maxY).toBeCloseTo(level(10) - level(4), 2);
    // and an empty bucket shows no water
    const none = await water(0);
    expect(none.part.shown).toBe(false);
    expect(problems).toEqual([]);
});

test('Voxels: Off: a smooth build that fails logs it and keeps the voxels on screen', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low&noui#cell100');
    await page.evaluate(async () => {
        const l = (window as unknown as { __riverLab: VoxLab }).__riverLab;
        l.failNextSmoothBuild();
        await l.setVoxels(false);
    });
    const v = await vox(page, (l) => l.voxels());
    // the voxel lattices are back, the smooth world is not loaded, and the setting is On again
    expect(v.on).toBe(true);
    expect(v.voxelRoots).toBeGreaterThan(0);
    expect(v.smoothLoaded).toBe(false);
    // (saved settings keep only what differs from the defaults, so Off would be stored as false)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('uncivil.settings') ?? '{}').voxels ?? true)).toBe(
        true
    );
    await idle(page);
    expect((await lab(page, (l) => l.stats())).triangles as number).toBeGreaterThan(10_000);
    // the failure is logged once, and nothing else went wrong
    expect(problems.filter((p) => !p.includes('Voxels: Off could not build the smooth meshes'))).toEqual([]);
    expect(problems.filter((p) => p.includes('Voxels: Off could not build the smooth meshes')).length).toBe(1);
});

test('Voxels: Off: the falling tree leans as a smooth tree and still sheds its needles', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await boot(page, '?level=yard&t=0.01&quality=low&voxels=off#cell100');
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: VoxLab }).__riverLab.voxels().smoothLoaded,
        null,
        {
            timeout: 180_000
        }
    );
    expect(await vox(page, (l) => l.smoothStand(1))).toEqual({ tree: true, stump: false });
    // as the voxel test: the ute east of tree 1, a bite from the west
    await lab(page, (l) => {
        l.placeUte(20.5, 4.5, 0);
        l.seek(21);
        l.action('pause');
    });
    await lab(page, (l) => {
        l.teleport(14.9, 4.5, -Math.PI / 2);
        l.look(-Math.PI / 2, -0.75);
    });
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.interaction().target === 'tree-1',
        null,
        { timeout: 60_000 }
    );
    for (let tries = 0; tries < 30 && (await lab(page, (l) => l.hazards().tree)) === 0; tries++) {
        await lab(page, (l) => l.input({ grab: true }));
        await page.waitForTimeout(500);
    }
    expect(await lab(page, (l) => l.hazards().tree)).toBe(1);
    await lab(page, (l) => {
        l.teleport(20.0, 1.5, Math.atan2(4, -3));
        l.look(Math.atan2(4, -3), 0.3);
    });
    // the tell, read from the same channels: the static tree is hidden, the marker draws it leaning,
    // and its needles fall as particles
    let needles = 0;
    let drawn = { particles: 0, particleTriangles: 0 };
    for (let i = 0; i < 40 && needles === 0; i++) {
        await page.waitForTimeout(250);
        const m = await vox(page, (l) => ({ materials: l.voxels().particleMaterials, coverage: l.smoothCoverage() }));
        needles = (m.materials['pine-needle'] ?? 0) + (m.materials['pine-needle-light'] ?? 0);
        drawn = m.coverage;
    }
    expect(needles).toBeGreaterThan(0);
    // in the same frame, every particle is drawn: a cube (12 triangles) each, needles among them
    expect(drawn.particles).toBeGreaterThanOrEqual(needles);
    expect(drawn.particleTriangles).toBe(12 * drawn.particles);
    expect(await vox(page, (l) => l.smoothStand(1))).toEqual({ tree: false, stump: false });
    expect(await vox(page, (l) => l.smoothParts('tree-1'))).toBeGreaterThan(3);
    await page.screenshot({ path: 'test-results/voxels-off-falling-tree.png' });
    expect(problems).toEqual([]);
});

for (const [hostVoxels, guestVoxels] of [
    ['on', 'off'],
    ['off', 'on']
] as const)
    test(`Voxels: a host with voxels ${hostVoxels} and a guest with them ${guestVoxels} play together`, async ({
        page,
        context
    }) => {
        test.setTimeout(600_000);
        const query = (v: string) => `?level=yard&t=0.01&quality=low&net=local&voxels=${v}#cell100`;
        const problems = await boot(page, query(hostVoxels));
        const guest = await context.newPage();
        const guestProblems: string[] = [];
        guest.on('pageerror', (e) => guestProblems.push(e.message));
        guest.on('console', (m) => {
            if (m.type() === 'error' && !IGNORED.some((r) => r.test(m.text()))) guestProblems.push(m.text());
        });
        await guest.goto(`/${query(guestVoxels)}`);
        await guest.waitForFunction(
            () => (window as unknown as { __riverLab?: Lab }).__riverLab?.ready === true,
            null,
            {
                timeout: 150_000
            }
        );
        type Net = {
            net: {
                host(): Promise<void>;
                games(): { code: string }[];
                join(c: string): Promise<void>;
                connect(): Promise<void>;
                status(): { hosting: string | null; guests: number; guest: { slot: number; received: number } | null };
            };
        };
        const net = (p: Page, src: string, arg?: unknown) =>
            p.evaluate(
                ([s, a]) =>
                    new Function('l', 'a', `return (${s})(l, a)`)(
                        (window as unknown as { __riverLab: Net }).__riverLab,
                        a
                    ),
                [src, arg] as const
            );
        await lab(page, (l) => l.action('pause'));
        await Promise.all([net(page, '(l) => l.net.connect()'), net(guest, '(l) => l.net.connect()')]);
        await net(page, '(l) => l.net.host()');
        const code = ((await net(page, '(l) => l.net.status()')) as { hosting: string }).hosting;
        await guest.waitForFunction(
            (c) => (window as unknown as { __riverLab: Net }).__riverLab.net.games().some((g) => g.code === c),
            code,
            { timeout: 120_000 }
        );
        await net(guest, '(l, c) => l.net.join(c)', code);
        await guest.waitForFunction(
            () => ((window as unknown as { __riverLab: Net }).__riverLab.net.status().guest?.received ?? 0) > 5,
            null,
            { timeout: 120_000 }
        );
        expect(((await net(page, '(l) => l.net.status()')) as { guests: number }).guests).toBe(1);
        // each draws its own way
        const hv = await vox(page, (l) => l.voxels());
        const gv = await vox(guest, (l) => l.voxels());
        expect(hv.on).toBe(hostVoxels === 'on');
        expect(gv.on).toBe(guestVoxels === 'on');
        await guest.waitForTimeout(3000);
        // the side with voxels off draws the whole world, both players' objects included
        await expectSmoothWorld(hostVoxels === 'off' ? page : guest, 1000, true);
        expect(problems).toEqual([]);
        expect(guestProblems).toEqual([]);
    });
