/**
 * The celebration at the goal (#105b, "Big celebration"), in the browser: the orbit shot, the
 * petals and the stats card, skipping, playing again and choosing a level, reduced motion, split
 * screen, online (the guest plays it with the host), the grid in every view during the orbit, and
 * what it costs on software GL. The goal is reached by a debug hook here; the whole Valley played
 * by input, ending in it, is #105a part 2 (a later PR).
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

type Pt = { x: number; y: number; z: number };
type Phase = { s: number; orbit: boolean; particles: number; card: boolean; skippable: boolean };
type Summary = { ticks: number; falls: number; stages: number; credits: { played: boolean }[] };
type Lab = {
    ready: boolean;
    action(id: string): void;
    paused(): boolean;
    setPlayers(n: number): void;
    teleport(x: number, z: number, yaw?: number, slot?: number): void;
    teleportView(v: number, x: number, z: number, yaw?: number): void;
    reachGoal(): void;
    progress(): { step: number; goalReached: boolean };
    player(): { x: number; y: number; z: number; grounded: boolean };
    setVoxels(on: boolean): Promise<void>;
    smoothParts(name: string): number;
    celebration(): {
        since: number | null;
        skipped: boolean;
        card: boolean;
        orbiting: boolean;
        firstPersonSlot: number;
        particles: number;
        phase: Phase | null;
        summary: Summary | null;
        focus: Pt;
        cameras: Pt[];
    };
    nearBuiltAt(x: number, z: number, half?: number): boolean;
    verifyGrid(): Promise<{ vertices: number; misaligned: number }>;
    stats(): { frameMsAvg: number; frameMsP95: number; drawCalls: number };
    net: {
        host(): Promise<void>;
        games(): { code: string }[];
        join(c: string): Promise<void>;
        connect(): Promise<void>;
        status(): { hosting: string | null; guest: { received: number } | null };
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
        timeout: 150_000
    });
    return problems;
}

const lab = <T>(page: Page, fn: (l: Lab) => T) =>
    page.evaluate(
        (src) => new Function('l', `return (${src})(l)`)((window as unknown as { __riverLab: Lab }).__riverLab),
        fn.toString()
    ) as Promise<T>;

/** Plays live (pages opened with ?t= start paused). */
async function play(page: Page): Promise<void> {
    if (await lab(page, (l) => l.paused())) await lab(page, (l) => l.action('pause'));
}

const since = (page: Page) => lab(page, (l) => l.celebration().since ?? -1);
const untilSince = (page: Page, s: number) =>
    page.waitForFunction(
        (t) => ((window as unknown as { __riverLab: Lab }).__riverLab.celebration().since ?? -1) >= t * 60,
        s,
        { timeout: 120_000 }
    );

/** Samples the page's frame time and draw calls for `ms` (every 250 ms): the mean, the worst p95 and the most draw calls. */
async function sample(page: Page, ms: number): Promise<{ avg: number; p95: number; draws: number }> {
    const rows: { frameMsAvg: number; frameMsP95: number; drawCalls: number }[] = [];
    const end = Date.now() + ms;
    while (Date.now() < end) {
        rows.push(await lab(page, (l) => l.stats()));
        await page.waitForTimeout(250);
    }
    return {
        avg: rows.reduce((a, r) => a + r.frameMsAvg, 0) / rows.length,
        p95: Math.max(...rows.map((r) => r.frameMsP95)),
        draws: Math.max(...rows.map((r) => r.drawCalls))
    };
}

const YARD = '?level=yard&t=0.01&quality=low#cell100';

/** How far the player rises and moves (m) over the next `ms`, sampled every 50 ms. */
async function motion(page: Page, ms: number): Promise<{ rise: number; moved: number }> {
    const p0 = await lab(page, (l) => l.player());
    let rise = 0;
    let moved = 0;
    const end = Date.now() + ms;
    while (Date.now() < end) {
        const p = await lab(page, (l) => l.player());
        rise = Math.max(rise, p.y - p0.y);
        moved = Math.max(moved, Math.hypot(p.x - p0.x, p.z - p0.z));
        await page.waitForTimeout(50);
    }
    return { rise, moved };
}

