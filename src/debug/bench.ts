/**
 * `?bench` (#109): a measuring tour for real hardware. It visits fixed spots — the start and each
 * journey stage's restart point (the Valley's seven areas) — and at each one waits until the near
 * world has stopped streaming, then measures for a few seconds: draw calls, frame time (average and
 * 95th percentile), main-thread mesh upload per applied voxel frame, triangles and near tiles. The
 * results show in a box on the page (with a Copy button) and in the console.
 *
 * It is a tool, not a gate: the numbers are only meaningful on the device being measured. Frame
 * times in a headless software renderer are not representative.
 */

import type { AppBase } from 'playcanvas';

export interface BenchSpot {
    name: string;
    x: number;
    z: number;
    yaw: number;
}

export interface BenchRow {
    spot: string;
    drawCalls: number;
    frameMsAvg: number;
    frameMsP95: number;
    uploadMsAvg: number;
    uploadMsMax: number;
    triangles: number;
    nearTiles: number;
    settleS: number;
}

export interface BenchHost {
    app: AppBase;
    spots: BenchSpot[];
    /** Puts the player (and the near world's focus) at a spot. */
    teleport(spot: BenchSpot): void;
    /** Near tiles built (streamed levels; 0 elsewhere). */
    nearTiles(): number;
    /** The last applied voxel frame's number and its main-thread upload time (ms). */
    voxel(): { applied: number; uploadMs: number };
    triangles(): number;
    /** Seconds to measure at each spot (default 6), and the longest wait for streaming (default 90). */
    measureS?: number;
    settleMaxS?: number;
}

const frame = (app: AppBase) => new Promise<number>((r) => app.once('frameend', () => r(performance.now())));

/** Waits until the near tile count has not changed for 3 s (or settleMaxS). Returns seconds waited. */
async function settle(h: BenchHost): Promise<number> {
    const t0 = performance.now();
    let last = -1;
    let since = performance.now();
    const max = (h.settleMaxS ?? 90) * 1000;
    for (;;) {
        const now = await frame(h.app);
        const n = h.nearTiles();
        if (n !== last) {
            last = n;
            since = now;
        }
        if (now - since > 3000 || now - t0 > max) return (now - t0) / 1000;
    }
}

async function measure(h: BenchHost, spot: BenchSpot, settleS: number): Promise<BenchRow> {
    const frames: number[] = [];
    const draws: number[] = [];
    const uploads: number[] = [];
    let applied = h.voxel().applied;
    let prev = await frame(h.app);
    const end = prev + (h.measureS ?? 6) * 1000;
    while (prev < end) {
        const now = await frame(h.app);
        frames.push(now - prev);
        draws.push(h.app.stats.drawCallCount);
        const v = h.voxel();
        if (v.applied !== applied) {
            applied = v.applied;
            uploads.push(v.uploadMs);
        }
        prev = now;
    }
    const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
    const sorted = [...frames].sort((a, b) => a - b);
    return {
        spot: spot.name,
        drawCalls: Math.round(avg(draws)),
        frameMsAvg: avg(frames),
        frameMsP95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0,
        uploadMsAvg: avg(uploads),
        uploadMsMax: uploads.length ? Math.max(...uploads) : 0,
        triangles: h.triangles(),
        nearTiles: h.nearTiles(),
        settleS
    };
}

/** The results as plain text (one row a spot), as shown and copied. */
export function benchText(rows: BenchRow[], header: string): string {
    const f = (v: number) => v.toFixed(1);
    return [
        header,
        'spot | draw calls | frame ms avg | p95 | upload ms avg | max | triangles | tiles | settled s',
        ...rows.map((r) =>
            [
                r.spot,
                r.drawCalls,
                f(r.frameMsAvg),
                f(r.frameMsP95),
                f(r.uploadMsAvg),
                f(r.uploadMsMax),
                r.triangles,
                r.nearTiles,
                f(r.settleS)
            ].join(' | ')
        )
    ].join('\n');
}

function show(text: string): void {
    const box = document.createElement('div');
    box.id = 'bench-results';
    box.style.cssText =
        'position:fixed;left:8px;right:8px;top:8px;z-index:1000;max-height:70vh;overflow:auto;' +
        'background:rgba(0,0,0,0.85);color:#fff;font:12px/1.4 monospace;padding:10px;border-radius:6px;white-space:pre';
    box.textContent = text;
    const copy = document.createElement('button');
    copy.textContent = 'Copy';
    copy.style.cssText = 'display:block;margin-top:8px;font:inherit;padding:4px 10px';
    copy.onclick = () => void navigator.clipboard?.writeText(text);
    box.appendChild(copy);
    document.body.appendChild(box);
}

/** Runs the tour; resolves with the rows (also shown on the page and logged). */
export async function runBench(h: BenchHost, header: string): Promise<BenchRow[]> {
    const rows: BenchRow[] = [];
    for (const spot of h.spots) {
        h.teleport(spot);
        const s = await settle(h);
        rows.push(await measure(h, spot, s));
    }
    const text = benchText(rows, header);
    console.info(text);
    show(text);
    return rows;
}
