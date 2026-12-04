import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { LevelDef } from '../../src/levels/level.ts';
import type * as LevelMod from '../../src/levels/level.ts';
import {
    CHECKPOINTS,
    CREVASSE,
    ICE,
    ROUTE_YAW,
    SUMMIT_U,
    VALLEY_STAGES,
    roadT,
    routeToWorld,
    routeU,
    valleyHeight,
    valleyLayout,
    valleyLevel
} from '../../src/levels/valley.ts';
import type * as ValleyMod from '../../src/levels/valley.ts';
import { GuestSession, HostSession, listGames } from '../../src/net/session.ts';
import { MemoryHub } from '../../src/net/transport.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT, ICE_TEXT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { RecordingWorld } from '../../src/smooth/recorder.ts';
import { pose, quatFromYawPitchRoll, quatRotate, vec3 } from '../../src/voxels/math.ts';
import type * as RasterMod from '../../src/voxels/rasterizer.ts';
import type { VoxelWorld } from '../../src/voxels/world.ts';
import type * as WorldMod from '../../src/voxels/world.ts';

import { Player } from './play.ts';
import { ravineBridge, ravineLane } from './ravine-helpers.ts';
import { bridge, walkUpRoad } from './valley-play.ts';

beforeAll(() => initPhysics());

/**
 * Ice on the mountain road (Epic 9, #86): patches on the road's two climbing pitches where a beaver
 * standing on the ground slips (less grip: starts, stops and turns slide; a pull downhill). A plank
 * laid over the ice is ordinary footing. Timber, the bucket and the ute are not affected (the ice is
 * the beavers' grip, LevelDef.iceAt; the slabs are drawn only). Players act by input (the Player
 * helper); set-up places things.
 */

/** The Valley with no ice: the control. */
const noIce: LevelDef = { ...valleyLevel, iceAt: undefined };

