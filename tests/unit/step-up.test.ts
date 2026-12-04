/**
 * The character's own step-up (PhysicsWorld.moveCharacter, Epic 5): the same at every walking
 * speed, as high as CHARACTER.stepHeight empty-handed and CHARACTER.stepHeightBucket with the
 * bucket, from a quarter of a walk up (STEP_MIN_WISH). Rapier's autostep alone lifted nothing at a
 * stroll (a 0.19 m step was climbed only from moveZ 0.6 up, and 0.25 m at no speed). A sprint is
 * reported, not judged: momentum carries a beaver over a little more (the ruling: measured).
 *
 * Setup (placed, and said so): a level timber floor built in the timber yard, a step of a given
 * height on it, and the beaver set down on the floor 1.2 m short of the step's face, facing it.
 * The bucket, when carried, is set on the floor beside the beaver and picked up by input. Then
 * the beaver walks at the step by input only.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { timberYardLevel } from '../../src/levels/timber-yard.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { CHARACTER, initPhysics } from '../../src/sim/physics/world.ts';
import { pose } from '../../src/voxels/math.ts';

import { Player } from './play.ts';

beforeAll(() => initPhysics());

/** Where the floor is built (a clear patch of the yard) and the beaver starts. */
const X0 = 6;
const Z0 = 9;
/** The step's face, ahead of the beaver (yaw 0 walks along -z). */
const FACE = Z0 - 1.2;
/** How long it walks at the step (ticks): 4 s, past it from a stroll at moveZ 0.3 (0.66 m/s). */
const WALK = 240;

export interface StepRun {
    /** It stood on the step's top with its middle over the step. */
    up: boolean;
    /** The tick that first happened, or -1. */
    at: number;
    /** How far along it got past the face (m; negative: short of it). */
    past: number;
    /** It still held the bucket at the end (when it set out with it). */
    held: boolean;
    /** Once its feet went up (5 cm in a tick), how far they sank back before it was on the step (m). */
    sag: number;
}

/**
 * The beaver walks at a step `h` m high, at `moveZ` (sprinting if `sprint`), with the bucket in
 * hand if `bucket`.
 */