test('in the yard: petals at the goal, the orbit, the card with the run on it, the first button focused; Keep exploring closes it', async ({
    page
}) => {
    test.setTimeout(300_000);
    const problems = await boot(page, YARD);
    await play(page);
    expect(await lab(page, (l) => l.celebration().since)).toBeNull();
    await lab(page, (l) => l.reachGoal());
    // the burst
    await page.waitForFunction(() => (window as unknown as { __riverLab: Lab }).__riverLab.celebration().particles > 0);
    let most = 0;
    let orbitSeen = 0;
    const focus = await lab(page, (l) => l.celebration().focus);
    while ((await since(page)) < 3 * 60) {
        const c = await lab(page, (l) => l.celebration());
        most = Math.max(most, c.particles);
        if (c.phase?.orbit && c.phase.s > 1.6) {
            const cam = c.cameras[0];
            orbitSeen = Math.max(orbitSeen, Math.hypot(cam.x - focus.x, cam.z - focus.z));
        }
        await page.waitForTimeout(100);
    }
    expect(most, 'celebration particles').toBeGreaterThan(20);
    expect(most, 'at most 200').toBeLessThanOrEqual(200);
    expect(orbitSeen, 'the camera orbits about 6.5 m out').toBeGreaterThan(5.5);
    expect(orbitSeen).toBeLessThan(7.5);
    // the card
    const card = page.locator('.victory');
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.locator('h2')).toHaveText(/You made it|The flower drank/);
    await expect(card.locator('.victory-team')).toContainText('Time');
    await expect(card.locator('.victory-team')).toContainText('Falls');
    await expect(card.locator('.victory-credits li')).toHaveText([/^P1 /]);
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent)).toBe(
        'Keep exploring'
    );
    // the arrow keys move between the buttons; Esc closes it and it stays closed
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent)).toBe('Play again');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await page.waitForTimeout(1000);
    await expect(card).toHaveCount(0);
    expect(problems).toEqual([]);
});

test('a key after the first second skips straight to the card; Play again restarts the level', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await boot(page, YARD);
    await play(page);
    await lab(page, (l) => l.reachGoal());
    await untilSince(page, 1.2);
    // Space, the jump key: it skips, and only skips
    await page.keyboard.press('Space');
    const skipMotion = await motion(page, 800);
    expect(skipMotion.rise, 'the skip press did not jump').toBeLessThan(0.05);
    await expect(page.locator('.victory')).toBeVisible({ timeout: 2_000 });
    const c = await lab(page, (l) => l.celebration());
    expect(c.skipped).toBe(true);
    expect(c.since!, 'before the card would have come').toBeLessThan(3 * 60);
    await page.waitForTimeout(300);
    expect(await lab(page, (l) => l.celebration().particles), 'the petals went with the skip').toBe(0);
    await page.locator('.victory button', { hasText: 'Play again' }).click();
    await expect(page.locator('.victory')).toHaveCount(0);
    await page.waitForFunction(() => {
        const l = (window as unknown as { __riverLab: Lab }).__riverLab;
        return !l.progress().goalReached && l.celebration().since === null && l.celebration().summary === null;
    });
    expect(problems).toEqual([]);
});

test('Choose level opens the level choice', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await boot(page, YARD);
    await play(page);
    await lab(page, (l) => l.reachGoal());
    await untilSince(page, 1.2);
    await page.keyboard.press('KeyX');
    await page.locator('.victory button', { hasText: 'Choose level' }).click();
    await expect(page.locator('.levels-panel')).toBeVisible();
    // the card does not come back over the level choice
    await page.waitForTimeout(2000);
    await expect(page.locator('.victory'), 'the card stays closed').toHaveCount(0);
    await expect(page.locator('.levels-panel')).toBeVisible();
    expect(problems).toEqual([]);
});

test('reduced motion: no orbit and no petals at any moment; the card still comes', async ({ browser }) => {
    test.setTimeout(300_000);
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const problems = await boot(page, YARD);
    await play(page);
    await lab(page, (l) => l.reachGoal());
    const start = await lab(page, (l) => l.celebration().cameras[0]);
    let moved = 0;
    while ((await since(page)) < 3.2 * 60) {
        const c = await lab(page, (l) => l.celebration());
        expect(c.particles).toBe(0);
        expect(c.phase?.orbit ?? false).toBe(false);
        moved = Math.max(moved, Math.hypot(c.cameras[0].x - start.x, c.cameras[0].z - start.z));
        await page.waitForTimeout(100);
    }
    expect(moved, 'the camera stays with the player').toBeLessThan(0.5);
    await expect(page.locator('.victory')).toBeVisible({ timeout: 10_000 });
    expect(problems).toEqual([]);
    await ctx.close();
});

