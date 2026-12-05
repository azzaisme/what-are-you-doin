/**
 * Setting the bucket down mid-swing (Epic 9, after Epic 10's stage-6 flag): carried at a walk, it
 * stops dead and is set down at once. The hand steadies it, then lowers it, and lets go once it has
 * stopped swinging (SET_DOWN), so a quick set-down spills nothing. Set-up only places the beaver
 * and the bucket on the bench past the crevasse; the pickup, walk, stop and set-down are by input.
 */

import { beforeAll, describe, expect, it } from 'vitest';

import { CHECKPOINTS, roadT, routeToWorld, valleyHeight, valleyLevel } from '../../src/levels/valley.ts';
import { ACTION_DROP, neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { pose, quatFromYawPitchRoll } from '../../src/voxels/math.ts';

import { Player } from './play.ts';

beforeAll(() => initPhysics());

/** The bucket's tilt from upright (degrees). */
function tilt(s: LabSim): number {
    const q = s.bucket.pose.q;
    return (Math.acos(Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z))) * 180) / Math.PI;
}

/**
 * On the stage-6 bench, 1.5 m short of its flag: the beaver (set-up) facing up the road with the
 * bucket on the ground in front, picks it up (input), looks ahead at `pitch` and lets it settle.
 */
function onTheBench(pitch: number): { s: LabSim; pl: Player } {
    const s = new LabSim({ level: valleyLevel });
    s.step(neutralCommand(0));
    s.fpActive = true;
    const u = CHECKPOINTS[5].u - 1.5;
    const at = routeToWorld(u, roadT(u));
    const ahead = routeToWorld(u + 10, roadT(u + 10));
    const yaw = Math.atan2(-(ahead.x - at.x), -(ahead.z - at.z));
    s.placePlayer(at.x, at.z, yaw);
    const b = { x: at.x - Math.sin(yaw) * 0.9, z: at.z - Math.cos(yaw) * 0.9 };
    s.physics.place(s.bucket.id, pose(b.x, valleyHeight(b.x, b.z) + 0.05, b.z, quatFromYawPitchRoll(0, 0, 0)));
    const pl = new Player(s);
    pl.yaw = yaw;
    pl.step({}, 30);
    expect(pl.grabBucket(), 'picked up').toBe(true);
    pl.lookAt(ahead.x, s.player.y + EYE_HEIGHT, ahead.z, 30);
    pl.pitch = pitch;
    pl.step({}, 120);
    expect(s.water.volume, 'full').toBeCloseTo(10, 6);
    return { s, pl };
}

/** Lets go (`letGo`) and steps until the bucket is out of the hands and still (or 4 s). */
function setDown(s: LabSim, pl: Player, letGo: Partial<PlayerCommand>) {
    const v0 = s.water.volume;
    pl.step(letGo);
    let released = -1;
    let maxTilt = 0;
    for (let k = 0; k < 240; k++) {
        pl.step();
        if (released < 0 && s.physics.heldIdOf(0) < 0) released = k + 1;
        maxTilt = Math.max(maxTilt, tilt(s));
    }
    return { lost: v0 - s.water.volume, released, maxTilt, tilt: tilt(s), held: s.physics.heldIdOf(0) };
}

describe('setting the bucket down mid-swing (Epic 9, stage-6 flag)', () => {
    it('walk at moveZ 0.6, stop dead and set it down at once: nothing spilt, upright, out of the hands', () => {
        // (Epic 10's carry looks level, pitch 0; looking down, it hangs lower and lands sooner)
        const runs: { name: string; r: ReturnType<typeof setDown> }[] = [];
        for (const pitch of [0, -0.3, -0.6])
            for (const walk of [60, 90, 120, 180]) {
                const { s, pl } = onTheBench(pitch);
                pl.step({ moveZ: 0.6 }, walk);
                runs.push({
                    name: `pitch ${pitch}, walked ${(walk / 60).toFixed(1)} s`,
                    r: setDown(s, pl, { grab: true })
                });
            }
        console.log(
            runs
                .map(
                    ({ name, r }) =>
                        `${name}: lost ${r.lost.toFixed(3)} L, set down in ${r.released} ticks, swung to ${r.maxTilt.toFixed(0)} deg, rests at ${r.tilt.toFixed(1)} deg`
                )
                .join('\n')
        );
        expect(Math.max(...runs.map(({ r }) => r.lost)), 'the most spilt setting it down (L)').toBe(0);
        for (const { name, r } of runs) {
            expect(r.held, `${name}: set down`).toBe(-1);
            expect(r.tilt, `${name}: rests upright`).toBeLessThan(15);
            // (steadied, lowered and let go within 2 s)
            expect(r.released, `${name}: set down in time`).toBeLessThanOrEqual(120);
        }
    }, 300_000);

    it('a bucket already hanging still is set down without the wait, and keeps its water', () => {
        const { s, pl } = onTheBench(0);
        pl.step({}, 120);
        const r = setDown(s, pl, { grab: true });
        console.log(`hanging still: set down in ${r.released} ticks, lost ${r.lost.toFixed(3)} L`);
        expect(r.held).toBe(-1);
        expect(r.lost).toBe(0);
        // (no steadying: lowered at once, the hand easing in; 45 ticks before the steadied set-down,
        // 62 with it, the ease and the wait for it to stop swinging once down)
        expect(r.released, 'lowered at once (no steadying)').toBeLessThanOrEqual(65);
    }, 120_000);

    it('a drop (Q) is still a drop: out of the hands at once, mid-swing', () => {
        const { s, pl } = onTheBench(0);
        pl.step({ moveZ: 0.6 }, 120);
        const r = setDown(s, pl, { action: ACTION_DROP });
        console.log(`dropped: out of the hands in ${r.released} ticks, lost ${r.lost.toFixed(3)} L`);
        expect(r.released, 'let go at once').toBe(1);
    }, 120_000);

    it('is deterministic: the same commands set it down the same', () => {
        const run = () => {
            const { s, pl } = onTheBench(-0.3);
            pl.step({ moveZ: 0.6 }, 120);
            const r = setDown(s, pl, { grab: true });
            const p = s.bucket.pose;
            return [r.released, s.water.volume, p.p.x, p.p.y, p.p.z, p.q.x, p.q.y, p.q.z, p.q.w];
        };
        expect(run()).toEqual(run());
    }, 120_000);
});
