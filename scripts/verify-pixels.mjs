// Frozen-frame pixel comparison between two builds (the verify-pixels skill): captures fixed scenes
// with rendering frozen and reads the canvas back, then counts differing pixels.
//
// Usage:
//   node scripts/verify-pixels.mjs capture <base url> <label> <scenes.json> [--no-shadows] [--sort none] [--no-water]
//                                                                      -> .vp/<label>/*.raw
//   node scripts/verify-pixels.mjs compare <label a> <label b>
//       [--order <a again, --sort none>] [--shadows <a --no-shadows> <b --no-shadows> --max-fraction f]
//     Exit code 1 when a frame fails. See compare() for what each allowance permits.
// e.g. serve each build with `npx vite preview --port 4391 --outDir <dir>`, capture both, compare.
// Capture the same build twice first: the two must match exactly, or the harness is noisy.
//
// A scene is { name, q (query string), cams: [...], fp?: true, players?: n }. With no fp, a cam is
// [px, py, pz, fx, fy, fz] for the orbit camera, or null for the level's own view. With fp, a cam
// is [x, z, yaw, pitch]: the player is placed there in first person, then the sim runs on to an
// exact time (1 s, 2 s, ... for cam 0, 1, ...) and pauses, the same in every run.
// Frozen: the app's time scale is 0 and the water script's own clock is pinned, then exactly one
// frame is rendered and read back (480 x 270 canvas, SwiftShader unless CHROME_PATH is set).
// Each capture also saves the voxel stats' latticeMasks and latticeHidden beside it.
import fs from 'node:fs';
import path from 'node:path';

import { launchBrowser } from './browser.mjs';

const [cmd, ...args] = process.argv.slice(2);
const OUT = '.vp';
const hook = fs.readFileSync(
    path.join(import.meta.dirname, '../.claude/skills/inspect-runtime/scripts/devtools-hook.js'),
    'utf8'
);

async function capture(base, label, scenesFile, noShadows, noSort, noWater = false) {
    const scenes = JSON.parse(fs.readFileSync(scenesFile, 'utf8'));
    fs.mkdirSync(`${OUT}/${label}`, { recursive: true });
    const browser = await launchBrowser();
    for (const sc of scenes) {
        const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
        await page.addInitScript(hook);
        await page.goto(`${base}/${sc.q}`);
        await page.waitForFunction(() => window.__riverLab?.ready === true, null, { timeout: 200_000 });
        // split screen: that many local players, each view its own camera
        if (sc.players) await page.evaluate((n) => window.__riverLab.setPlayers(n), sc.players);
        for (const [i, cam] of sc.cams.entries()) {
            if (sc.fp)
                // place the player (two sim steps), then run the sim to a fixed time and pause there
                await page.evaluate(
                    ([c, t]) => {
                        window.__riverLab.setFirstPerson(...c);
                        window.__riverLab.seek(t);
                    },
                    [cam, 1 + i]
                );
            else if (cam) await page.evaluate((c) => window.__riverLab.setCamera(...c), cam);
            if (noSort)
                // the same frame drawn in another order: world layer opaque meshes unsorted
                await page.evaluate(() => {
                    const app = [...globalThis.__playcanvasApps.keys()][0];
                    app.scene.layers.getLayerByName('World').opaqueSortMode = 0;
                });
            if (noWater)
                // the water hidden (a capture that is a mask of the water's pixels)
                await page.evaluate(() => {
                    const app = [...globalThis.__playcanvasApps.keys()][0];
                    for (const e of app.root.find((n) => n.script?.has?.('water'))) e.enabled = false;
                });
            if (noShadows)
                await page.evaluate(() => {
                    const app = [...globalThis.__playcanvasApps.keys()][0];
                    app.root.findByName('Sun').light.castShadows = false;
                });
            await page.waitForTimeout(2500);
            await page.waitForFunction(() => window.__riverLab.voxelIdle(), null, { timeout: 120_000 });
            await page.waitForTimeout(2500);
            // the orbit camera eases towards its target: wait until it holds still for 5 frames (a
            // fixed wait was not enough on a loaded machine, where a frame can take seconds)
            await page.evaluate(async () => {
                const app = [...globalThis.__playcanvasApps.keys()][0];
                const cam = app.root.findByName('MainCamera');
                let still = 0;
                let last = '';
                for (let i = 0; i < 600 && still < 5; i++) {
                    await new Promise((r) => app.once('frameend', r));
                    const p = cam.getPosition();
                    const q = cam.getRotation();
                    const now = [p.x, p.y, p.z, q.x, q.y, q.z, q.w].join(',');
                    still = now === last ? still + 1 : 0;
                    last = now;
                }
            });
            const px = await page.evaluate(async () => {
                const app = [...globalThis.__playcanvasApps.keys()][0];
                app.autoRender = false;
                app.timeScale = 0;
                await new Promise((r) => app.once('frameend', r));
                await new Promise((r) => app.once('frameend', r));
                // the water script's own clock (wall time) drives its waves: pin it
                for (const e of app.root.find((n) => !!n.script))
                    for (const s of e.script.scripts) if ('_time' in s) s._time = 1;
                app.renderNextFrame = true;
                await new Promise((r) => app.once('frameend', r));
                const c = app.graphicsDevice.canvas;
                const gl = app.graphicsDevice.gl;
                const buf = new Uint8Array(c.width * c.height * 4);
                gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
                app.autoRender = true;
                app.timeScale = 1;
                let s = '';
                for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
                const v = window.__riverLab.stats().voxel;
                return { b64: btoa(s), masks: v.latticeMasks ?? null, hidden: v.latticeHidden ?? null };
            });
            const file = `${OUT}/${label}/${sc.name}-${i}`;
            fs.writeFileSync(`${file}.raw`, Buffer.from(px.b64, 'base64'));
            fs.writeFileSync(`${file}.json`, JSON.stringify({ latticeMasks: px.masks, latticeHidden: px.hidden }));
            console.log(`${label} ${sc.name}-${i}`);
        }
        await page.close();
    }
    await browser.close();
}