for (const n of [2, 3, 4]) {
    test(`split screen, ${n} views: every view orbits the goal, each from its own side, and the grid holds; one card`, async ({
        page
    }) => {
        test.setTimeout(400_000);
        const problems = await boot(page, YARD);
        await lab(page, (l) => l.setPlayers(4));
        await page.evaluate((k) => (window as unknown as { __riverLab: Lab }).__riverLab.setPlayers(k), n);
        await play(page);
        await lab(page, (l) => l.reachGoal());
        await untilSince(page, 2.5);
        const c = await lab(page, (l) => l.celebration());
        expect(c.phase!.orbit).toBe(true);
        expect(c.cameras).toHaveLength(n);
        const angles = c.cameras.map((p) => Math.atan2(p.z - c.focus.z, p.x - c.focus.x));
        for (const [v, p] of c.cameras.entries())
            expect(Math.hypot(p.x - c.focus.x, p.z - c.focus.z), `view ${v} round the goal`).toBeGreaterThan(5.5);
        for (let v = 1; v < n; v++)
            expect(Math.abs(Math.sin((angles[v] - angles[0]) / 2)), `view ${v} apart from view 0`).toBeGreaterThan(0.1);
        const g = await lab(page, (l) => l.verifyGrid());
        expect(g.vertices).toBeGreaterThan(10_000);
        expect(g.misaligned, 'every vertex on the grid during the orbit').toBe(0);
        await expect(page.locator('.victory')).toHaveCount(1, { timeout: 30_000 });
        expect(problems).toEqual([]);
    });
}

test('online: the guest gets the host’s card and plays the celebration within a snapshot of the host', async ({
    page,
    context
}) => {
    test.setTimeout(600_000);
    const query = '?level=yard&t=0.01&quality=low&net=local#cell100';
    const problems = await boot(page, query);
    const guest = await context.newPage();
    const guestProblems = await boot(guest, query);
    const net = (p: Page, src: string, arg?: unknown) =>
        p.evaluate(
            ([s, a]) =>
                new Function('l', 'a', `return (${s})(l, a)`)((window as unknown as { __riverLab: Lab }).__riverLab, a),
            [src, arg] as const
        );
    await play(page);
    await Promise.all([net(page, '(l) => l.net.connect()'), net(guest, '(l) => l.net.connect()')]);
    await net(page, '(l) => l.net.host()');
    const code = ((await net(page, '(l) => l.net.status()')) as { hosting: string }).hosting;
    await guest.waitForFunction(
        (c) => (window as unknown as { __riverLab: Lab }).__riverLab.net.games().some((g) => g.code === c),
        code,
        { timeout: 120_000 }
    );
    await net(guest, '(l, c) => l.net.join(c)', code);
    await guest.waitForFunction(
        () => ((window as unknown as { __riverLab: Lab }).__riverLab.net.status().guest?.received ?? 0) > 5,
        null,
        { timeout: 120_000 }
    );
    await lab(page, (l) => l.reachGoal());
    await untilSince(guest, 0.5);
    // both sample at once: the guest draws GUEST_DELAY_TICKS (9) behind the host, plus network time
    let worst = 0;
    for (let k = 0; k < 10; k++) {
        const [h, g] = await Promise.all([since(page), since(guest)]);
        worst = Math.max(worst, Math.abs(h - 9 - g));
        await page.waitForTimeout(150);
    }
    console.info(
        `guest's celebration clock against the host's (less its 9-tick delay): worst ${worst.toFixed(1)} ticks`
    );
    // (two pages sampled one after the other in software GL: a frame or two apart at most)
    expect(worst).toBeLessThanOrEqual(12);
    await expect(guest.locator('.victory')).toBeVisible({ timeout: 60_000 });
    await expect(guest.locator('.victory button', { hasText: 'Play again' })).toBeDisabled();
    await expect(guest.locator('.victory button', { hasText: 'Play again' })).toHaveText(/waiting for the host/);
    // a click on the disabled button: the focus stays on the card
    await guest.locator('.victory button', { hasText: 'Play again' }).click({ force: true });
    expect(
        await guest.evaluate(() => !!document.activeElement?.closest('.victory')),
        'the focus on the card after a click on the disabled button'
    ).toBe(true);
    const [hs, gs] = await Promise.all([
        lab(page, (l) => l.celebration().summary),
        lab(guest, (l) => l.celebration().summary)
    ]);
    expect(gs!.ticks).toBe(hs!.ticks);
    expect(gs!.stages).toBe(hs!.stages);
    expect(gs!.credits.filter((c) => c.played).length).toBe(hs!.credits.filter((c) => c.played).length);
    // the host plays again: the guest's card goes
    await expect(page.locator('.victory')).toBeVisible({ timeout: 60_000 });
    await page.locator('.victory button', { hasText: 'Play again' }).click();
    await expect(guest.locator('.victory')).toHaveCount(0, { timeout: 60_000 });
    expect(problems).toEqual([]);
    expect(guestProblems).toEqual([]);
});