function run(level: LevelDef = valleyLevel, stage = 5): LabSim {
    const s = new LabSim({ level, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = stage;
    return s;
}

function standAt(pl: Player, u: number): void {
    const w = routeToWorld(u, roadT(u));
    pl.s.placePlayer(w.x, w.z, ROUTE_YAW, pl.slot);
    pl.yaw = pl.p.yaw;
    pl.pitch = 0;
}

/** Stood still on the road at u: how far down it (along u) after 2 s, and its speed at 6 s (m/s). */
function standStill(level: LevelDef, u: number): { back2: number; speed6: number; onIce: boolean } {
    const s = run(level);
    const pl = new Player(s);
    standAt(pl, u);
    pl.step({}, 2);
    const onIce = s.player.onIce;
    const u0 = routeU(pl.p.x, pl.p.z);
    pl.step({}, 120);
    const back2 = u0 - routeU(pl.p.x, pl.p.z);
    pl.step({}, 238);
    const a = { x: pl.p.x, z: pl.p.z };
    pl.step({}, 2);
    const speed6 = Math.hypot(pl.p.x - a.x, pl.p.z - a.z) / (2 / 60);
    return { back2, speed6, onIce };
}

/** The steepest point of pitch 1 (measured: the road's grade there is 0.27). */
const STEEP = 156;
/** The level bench between the pitches, by the crevasse. */
const BENCH = 165.5;
/** The fair carry's ceiling, ticks (measured: 1,591 on ice, 1,476 without; about 25% margin). */
const CEIL_FAIR = 2000;
/** Pitch 2's climb and stage 6's carry: ceilings, ticks (measured: 590 and 1,019 on ice, 491 and 926 without). */
const CEIL_PITCH2 = 740;
const CEIL_STAGE6 = 1280;

describe('ice on the mountain road (#86)', () => {
    it('the ice is level data: two patches on the pitches, clear of the crevasse’s channel and the bench', () => {
        const [a, b] = ICE.patches;
        expect(a.to).toBeLessThan(CREVASSE.u - 2.2 - 3);
        expect(b.from).toBeGreaterThan(CREVASSE.u + 2.2 + 3);
        // (where beavers slip, and where they don't)
        expect(
            valleyLevel.iceAt!(routeToWorld(STEEP, roadT(STEEP)).x, routeToWorld(STEEP, roadT(STEEP)).z)
        ).not.toBeNull();
        expect(valleyLevel.iceAt!(routeToWorld(BENCH, roadT(BENCH)).x, routeToWorld(BENCH, roadT(BENCH)).z)).toBeNull();
        expect(valleyLevel.iceAt!(routeToWorld(140, roadT(140)).x, routeToWorld(140, roadT(140)).z)).toBeNull();
    });

    it('the slabs lie on the road (their tops 2 to 4 cm above it everywhere), drawn only: no collider is ice', () => {
        const ice = valleyLayout(1).pieces.filter((p) => p.ice);
        expect(ice.length).toBe(42);
        let lo = Infinity;
        let hi = -Infinity;
        for (const p of ice) {
            expect(p.collide, 'drawn only').toBe(false);
            const sh = p.shape as { hx: number; hy: number; hz: number };
            for (const [lx, lz] of [
                [0, 0],
                [sh.hx, sh.hz],
                [-sh.hx, sh.hz],
                [sh.hx, -sh.hz],
                [-sh.hx, -sh.hz]
            ]) {
                const o = quatRotate(p.pose.q, lx, sh.hy, lz, vec3());
                const d = p.pose.p.y + o.y - valleyHeight(p.pose.p.x + o.x, p.pose.p.z + o.z);
                lo = Math.min(lo, d);
                hi = Math.max(hi, d);
            }
        }
        expect(lo).toBeGreaterThan(0.02);
        expect(hi).toBeLessThan(0.04);
    });

    it('the slabs are built into the static world at 5 cm and 10 cm, and recorded for Voxels: Off', async () => {
        const g = globalThis as { __UE_CELL_CM__?: number };
        try {
            for (const cm of [5, 10]) {
                g.__UE_CELL_CM__ = cm;
                vi.resetModules();
                const V = (await import('../../src/levels/valley.ts')) as typeof ValleyMod;
                const { pieceVolume } = (await import('../../src/levels/level.ts')) as typeof LevelMod;
                const { VoxelWorld: VW } = (await import('../../src/voxels/world.ts')) as typeof WorldMod;
                const { createRasterStats } = (await import('../../src/voxels/rasterizer.ts')) as typeof RasterMod;
                const ice = V.valleyLayout(1).pieces.filter((p) => p.ice);
                const w = new VW();
                for (const p of ice)
                    w.rasterizeStatic(
                        pieceVolume(p),
                        p.pose,
                        p.policy ?? 'coverage50',
                        p.priority ?? 2,
                        createRasterStats()
                    );
                w.finalizeStatic();
                // (measured: 42,680 cells at 5 cm, 5,938 at 10 cm)
                expect(w.staticCellCount(), `${cm} cm`).toBeGreaterThan(cm === 5 ? 20000 : 3000);
            }
        } finally {
            delete g.__UE_CELL_CM__;
            vi.resetModules();
        }
        // the smooth world (Voxels: Off) is built from what the level records: every slab is there
        const rec = new RecordingWorld();
        valleyLevel.build(rec as unknown as VoxelWorld, 1);
        const slabs = valleyLayout(1).pieces.filter((p) => p.ice);
        for (const p of slabs)
            expect(
                rec.volumes.some(
                    (v) => Math.hypot(v.pose.p.x - p.pose.p.x, v.pose.p.y - p.pose.p.y, v.pose.p.z - p.pose.p.z) < 1e-6
                ),
                `slab at ${p.pose.p.x.toFixed(2)}, ${p.pose.p.z.toFixed(2)}`
            ).toBe(true);
    }, 120_000);

    it('climbing pitch 1 by input: slower on ice, but a lone beaver gets up it (a cost, not a wall)', () => {
        const times: number[] = [];
        for (const level of [valleyLevel, noIce]) {
            const s = run(level);
            const pl = new Player(s);
            standAt(pl, 146);
            pl.step({}, 20);
            times.push(walkUpRoad(pl, 164));
            expect(routeU(pl.p.x, pl.p.z)).toBeGreaterThanOrEqual(164);
        }
        const [ice, dry] = times;
        console.log(`ice climb: pitch 1 (u 146 to 164) in ${ice} ticks on ice, ${dry} without`);
        // (measured: 635 ticks on ice, 534 without)
        expect(ice).toBeGreaterThan(dry * 1.1);
        expect(ice).toBeLessThan(800);
    }, 120_000);

    it('pitch 2 and stage 6 by input: the climb and the lone carry to the summit are slower on ice, and under a ceiling', () => {
        const climbs: number[] = [];
        const carries: { took: number; step: number; falls: number }[] = [];
        for (const level of [valleyLevel, noIce]) {
            // the climb: pitch 2 (u 176 to 192), empty-handed
            const s = run(level, 6);
            const pl = new Player(s);
            standAt(pl, 176);
            pl.step({}, 20);
            climbs.push(walkUpRoad(pl, 192));
            expect(routeU(pl.p.x, pl.p.z)).toBeGreaterThanOrEqual(192);
            // the carry: the bucket from stage 6's start up pitch 2 to the flower, alone, no planks
            const c = run(level, 6);
            const cp = new Player(c);
            const st = VALLEY_STAGES[6];
            c.physics.place(c.bucket.id, pose(st.bucket.x, st.bucket.y + 0.02, st.bucket.z));
            cp.step({}, 30);
            standAt(cp, routeU(st.bucket.x, st.bucket.z) - 1.1);
            cp.step({}, 20);
            expect(cp.grabBucket(), 'picked up at the stage start').toBe(true);
            cp.pitch = 0;
            cp.step({}, 30);
            const t0 = c.tick;
            // up the road to the ring of stones, then by the flower, look at it and pour
            walkUpRoad(cp, SUMMIT_U - 3);
            const stand = routeToWorld(SUMMIT_U - 2.4, 0);
            expect(cp.walkTo(stand.x, stand.z, 0.3), 'by the flower').toBe(true);
            expect(c.physics.heldIdOf(0), 'still carrying it').toBe(c.bucket.id);
            const f = st.flower!;
            cp.lookAt(f.x, c.player.y + EYE_HEIGHT - 0.3, f.z, 40);
            cp.togglePour();
            for (let i = 0; i < 900 && !c.progress.goalReached; i++) cp.step();
            carries.push({ took: c.tick - t0, step: c.progress.step, falls: c.progress.falls });
        }
        const [ice, dry] = climbs;
        const [iceCarry, dryCarry] = carries;
        console.log(
            `ice pitch 2: climbed (u 176 to 192) in ${ice} ticks on ice, ${dry} without; stage 6 carried in ${iceCarry.took} ticks on ice (stage ${iceCarry.step}), ${dryCarry.took} without (stage ${dryCarry.step})`
        );
        for (const r of carries) {
            expect(r.step, 'the flower drank: the run is won').toBe(7);
            expect(r.falls).toBe(0);
        }
        expect(ice).toBeGreaterThan(dry * 1.1);
        expect(iceCarry.took).toBeGreaterThan(dryCarry.took);
        // (measured, see the log line: ceilings with about 25% margin)
        expect(ice).toBeLessThan(CEIL_PITCH2);
        expect(iceCarry.took).toBeLessThan(CEIL_STAGE6);
    }, 180_000);

    it('stood still on the icy slope, a beaver slides back down, steadily (more than 0.5 m in 2 s, under 1 m/s at 6 s); on the bench, not at all', () => {
        const steep = standStill(valleyLevel, STEEP);
        const bench = standStill(valleyLevel, BENCH);
        const dry = standStill(noIce, STEEP);
        console.log(
            `ice slide: ${steep.back2.toFixed(3)} m in 2 s and ${steep.speed6.toFixed(2)} m/s at 6 s on the steep ice; ${bench.back2.toFixed(3)} m on the bench; ${dry.back2.toFixed(3)} m without ice`
        );
        expect(steep.onIce).toBe(true);
        // (measured: 0.81 m in 2 s, settling at 0.6 m/s)
        expect(steep.back2).toBeGreaterThan(0.5);
        expect(steep.speed6).toBeLessThan(1);
        expect(steep.speed6).toBeGreaterThan(0.2);
        expect(bench.onIce).toBe(false);
        expect(Math.abs(bench.back2)).toBeLessThan(0.05);
        expect(Math.abs(dry.back2)).toBeLessThan(0.05);
    }, 120_000);

    it('a plank laid over the ice is ordinary footing: a beaver standing on it neither slips nor slides', () => {
        const s = run();
        const pl = new Player(s);
        const e = s.entities.find((x) => x.name === 'extra-plank-9')!;
        const w = routeToWorld(STEEP, roadT(STEEP));
        // set-up: the plank laid along the road on the icy slope
        s.physics.place(
            e.id,
            pose(w.x, valleyHeight(w.x, w.z) + 0.12, w.z, quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, Math.PI / 2, 0))
        );
        pl.step({}, 60);
        const plank0 = { ...e.pose.p };
        // a beaver on its middle, standing still
        const top = e.pose.p;
        s.placePlayer(top.x, top.z, ROUTE_YAW, 0);
        const p = s.player;
        p.y = top.y + 0.1;
        s.physics.placeCharacter(p.x, p.y, p.z, 0);
        pl.step({}, 10);
        expect(s.player.onIce, 'on the plank, not on the ice').toBe(false);
        const u0 = routeU(pl.p.x, pl.p.z);
        pl.step({}, 120);
        const slid = u0 - routeU(pl.p.x, pl.p.z);
        console.log(`ice plank: a beaver on the plank slid ${slid.toFixed(3)} m in 2 s`);
        expect(Math.abs(slid)).toBeLessThan(0.05);
        expect(Math.hypot(e.pose.p.x - plank0.x, e.pose.p.z - plank0.z), 'the plank stays').toBeLessThan(0.05);
    }, 120_000);

    it('pin: timber set down on the icy slope holds just as it does without ice', () => {
        const moved: number[] = [];
        for (const level of [valleyLevel, noIce]) {
            const s = run(level);
            const out: number[] = [];
            for (const [name, dt] of [
                ['beam-9', -0.8],
                ['extra-plank-9', 0.8]
            ] as const) {
                const e = s.entities.find((x) => x.name === name)!;
                const w = routeToWorld(STEEP, roadT(STEEP) + dt);
                s.physics.place(
                    e.id,
                    pose(
                        w.x,
                        valleyHeight(w.x, w.z) + 0.15,
                        w.z,
                        quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, Math.PI / 2, 0)
                    )
                );
            }
            for (let i = 0; i < 60; i++) s.step(neutralCommand(s.tick));
            const p0 = ['beam-9', 'extra-plank-9'].map((n) => ({ ...s.entities.find((x) => x.name === n)!.pose.p }));
            for (let i = 0; i < 360; i++) s.step(neutralCommand(s.tick));
            ['beam-9', 'extra-plank-9'].forEach((n, k) => {
                const q = s.entities.find((x) => x.name === n)!.pose.p;
                out.push(Math.hypot(q.x - p0[k].x, q.z - p0[k].z));
            });
            moved.push(...out);
        }
        console.log(
            `ice timber: moved ${moved.map((m) => m.toFixed(3)).join(', ')} m in 6 s (ice: beam, plank; then without)`
        );
        for (const m of moved) expect(m).toBeLessThan(0.05);
        // and the same with and without ice, to the millimetre: the ice does not touch timber
        expect(Math.abs(moved[0] - moved[2])).toBeLessThan(0.001);
        expect(Math.abs(moved[1] - moved[3])).toBeLessThan(0.001);
    }, 120_000);

    it('fair: a lone beaver carries the bucket up the icy pitch with no planks laid and the stage still counts', () => {
        /** By input, from the stage start to the flag (the crevasse bridged); ticks taken and the stage. */
        const carry = (level: LevelDef) => {
            const s = run(level);
            const pl = new Player(s);
            // set-up: the crevasse bridged (two beams), the bucket full at the stage start
            bridge(s, CREVASSE.u, ['beam-9', 'beam-10']);
            // and the ravine (#176) by its designed rope bridge
            ravineBridge(s);
            const st = VALLEY_STAGES[5];
            s.physics.place(s.bucket.id, pose(st.bucket.x, st.bucket.y + 0.02, st.bucket.z));
            pl.step({}, 30);
            standAt(pl, routeU(st.bucket.x, st.bucket.z) - 1.1);
            pl.step({}, 20);
            expect(pl.grabBucket(), 'picked up at the stage start').toBe(true);
            // (looking ahead up the road again, as a carrier does: not down into the bucket)
            pl.pitch = 0;
            pl.step({}, 30);
            const t0 = s.tick;
            // up the icy pitch, across the bench and along the bridge, to the flag
            const lane = ravineLane((u: number) => (Math.abs(u - CREVASSE.u) < 3 ? roadT(CREVASSE.u) : roadT(u)));
            walkUpRoad(pl, CHECKPOINTS[5].u, lane);
            expect(s.physics.heldIdOf(0), 'still carrying it').toBe(s.bucket.id);
            pl.step({ grab: true });
            for (let i = 0; i < 300 && s.progress.step === 5; i++) pl.step();
            return { took: s.tick - t0, step: s.progress.step, falls: s.progress.falls, litres: s.water.volume };
        };
        const ice = carry(valleyLevel);
        const dry = carry(noIce);
        console.log(
            `ice fair: stage start to the flag with the bucket in ${ice.took} ticks on ice (${ice.litres.toFixed(2)} l), ${dry.took} without (${dry.litres.toFixed(2)} l)`
        );
        for (const r of [ice, dry]) {
            expect(r.step, 'the flag counted it').toBe(6);
            expect(r.falls).toBe(0);
        }
        expect(ice.took).toBeGreaterThan(dry.took);
        // (measured, see the log line: a ceiling with a margin)
        expect(ice.took).toBeLessThan(CEIL_FAIR);
    }, 180_000);

    it('the toast, once per run: the first step on ice, not the next', () => {
        const s = run();
        const pl = new Player(s);
        standAt(pl, 147);
        pl.step({}, 10);
        walkUpRoad(pl, 152);
        standAt(pl, 147);
        pl.step({}, 10);
        walkUpRoad(pl, 152);
        expect(s.events.filter((e) => e.text === ICE_TEXT).length).toBe(1);
    }, 120_000);

    it('deterministic: the same commands on the ice give the same beaver, tick by tick', () => {
        const trace = () => {
            const s = run();
            const pl = new Player(s);
            standAt(pl, 148);
            pl.step({}, 5);
            const out: number[] = [];
            for (let k = 0; k < 600; k++) {
                pl.yaw += k % 90 < 45 ? 0.004 : -0.004;
                pl.step({ moveZ: k % 200 < 140 ? 1 : 0, sprint: k % 300 > 250 });
                out.push(pl.p.x, pl.p.y, pl.p.z);
            }
            return out;
        };
        const a = trace();
        const b = trace();
        expect(b).toEqual(a);
    }, 120_000);

    it('online: a guest on the ice slides as the host does, and the guest sees itself where the host has it', async () => {
        // the same stand-still, solo (player 1) and as a guest (player 2, stepped by the host)
        const solo = standStill(valleyLevel, STEEP);
        const hub = new MemoryHub();
        const host = run();
        const hs = await HostSession.start(hub.transport('host'), host, 'valley', 'icey');
        const ad = listGames(hub.channel('lobby', 'watcher'))[0];
        let clock = 0;
        const gsim = new LabSim({ level: valleyLevel, hazards: false });
        const gs = await GuestSession.join(hub.transport('guest'), gsim, ad, { now: () => clock });
        const g: Player = new Player(host, 1, (c) => {
            gs.sendInput(c);
            host.step(neutralCommand(0, host.player.yaw), hs.commandFor(1), [hs.commandFor(2), hs.commandFor(3)]);
            hs.afterStep((slot) => host.interactionIds(slot));
            clock += 1000 / 60;
        });
        g.step({}, 10);
        expect(host.isSlotActive(1)).toBe(true);
        // the host stands well away on the bench; the guest on the steep ice
        const hp = routeToWorld(BENCH, roadT(BENCH));
        host.placePlayer(hp.x, hp.z, ROUTE_YAW, 0);
        standAt(g, STEEP);
        g.step({}, 2);
        expect(host.players[1].onIce).toBe(true);
        const u0 = routeU(g.p.x, g.p.z);
        g.step({}, 120);
        const back2 = u0 - routeU(g.p.x, g.p.z);
        console.log(`ice online: the guest slid ${back2.toFixed(3)} m in 2 s; solo ${solo.back2.toFixed(3)} m`);
        expect(Math.abs(back2 - solo.back2)).toBeLessThan(0.01);
        // the guest's snapshots show its beaver sliding where the host has it: at the newest snapshot's
        // tick, against the host's record of that tick (the codec's 4 mm)
        const hist = new Map<number, { x: number; z: number }>();
        const out = pose();
        const anim = new Float64Array(10);
        const avatar = gsim.entities.find((e) => e.name === 'player2')!;
        let worst = 0;
        let compared = 0;
        for (let k = 0; k < 60; k++) {
            g.step();
            hist.set(host.tick, { x: host.players[1].x, z: host.players[1].z });
            const at = hist.get(gsim.ring.newestTick);
            if (!at || !gsim.ring.sample(avatar.slot, gsim.ring.newestTick / 60, out, anim)) continue;
            worst = Math.max(worst, Math.hypot(out.p.x - at.x, out.p.z - at.z));
            compared++;
        }
        console.log(`ice online: ${compared} snapshots compared, ${(worst * 1000).toFixed(1)} mm apart at worst`);
        expect(compared).toBeGreaterThan(10);
        expect(worst, 'host and guest agree where the sliding guest is').toBeLessThan(0.005);
        gs.leave();
        hs.stop();
    }, 180_000);
});
