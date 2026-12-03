/**
 * Render units (#109): what the voxel workers hand the renderer in the Valley.
 * - near: static meshes (one per surface class of each unit: draws per camera pass before culling)
 *   and triangles with the near world settled at the forest and the works, High and Low radius;
 * - re-mesh: a plank dragged through the ground beside the start, static units re-meshed and
 *   uploaded per voxel frame (the near world settled first);
 * - far: the far lattice's units, meshes and triangles for the whole map, and what it re-meshes and
 *   uploads per frame while a camera walks 60 m (near tiles come and go as holes).
 *
 * Usage: node scripts/bench-units.ts      (UE_CELL_CM=10 for the 10 cm near world; the far
 *                                          lattice runs at the level's farCm in its own process)
 */
import { execFileSync } from 'node:child_process';

import type { UnitMesh } from '../src/workers/protocol.ts';

const bytes = (u: UnitMesh) =>
    u.classes.reduce(
        (n, c) => n + c.positions.byteLength + c.normals.byteLength + c.colors.byteLength + c.indices.byteLength,
        0
    );

async function near(): Promise<void> {
    const { roadT, routeToWorld, valleyLevel } = await import('../src/levels/valley.ts');
    const { createLabEntities } = await import('../src/sim/lab-entities.ts');
    const { GRID_SIZE } = await import('../src/voxels/grid.ts');
    const { STATE_STRIDE } = await import('../src/workers/protocol.ts');
    const { VoxelService } = await import('../src/workers/voxel-service.ts');
    const ents = createLabEntities().entities.filter((e) => e.asset.parts.length > 0);
    const stream = valleyLevel.stream!;
    console.log(`near world, ${GRID_SIZE * 100} cm`);
    for (const [name, u] of [
        ['forest', 30],
        ['works', 110]
    ] as const)
        for (const [preset, radius] of [
            ['High', stream.radius],
            ['Low', stream.lowRadius!]
        ] as const) {
            const svc = new VoxelService();
            const units = new Map<number, UnitMesh>();
            const keep = (list: UnitMesh[]) => {
                for (const m of list)
                    if (m.mode === 'static') {
                        if (m.quads === 0) units.delete(m.key);
                        else units.set(m.key, m);
                    }
            };
            keep(svc.build(1, 'valley').units);
            const w = routeToWorld(u, roadT(u));
            const states = new Float64Array(ents.length * STATE_STRIDE);
            for (let f = 0; f < 400; f++)
                keep(
                    svc.frame(
                        f,
                        0,
                        'coverage50',
                        false,
                        states,
                        undefined,
                        0,
                        new Float32Array([w.x, w.z]),
                        undefined,
                        0,
                        radius
                    ).units
                );
            let meshes = 0;
            let tris = 0;
            for (const m of units.values())
                for (const c of m.classes)
                    if (c.indexCount > 0) {
                        meshes++;
                        tris += c.indexCount / 3;
                    }
            console.log(
                `  ${name} ${preset}: tiles ${svc.builtTiles.length}, units ${units.size}, meshes ${meshes}, triangles ${tris}`
            );
        }

    // a plank dragged through the ground by the start
    const plank = ents.find((e) => e.name === 'plank')!;
    const svc = new VoxelService(new Set([plank.id]));
    svc.build(1, 'valley');
    const sp = valleyLevel.spawn;
    const x0 = sp.x + 2;
    const z0 = sp.z + 2;
    const focus = new Float32Array([x0, z0]);
    const empty = new Float64Array(ents.length * STATE_STRIDE);
    for (let f = 0; f < 300; f++) svc.frame(f, 0, 'coverage50', false, empty, undefined, 0, focus);
    const at = (x: number, y: number) => {
        const s = new Float64Array(ents.length * STATE_STRIDE);
        const o = ents.indexOf(plank) * STATE_STRIDE;
        s[o] = 1;
        s[o + 1] = x;
        s[o + 2] = y;
        s[o + 3] = z0;
        s[o + 7] = 1;
        return s;
    };
    let y = 30;
    for (; y > -15; y -= 0.05)
        if (svc.frame(300, 0, 'coverage50', false, at(x0, y), undefined, 0, focus).stats.dynStaticOverlaps > 0) break;
    let units = 0;
    let up = 0;
    let ms = 0;
    for (let f = 0; f < 80; f++) {
        const t0 = performance.now();
        const r = svc.frame(301 + f, f / 20, 'coverage50', false, at(x0 + f * 0.05, y - 0.02), undefined, 0, focus);
        if (f < 10) continue;
        ms += performance.now() - t0;
        for (const u of r.units)
            if (u.mode === 'static') {
                units++;
                up += bytes(u);
            }
    }
    console.log(
        `  plank through the ground: ${(ms / 70).toFixed(1)} ms/frame, static units re-meshed ${(units / 70).toFixed(2)}/frame, uploaded ${(up / 70 / 1024).toFixed(0)} KB/frame`
    );
}