test('what it costs on software GL, at the Valley’s summit: frame time and draw calls before, during, and with reduced motion', async ({
    browser
}) => {
    test.setTimeout(900_000);
    const measure = async (reduced: boolean, particles = true) => {
        const ctx = await browser.newContext({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
        const page = await ctx.newPage();
        const problems = await boot(page, '?level=valley&t=0.01&quality=low#cell100');
        const f = await lab(page, (l) => l.celebration().focus);
        await page.evaluate(
            (p) => (window as unknown as { __riverLab: Lab }).__riverLab.teleport(p.x - 3, p.z, -Math.PI / 2),
            f
        );
        if (!particles)
            await lab(page, (l) => (l as unknown as { set(id: string, v: boolean): void }).set('particles', false));
        await play(page);
        await page.waitForFunction(
            (p) => (window as unknown as { __riverLab: Lab }).__riverLab.nearBuiltAt(p.x, p.z, 4),
            f,
            { timeout: 300_000 }
        );
        // settled: two windows in a row with the same draw calls (the near world done building)
        let last = await sample(page, 2000);
        let settled = false;
        for (let k = 0; k < 30 && !settled; k++) {
            const next = await sample(page, 2000);
            settled = Math.abs(next.draws - last.draws) <= 2;
            last = next;
        }
        const before = await sample(page, 4000);
        // the same again with nothing happening: what the world itself varies by
        const control = await sample(page, 3000);
        await lab(page, (l) => l.reachGoal());
        await untilSince(page, 1.5);
        const during = await sample(page, 3000);
        const grid = reduced ? null : await lab(page, (l) => l.verifyGrid());
        await ctx.close();
        expect(problems).toEqual([]);
        // measured only in a settled world, against a control window that shows it stayed so: the
        // same draw calls (within 2) and frame time within the 10 % the celebration is held to
        expect(settled, 'the near world settled (two 2 s windows in a row agreeing) within a minute').toBe(true);
        expect(Math.abs(control.draws - before.draws), 'the control window: draw calls flat').toBeLessThanOrEqual(2);
        expect(control.avg / before.avg, 'the control window: frame time flat').toBeGreaterThan(0.9);
        expect(control.avg / before.avg, 'the control window: frame time flat').toBeLessThan(1.1);
        return { before, control, during, grid };
    };
    const full = await measure(false);
    const still = await measure(true);
    // the orbit alone (the leaves & particles setting off): what the moving view costs without the petals
    const bare = await measure(false, false);
    const f = (r: { avg: number; p95: number; draws: number }) =>
        `${r.avg.toFixed(1)} ms mean, ${r.p95.toFixed(1)} ms p95, ${r.draws} draw calls`;
    console.info(
        `celebration cost, Valley summit, software GL: before ${f(full.before)}, control ${f(full.control)}; during the orbit and petals ${f(full.during)}; reduced motion before ${f(still.before)}, control ${f(still.control)}, during ${f(still.during)}; the orbit with particles off before ${f(bare.before)}, during ${f(bare.during)}`
    );
    // the orbit looks at the summit from round about (other ground in view), so its own numbers are
    // reported; with reduced motion the view does not move and the card is DOM: no draw calls added
    expect(still.during.draws, 'reduced motion: the card adds no draw calls').toBeLessThanOrEqual(
        still.before.draws + 1
    );
    // measured: +4 % mean frame time with the orbit and petals (327.6 against 314.6 ms); within 10 %
    expect(full.during.avg, 'frame time during the orbit and petals').toBeLessThan(full.before.avg * 1.1);
    expect(full.grid!.misaligned, 'the grid during the orbit').toBe(0);
});

test('after a restart, the next goal gets its own celebration and card', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = await boot(page, YARD);
    await play(page);
    await lab(page, (l) => l.reachGoal());
    await expect(page.locator('.victory')).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press('Escape');
    await expect(page.locator('.victory')).toHaveCount(0);
    await lab(page, (l) => l.action('reset'));
    await page.waitForFunction(
        () => (window as unknown as { __riverLab: Lab }).__riverLab.celebration().since === null
    );
    await play(page);
    await lab(page, (l) => l.reachGoal());
    // (game time runs slowly for a while after a reset in software GL, as the world rebuilds)
    await expect(page.locator('.victory')).toBeVisible({ timeout: 120_000 });
    expect(await lab(page, (l) => l.celebration().skipped), 'played, not skipped').toBe(false);
    expect(problems).toEqual([]);
});

test('desktop play with the mouse captured: the card, not the settings menu, and the game plays on; you are drawn whole in the orbit; no game input while the card is open', async ({
    page
}) => {
    test.setTimeout(400_000);
    const problems = await boot(page, YARD);
    await play(page);
    // voxels off, so what is drawn of your beaver can be read part by part
    await lab(page, (l) => l.setVoxels(false));
    // the mouse captured, as in play
    const vw = page.viewportSize()!;
    await page.mouse.click(vw.width / 2, vw.height / 2);
    await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true);
    // on the near bank, facing up it, away from the creek: W walks you over dry ground
    await lab(page, (l) => l.setFirstPerson(1.2, 3, Math.PI, -0.1));
    expect(await page.evaluate(() => !!document.pointerLockElement), 'still captured').toBe(true);
    expect(
        await lab(page, (l) => l.celebration().firstPersonSlot),
        'first person: your limbs only'
    ).toBeGreaterThanOrEqual(0);
    await lab(page, (l) => l.reachGoal());
    // W held from the goal, inside the first second (a key after it would skip): the game has it
    await page.keyboard.down('KeyW');
    await untilSince(page, 1.6);
    expect((await motion(page, 1500)).moved, 'W held under the celebration: you walk').toBeGreaterThan(0.1);
    const orbit = await lab(page, (l) => ({
        c: l.celebration(),
        body: l.smoothParts('avatar-0'),
        limbs: l.smoothParts('fp-body')
    }));
    expect(orbit.c.orbiting).toBe(true);
    expect(orbit.c.firstPersonSlot, 'the orbit: not first person').toBe(-1);
    expect(orbit.body, 'your beaver drawn whole: head, body and all').toBeGreaterThan(5);
    expect(orbit.limbs, 'not the first-person limbs').toBe(0);
    // W still held as the card comes
    await expect(page.locator('.victory')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.settings-backdrop'), 'no settings menu over the card').toBeHidden();
    await expect(page.locator('.victory button').first()).toBeFocused();
    expect(await lab(page, (l) => l.paused()), 'solo play does not pause').toBe(false);
    const t0 = await since(page);
    await expect
        .poll(() => since(page), { message: 'the celebration clock goes on', timeout: 30_000 })
        .toBeGreaterThan(t0 + 10);
    // the game gets none of it: the held W lets go, Space doesn't jump
    await page.waitForTimeout(300);
    const held = await motion(page, 1000);
    expect(held.moved, 'W held from before the card: no walking while it is open').toBeLessThan(0.05);
    await page.keyboard.up('KeyW');
    // Tab stays in the dialog
    for (let k = 0; k < 5; k++) {
        await page.keyboard.press('Tab');
        expect(
            await page.evaluate(() => !!document.activeElement?.closest('.victory')),
            `Tab ${k + 1}: still in the card`
        ).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.victory'))).toBe(true);
    // Space presses the focused button (Keep exploring) and the game does not jump
    await page.locator('.victory button[data-id="keep"]').focus();
    await page.keyboard.press('Space');
    expect((await motion(page, 800)).rise, 'Space on the card: no jump').toBeLessThan(0.05);
    await expect(page.locator('.victory'), 'Space pressed Keep exploring').toHaveCount(0);
    // closed: nothing held over from the card
    expect((await motion(page, 1000)).moved, 'after the card: no key stuck down').toBeLessThan(0.05);
    expect(problems).toEqual([]);
});

test('a gamepad: the press that skips does nothing in the game, and while the card is open the stick and A do not move or jump you', async ({
    page
}) => {
    test.setTimeout(400_000);
    await page.addInitScript(() => {
        const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
        const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
        (window as unknown as { __pad: typeof pad }).__pad = pad;
        navigator.getGamepads = () => [pad as unknown as Gamepad];
    });
    const problems = await boot(page, YARD);
    await play(page);
    const frames = () =>
        page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const setPad = (f: string) =>
        page.evaluate((src) => {
            new Function('p', src)((window as unknown as { __pad: unknown }).__pad);
        }, f);
    // (the pad joins the game as player 1: A once, before the goal)
    await setPad('p.buttons[0].pressed = true');
    await frames();
    await setPad('p.buttons[0].pressed = false');
    await frames();
    await page.waitForTimeout(1500);
    await lab(page, (l) => l.reachGoal());
    await untilSince(page, 1.2);
    // A (jump) skips, and only skips
    await setPad('p.buttons[0].pressed = true');
    await frames();
    const skip = await motion(page, 800);
    await setPad('p.buttons[0].pressed = false');
    expect(skip.rise, 'the skip press did not jump').toBeLessThan(0.05);
    await expect(page.locator('.victory')).toBeVisible({ timeout: 5_000 });
    // the stick forward and A held: neither reaches the game while the card is open
    await setPad('p.axes[1] = -1');
    const walk = await motion(page, 1200);
    await setPad('p.axes[1] = 0');
    expect(walk.moved, 'the stick on the card: no walking').toBeLessThan(0.05);
    await expect(page.locator('.victory')).toBeVisible();
    expect(problems).toEqual([]);
});

test('a guest who joins after the goal gets the card at once, with none of the effects', async ({ page, context }) => {
    test.setTimeout(600_000);
    const query = '?level=yard&t=0.01&quality=low&net=local#cell100';
    const problems = await boot(page, query);
    await play(page);
    const net = (p: Page, src: string, arg?: unknown) =>
        p.evaluate(
            ([s, a]) =>
                new Function('l', 'a', `return (${s})(l, a)`)((window as unknown as { __riverLab: Lab }).__riverLab, a),
            [src, arg] as const
        );
    await net(page, '(l) => l.net.connect()');
    await net(page, '(l) => l.net.host()');
    const code = ((await net(page, '(l) => l.net.status()')) as { hosting: string }).hosting;
    await lab(page, (l) => l.reachGoal());
    await untilSince(page, 4);
    // the guest arrives well after the card's moment (3 s)
    const guest = await context.newPage();
    const guestProblems = await boot(guest, query);
    await net(guest, '(l) => l.net.connect()');
    await guest.waitForFunction(
        (c) => (window as unknown as { __riverLab: Lab }).__riverLab.net.games().some((g) => g.code === c),
        code,
        { timeout: 120_000 }
    );
    await net(guest, '(l, c) => l.net.join(c)', code);
    await expect(guest.locator('.victory')).toBeVisible({ timeout: 60_000 });
    const g = await lab(guest, (l) => l.celebration());
    expect(g.skipped, 'joined after it: straight to the card').toBe(true);
    expect(g.phase!.orbit, 'no orbit').toBe(false);
    expect(g.particles, 'no petals').toBe(0);
    expect(g.since!, 'well past its effects').toBeGreaterThan(3 * 60);
    expect(g.summary!.ticks).toBe((await lab(page, (l) => l.celebration().summary))!.ticks);
    await expect(guest.locator('.victory button', { hasText: 'Play again' })).toBeDisabled();
    expect(problems).toEqual([]);
    expect(guestProblems).toEqual([]);
});

test('a key held from the skip repeats into the card: it presses nothing, and the card stays (Space, then Enter)', async ({
    page
}) => {
    test.setTimeout(400_000);
    const problems = await boot(page, YARD);
    await play(page);
    for (const key of ['Space', 'Enter']) {
        await lab(page, (l) => l.reachGoal());
        await untilSince(page, 1.2);
        // pressed and held: the first press skips, the rest repeat (Playwright sets repeat on each down after the first)
        await page.keyboard.down(key);
        await expect(page.locator('.victory')).toBeVisible({ timeout: 10_000 });
        await expect(page.locator('.victory button').first()).toBeFocused();
        for (let k = 0; k < 6; k++) {
            await page.keyboard.down(key);
            await page.waitForTimeout(50);
        }
        await page.keyboard.up(key);
        await page.waitForTimeout(1000);
        await expect(page.locator('.victory'), `${key} held: the card is still open`).toBeVisible();
        expect(await lab(page, (l) => l.celebration().card)).toBe(true);
        // the next press is a press: Play again, for the second key
        await page.locator('.victory button', { hasText: 'Play again' }).click();
        await expect(page.locator('.victory')).toHaveCount(0);
        await page.waitForFunction(() => {
            const l = (window as unknown as { __riverLab: Lab }).__riverLab;
            return !l.progress().goalReached && l.celebration().since === null;
        });
    }
    expect(problems).toEqual([]);
});

test('touch on a phone: a stick held across the goal walks you under the celebration, and not under the card', async ({
    browser
}) => {
    test.setTimeout(400_000);
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const problems = await boot(page, YARD);
    await play(page);
    await expect(page.locator('.touch-ui')).toHaveClass(/\bon\b/);
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
        cdp.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }]
        });
    // turned round on the near bank by a look swipe, away from the creek: about π, in two strokes
    const z0 = (await lab(page, (l) => l.player())).z;
    for (let k = 0; k < 2; k++) {
        await touch('touchStart', 370, 400);
        for (let x = 370; x >= 128; x -= 22) await touch('touchMove', x, 400);
        await touch('touchMove', 128, 400);
        await touch('touchEnd', 128, 400);
        await page.waitForTimeout(300);
    }
    let i = 0;
    const tremble = () => touch('touchMove', 90, i++ % 2 ? 499 : 500); // held: a finger trembles
    // the stick pushed forward and held, before the goal (a touch after the first second would skip)
    await touch('touchStart', 90, 560);
    await touch('touchMove', 90, 500);
    await lab(page, (l) => l.reachGoal());
    const walk = async (ms: number) => {
        const p0 = await lab(page, (l) => l.player());
        let moved = 0;
        const end = Date.now() + ms;
        while (Date.now() < end) {
            await page.waitForTimeout(100);
            await tremble();
            const p = await lab(page, (l) => l.player());
            moved = Math.max(moved, Math.hypot(p.x - p0.x, p.z - p0.z));
        }
        return moved;
    };
    expect(await walk(1500), 'the stick held under the celebration: you walk').toBeGreaterThan(0.1);
    expect((await lab(page, (l) => l.player())).z, 'up the bank, away from the creek').toBeGreaterThan(z0);
    // the card comes on its own (no skip): the stick still held
    for (let k = 0; k < 600 && !(await lab(page, (l) => l.celebration().card)); k++) {
        await page.waitForTimeout(100);
        await tremble();
    }
    await expect(page.locator('.victory')).toBeVisible();
    await walk(300);
    expect(await walk(1600), 'the stick on the card: no walking').toBeLessThan(0.05);
    await touch('touchEnd', 90, 500);
    expect(problems).toEqual([]);
    await context.close();
});