/**
 * Compares two captures frame by frame. With no allowance, any differing pixel fails. Allowances:
 * - `order`: [label of A captured again with --sort none]. A pixel may differ where A itself changes
 *   when only its draw order changes (depth ties at triangle edges; nothing else differs).
 * - `shadows`: [A captured --no-shadows, B captured --no-shadows], with `maxFraction`. A pixel may
 *   differ where the sun's shadows change it in A or in B, in at most maxFraction of the frame.
 */
function compare(a, b, { maxFraction, order, shadows } = {}) {
    const diff = (x, y, i) =>
        Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
    let failed = false;
    for (const f of fs.readdirSync(`${OUT}/${a}`).filter((n) => n.endsWith('.raw'))) {
        const read = (l) => fs.readFileSync(`${OUT}/${l}/${f}`);
        const x = read(a);
        const y = read(b);
        const alt = order ? read(order) : null;
        const [aOff, bOff] = shadows ? [read(shadows[0]), read(shadows[1])] : [null, null];
        let differ = 0;
        let worst = 0;
        let unexplained = 0;
        for (let i = 0; i < x.length; i += 4) {
            const d = Math.max(diff(x, y, i), Math.abs(x[i + 3] - y[i + 3]));
            if (d === 0) continue;
            differ++;
            worst = Math.max(worst, d);
            const byOrder = alt !== null && diff(x, alt, i) > 0;
            const byShadow = aOff !== null && (diff(x, aOff, i) > 0 || diff(y, bOff, i) > 0);
            if (!byOrder && !byShadow) unexplained++;
        }
        const pixels = x.length / 4;
        const stats = fs.readFileSync(`${OUT}/${b}/${f.replace('.raw', '.json')}`, 'utf8');
        const ok = unexplained === 0 && differ <= pixels * (shadows ? (maxFraction ?? 0) : 1);
        if (!ok) failed = true;
        const why = [];
        if (order) why.push('draw-order pixels of A');
        if (shadows) why.push('shadow pixels of A or B');
        console.log(
            `${ok ? 'ok  ' : 'FAIL'} ${f}: ${differ} of ${pixels} pixels differ (largest by ${worst})` +
                (why.length ? `, ${unexplained} outside ${why.join(' and ')}` : '') +
                `; ${b}: ${stats}`
        );
    }
    if (failed) process.exitCode = 1;
}

const opt = (name, n = 1) => {
    const i = args.indexOf(name);
    return i < 0 ? undefined : args.slice(i + 1, i + 1 + n);
};
if (cmd === 'capture')
    await capture(
        args[0],
        args[1],
        args[2],
        args.includes('--no-shadows'),
        opt('--sort')?.[0] === 'none',
        args.includes('--no-water')
    );
else if (cmd === 'compare') {
    const frac = opt('--max-fraction')?.[0];
    compare(args[0], args[1], {
        maxFraction: frac === undefined ? undefined : Number(frac),
        order: opt('--order')?.[0],
        shadows: opt('--shadows', 2)
    });
} else console.log('usage: capture <base url> <label> <scenes.json> | compare <label a> <label b>');