export function walkAtStep(h: number, moveZ: number, bucket = false, sprint = false): StepRun {
    const s = new LabSim({ level: timberYardLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    // the floor: 4 m wide, 6 m long, its top level 0.5 m over the highest terrain under it
    let top = -Infinity;
    for (let x = X0 - 2; x <= X0 + 2; x += 0.5)
        for (let z = Z0 - 4.5; z <= Z0 + 1.5; z += 0.5) top = Math.max(top, timberYardLevel.terrainHeight(x, z));
    const F = top + 0.5;
    s.physics.addStatic(RAPIER.ColliderDesc.cuboid(2, 1, 3).setTranslation(X0, F - 1, Z0 - 1.5));
    // the step: 3 m wide, 1.5 m deep, its top h over the floor
    s.physics.addStatic(RAPIER.ColliderDesc.cuboid(1.5, h / 2, 0.75).setTranslation(X0, F + h / 2, FACE - 0.75));
    s.placePlayer(X0, Z0, 0);
    // (placePlayer finds the terrain's ground: set it on the floor)
    const p = s.players[0];
    p.y = F + 0.05;
    s.physics.placeCharacter(p.x, p.y, p.z, 0);
    const pl = new Player(s);
    pl.yaw = 0;
    pl.step({}, 20);
    if (bucket) {
        s.physics.place(s.bucket.id, pose(X0 + 0.9, F + 0.02, Z0));
        pl.step({}, 20);
        expect(pl.grabBucket(), 'picked up the bucket').toBe(true);
        pl.lookAt(X0, F + EYE_HEIGHT, FACE - 5, 30);
        pl.step({}, 60);
    }
    const run: StepRun = { up: false, at: -1, past: 0, held: false, sag: 0 };
    let popped = -Infinity;
    // (to 1 m onto the step at most: it is 1.5 m deep, and the floor ends 2 m past it)
    for (let k = 0; k < WALK && s.player.z > FACE - 1; k++) {
        const y0 = s.player.y;
        pl.step({ moveZ, sprint });
        const q = s.player;
        if (q.y - y0 > 0.05) popped = Math.max(popped, q.y);
        if (!run.up && popped > -Infinity) run.sag = Math.max(run.sag, popped - q.y);
        if (!run.up && q.z < FACE - 0.1 && q.y > F + h - 0.03) {
            run.up = true;
            run.at = k;
        }
    }
    run.past = FACE - s.player.z;
    run.held = s.physics.heldIdOf(0) === s.bucket.id;
    return run;
}

const SPEEDS = [0.3, 0.5, 0.7, 1.0];
const LOW = [0.1, 0.15, 0.2, 0.25, 0.3];

describe('the step-up is the same at every walking speed (Epic 5)', () => {
    it(`empty-handed: every step from 0.10 to 0.30 m is walked up at moveZ 0.3 to 1.0, and ${CHARACTER.stepHeight} m too`, () => {
        const rows: string[] = [];
        const missed: string[] = [];
        for (const h of [...LOW, CHARACTER.stepHeight])
            for (const mz of SPEEDS) {
                const r = walkAtStep(h, mz);
                rows.push(
                    `${h.toFixed(2)} m, moveZ ${mz}: ${r.up ? `up at tick ${r.at}` : `not up (${r.past.toFixed(2)} m past)`}`
                );
                if (!r.up) missed.push(`${h} @ ${mz}`);
            }
        console.log(`step table, empty-handed:\n${rows.join('\n')}`);
        expect(missed).toEqual([]);
    }, 600_000);

    it(`empty-handed: a step of 0.36 m (over ${CHARACTER.stepHeight}) is not walked up, at any of those speeds`, () => {
        const up = SPEEDS.filter((mz) => walkAtStep(0.36, mz).up);
        expect(up).toEqual([]);
    }, 300_000);

    it(`with the bucket, at moveZ 0.5: 0.20 and 0.23 m are walked up, still holding it`, () => {
        for (const h of [0.2, 0.23]) {
            const r = walkAtStep(h, 0.5, true);
            console.log(`bucket, ${h} m at moveZ 0.5: ${r.up ? `up at tick ${r.at}` : 'not up'}, held ${r.held}`);
            expect(r.up, `${h} m`).toBe(true);
            expect(r.held, `still holding it after ${h} m`).toBe(true);
        }
    }, 300_000);

    it(`with the bucket, 0.30 m is refused (over ${CHARACTER.stepHeightBucket}) where the same step is walked up empty-handed`, () => {
        const empty = walkAtStep(0.3, 0.5);
        const loaded = walkAtStep(0.3, 0.5, true);
        console.log(
            `0.30 m at moveZ 0.5: empty-handed ${empty.up ? `up at ${empty.at}` : 'not up'}; with the bucket ${
                loaded.up ? `up at ${loaded.at}` : `not up (${loaded.past.toFixed(2)} m past the face)`
            }, held ${loaded.held}`
        );
        expect(empty.up, 'empty-handed').toBe(true);
        expect(loaded.held, 'it still holds the bucket (the refusal is the step, not a dropped bucket)').toBe(true);
        expect(loaded.up, 'with the bucket').toBe(false);
    }, 300_000);

    it(`sprinting (reported): the highest step taken at a sprint, with the bucket and without; with the bucket, never the works' 0.45 m risers`, () => {
        const highest = (bucket: boolean) => {
            let best = 0;
            for (let h = 0.2; h <= 0.4501; h += 0.01) if (walkAtStep(h, 1, bucket, true).up) best = h;
            return best;
        };
        const loaded = highest(true);
        const empty = highest(false);
        // (before: 0.39 m both ways, Rapier's autostep alone)
        console.log(
            `sprinting: the highest step taken with the bucket ${loaded.toFixed(2)} m, empty-handed ${empty.toFixed(2)} m`
        );
        expect(loaded, 'with the bucket: under the works risers (works-winch.test.ts)').toBeLessThan(0.45);
        expect(walkAtStep(0.45, 1, true, true).up, 'the bucket sprinted at a 0.45 m step').toBe(false);
    }, 600_000);

    it(`stepping up, its feet stay at the step's top while it walks on over the edge (moveZ 0.3, 0.25 m): they don't sink back`, () => {
        const r = walkAtStep(0.25, 0.3);
        console.log(
            `0.25 m at moveZ 0.3: up at ${r.at}, the feet sank back ${(r.sag * 100).toFixed(1)} cm on the way over`
        );
        expect(r.up).toBe(true);
        expect(r.sag).toBeLessThan(0.01);
    }, 300_000);

    it(`a shuffle (moveZ 0.2, under a quarter of a walk) doesn't step up a 0.20 m step; moveZ 0.3 does`, () => {
        expect(walkAtStep(0.2, 0.2).up, 'moveZ 0.2').toBe(false);
        expect(walkAtStep(0.2, 0.3).up, 'moveZ 0.3').toBe(true);
    }, 300_000);
});