test('a pad in the settings menu during the celebration: its d-pad works the menu and does not skip', async ({
    page
}) => {
    test.setTimeout(400_000);
    await page.addInitScript(() => {
        const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
        const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
        (window as unknown as { __pad: typeof pad }).__pad = pad;
        navigator.getGamepads = () => [pad as unknown as Gamepad];
    });
    const problems = await boot(page, YARD);
    await play(page);
    const frames = () =>
        page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const setPad = (f: string) =>
        page.evaluate((src) => {
            new Function('p', src)((window as unknown as { __pad: unknown }).__pad);
        }, f);
    // the mouse captured, as in play
    const vw = page.viewportSize()!;
    await page.mouse.click(vw.width / 2, vw.height / 2);
    await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true);
    await lab(page, (l) => l.reachGoal());
    await untilSince(page, 1.2);
    // the mouse let go (not a key or a click, so no skip): the settings menu opens
    await page.evaluate(() => document.exitPointerLock());
    await expect(page.locator('.settings-backdrop')).toBeVisible({ timeout: 10_000 });
    expect(await lab(page, (l) => l.celebration().skipped)).toBe(false);
    // the d-pad down, pressed and let go, twice
    for (let k = 0; k < 2; k++) {
        await setPad('p.buttons[13].pressed = true');
        await frames();
        await setPad('p.buttons[13].pressed = false');
        await frames();
    }
    expect(await lab(page, (l) => l.celebration().skipped), 'the d-pad in the menu did not skip').toBe(false);
    expect(problems).toEqual([]);
});