async function far(): Promise<void> {
    const { valleyLevel } = await import('../src/levels/valley.ts');
    const { VoxelService } = await import('../src/workers/voxel-service.ts');
    const svc = new VoxelService(new Set());
    const { units } = svc.build(1, 'valley', undefined, true, true);
    let meshes = 0;
    let tris = 0;
    for (const u of units)
        for (const c of u.classes)
            if (c.indexCount) {
                meshes++;
                tris += c.indexCount / 3;
            }
    console.log(
        `far lattice, ${valleyLevel.stream!.farCm} cm: units ${units.filter((u) => u.quads > 0).length}, meshes ${meshes}, triangles ${tris}`
    );
    // a camera walking 60 m along x: near tiles within 36 m are holes, one more a frame
    const sp = valleyLevel.spawn;
    const size = 6.4;
    const radius = 36;
    const built = new Map<number, [number, number]>();
    let up = 0;
    let n = 0;
    let ms = 0;
    for (let f = 0; f < 400; f++) {
        const fx = sp.x + Math.min(60, f * 0.25);
        const fz = sp.z;
        const d = (t: [number, number]) => Math.hypot((t[0] + 0.5) * size - fx, (t[1] + 0.5) * size - fz);
        for (const [k, t] of built) if (d(t) - size / 2 > radius * 1.35) built.delete(k);
        let best: [number, number] | null = null;
        for (let tk = Math.floor((fz - radius) / size); tk <= Math.floor((fz + radius) / size); tk++)
            for (let ti = Math.floor((fx - radius) / size); ti <= Math.floor((fx + radius) / size); ti++) {
                const t: [number, number] = [ti, tk];
                if (d(t) <= radius && !built.has(ti * 10000 + tk) && (!best || d(t) < d(best))) best = t;
            }
        if (best) built.set(best[0] * 10000 + best[1], best);
        const t0 = performance.now();
        const r = svc.frame(
            f,
            0,
            'coverage50',
            false,
            new Float64Array(0),
            undefined,
            0,
            undefined,
            new Int32Array([...built.values()].flat()),
            size
        );
        if (f < 150) continue;
        ms += performance.now() - t0;
        n++;
        for (const u of r.units) up += bytes(u);
    }
    console.log(`  while walking: ${(ms / n).toFixed(1)} ms/frame, uploaded ${(up / n / 1024).toFixed(0)} KB/frame`);
}

if (process.env.BENCH_FAR) {
    (globalThis as { __UE_CELL_CM__?: number }).__UE_CELL_CM__ = Number(process.env.BENCH_FAR);
    await far();
} else {
    await near();
    const { valleyLevel } = await import('../src/levels/valley.ts');
    execFileSync(process.execPath, [process.argv[1]], {
        env: { ...process.env, BENCH_FAR: String(valleyLevel.stream!.farCm) },
        stdio: 'inherit'
    });
}
