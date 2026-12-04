/**
 * The rope tool proved in the Timber Yard (#176): a deck of planks hung in the creek gap on six ropes
 * tied by input (a 2.4 m plank can't span the 2.6 m between the abutments: only the ropes hold it), and
 * a beaver carrying a beam walks out onto it. Measured: the ropes' pull against the weight they
 * carry, how far the plank gives, and that nothing parts.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { BRIDGE, BRIDGE_X, timberYardLevel } from '../../src/levels/timber-yard.ts';
import { ACTION_ROPE, neutralCommand, sanitizeCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { ROPE } from '../../src/sim/joints/rope.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { CHARACTER, GRAVITY, initPhysics } from '../../src/sim/physics/world.ts';
import { PLAYER_ROPE } from '../../src/sim/rope-tool.ts';
import { pose, quatFromYawPitchRoll, quatRotate } from '../../src/voxels/math.ts';
import type { Vec3 } from '../../src/voxels/math.ts';

import { FLAT_ALONG_Z, aim, hammerAt } from './bridge-helpers.ts';

beforeAll(() => initPhysics());

describe('the rope tool in the Timber Yard (#176)', () => {
    it('six ropes tied by input hang a deck in the creek gap; a beaver carrying a beam walks onto it and it holds', () => {
        const s = new LabSim({ level: timberYardLevel });
        s.fpActive = true;
        let n = 0;
        let yaw = 0;
        let pitch = 0;
        let moveZ = 0;
        const step = (c: Partial<PlayerCommand> = {}, k = 1) => {
            for (let i = 0; i < k; i++) s.step(sanitizeCommand({ ...neutralCommand(n++), yaw, pitch, moveZ, ...c }));
        };
        step({}, 30);
        // the abutments' tops (a ray down at each face)
        const topAt = (z: number) => {
            const hit = s.physics.world.castRay(
                new RAPIER.Ray({ x: BRIDGE_X, y: 6, z }, { x: 0, y: -1, z: 0 }),
                10,
                true
            );
            return 6 - hit!.timeOfImpact;
        };
        const nearTop = topAt(BRIDGE.nearFace + 0.2);
        const farTop = topAt(BRIDGE.farFace - 0.2);
        // the deck across the gap, 0.45 m below the tops, propped while it is built: two planks side by
        // side, nailed under two laid across them near the ends (outriggers: the ropes hang from their
        // tips, 2.2 m apart, so the deck can't roll; hung from a single 0.2 m plank's edges a beaver
        // standing on it, its weight a metre up, rolled it over)
        const plank = s.entities.find((e) => e.name === 'plank')!;
        const plank2 = s.entities.find((e) => e.name === 'extra-plank-0')!;
        const crossN = s.entities.find((e) => e.name === 'extra-plank-1')!;
        const crossF = s.entities.find((e) => e.name === 'extra-plank-2')!;
        const y = Math.min(nearTop, farTop) - 0.45;
        s.physics.place(plank.id, pose(BRIDGE_X - 0.105, y, BRIDGE.zc, FLAT_ALONG_Z));
        s.physics.place(plank2.id, pose(BRIDGE_X + 0.105, y, BRIDGE.zc, FLAT_ALONG_Z));
        const flat = quatFromYawPitchRoll(0, Math.PI / 2, 0);
        // (a third of a metre either side of the middle: further out the near one grazes a rise in the
        // creek bed below the near abutment, which then carries part of the deck)
        s.physics.place(crossN.id, pose(BRIDGE_X, y + 0.101, BRIDGE.zc + 0.33, flat));
        s.physics.place(crossF.id, pose(BRIDGE_X, y + 0.101, BRIDGE.zc - 0.33, flat));
        const prop = s.physics.addStatic(
            RAPIER.ColliderDesc.cuboid(0.4, 0.4, 0.9).setTranslation(BRIDGE_X, y - 0.05 - 0.4 - 0.002, BRIDGE.zc)
        );
        step({}, 30);
        for (const z of [BRIDGE.zc + 0.33, BRIDGE.zc - 0.33])
            for (const dx of [-0.16, -0.06, 0.06, 0.16])
                hammerAt(s.joints, { x: BRIDGE_X + dx, y: y + 0.15, z }, s.tick);
        // each outrigger fastened to both deck planks
        expect(s.joints.graph.size).toBe(4);
        expect(s.joints.graph.nailCount).toBe(8);
        const deck = [plank.id, plank2.id, crossN.id, crossF.id];
        const eye = () => ({ x: s.players[0].x, y: s.players[0].y + EYE_HEIGHT, z: s.players[0].z });
        const look = (at: Vec3) => {
            ({ yaw, pitch } = aim(eye(), at));
            step({}, 3);
        };
        const beam = s.entities.find((e) => e.name === 'beam-0')!;
        const plankTop = () => s.physics.bodies.get(plank.id)!.body.translation().y + 0.05;
        // each end: two ropes from near the plank's edges up to the abutment's top, splayed out
        /** From the bank, walk out onto the abutment to `z` (facing the creek), by input. */
        const walkOut = (x: number, bank: number, dir: 1 | -1, z: number) => {
            s.placePlayer(x, bank + dir * 0.8, 0, 0);
            step({}, 20);
            yaw = dir > 0 ? 0 : Math.PI;
            pitch = 0;
            for (let k = 0; k < 400 && dir * (s.players[0].z - z) > 0; k++) {
                moveZ = dir * (s.players[0].z - z) > 0.3 ? 0.5 : 0.2;
                step();
            }
            moveZ = 0;
            step({}, 20);
        };
        const tieEnd = (dir: 1 | -1, top: number, face: number, bank: number, cross: number) => {
            for (const side of [-1, 1]) {
                // at the edge, to see past it down to the outrigger's tip
                walkOut(BRIDGE_X + side * 0.5, bank, dir, face + dir * 0.25);
                expect(s.players[0].y).toBeGreaterThan(top - 0.05);
                // its tip, wherever it settled (the ray meets its top face on the way to its centre line)
                const b = s.physics.bodies.get(cross)!.body;
                const tip = quatRotate(b.rotation(), side * 1.1, 0, 0, { x: 0, y: 0, z: 0 });
                const c = b.translation();
                look({ x: c.x + tip.x, y: c.y + tip.y, z: c.z + tip.z });
                expect(s.ropeTool.preview(eye(), yaw, pitch, 0, false).kind).toBe('tie-first');
                step({ action: ACTION_ROPE });
                expect(s.ropeTool.carried[0]!.end).toBe(cross);
                look({ x: BRIDGE_X + side * 1.15, y: top, z: face + dir * 0.08 });
                expect(s.ropeTool.preview(eye(), yaw, pitch, 0, false).kind).toBe('tie');
                step({ action: ACTION_ROPE });
            }
            // and the deck's end, from the middle of the edge (so stepping onto the end can't tip it)
            walkOut(BRIDGE_X, bank, dir, face + dir * 0.25);
            look({ x: BRIDGE_X - 0.06, y: plankTop(), z: BRIDGE.zc + dir * 1.12 });
            expect(s.ropeTool.preview(eye(), yaw, pitch, 0, false).kind).toBe('tie-first');
            step({ action: ACTION_ROPE });
            expect(s.ropeTool.carried[0]!.end).toBe(plank.id);
            look({ x: BRIDGE_X - 0.06, y: top, z: face + dir * 0.08 });
            expect(s.ropeTool.preview(eye(), yaw, pitch, 0, false).kind).toBe('tie');
            step({ action: ACTION_ROPE });
        };
        tieEnd(1, nearTop, BRIDGE.nearFace, BRIDGE.nearEdge, crossN.id);
        tieEnd(-1, farTop, BRIDGE.farFace, BRIDGE.farEdge, crossF.id);
        const ropes = [...s.ropes.ropes()].filter((r) => r.owner === PLAYER_ROPE);
        expect(ropes).toHaveLength(6);
        for (const r of ropes) expect(deck).toContain(r.a);
        // the prop away: the ropes take the plank
        s.physics.world.removeCollider(prop, true);
        const y0 = s.physics.bodies.get(plank.id)!.body.translation().y;
        step({}, 120);
        const hung = s.physics.bodies.get(plank.id)!.body.translation().y;
        const plankW = [plank.id, plank2.id, crossN.id, crossF.id].reduce(
            (w, id) => w + s.physics.bodies.get(id)!.body.mass() * GRAVITY,
            0
        );
        const up = () =>
            ropes.reduce((sum, r) => {
                const [p, q] = s.ropes.ends(r);
                return sum + (r.tension * (q.y - p.y)) / Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
            }, 0);
        const upEmpty = up();
        // beam-0 lies across the near abutment's top; a beaver walks up, takes it, and steps down
        // onto the plank with it
        s.physics.place(beam.id, pose(BRIDGE_X, nearTop + 0.09, BRIDGE.nearFace + 0.45));
        step({}, 30);
        // (over the left deck plank: its weight goes to what is straight under it, not the gap between)
        walkOut(BRIDGE_X - 0.06, BRIDGE.nearEdge, 1, BRIDGE.nearFace + 0.95);
        // grabbed at its middle, so it is carried centred over the narrow deck
        look({ x: BRIDGE_X, y: nearTop + 0.16, z: BRIDGE.nearFace + 0.45 });
        step({ grab: true });
        step({}, 20);
        expect(s.physics.heldIdOf(0)).toBe(beam.id);
        // walk out (facing the far bank, looking up a little: the beam carried high, clear of the
        // abutment) and stop over the middle
        yaw = 0;
        pitch = 0.45;
        // (over the near outrigger: a step)
        for (let k = 0; k < 600 && s.players[0].z > BRIDGE.zc + 0.05; k++) {
            moveZ = s.players[0].z > BRIDGE.zc + 0.4 ? 0.6 : 0.25;
            // out over the gap, the beam is carried level again (low, over the deck)
            if (s.players[0].z < BRIDGE.nearFace - 0.3) pitch = 0;
            step();
        }
        moveZ = 0;
        step({}, 180);
        const p = s.players[0];
        const onPlank = Math.abs(p.z - BRIDGE.zc) < 0.6 && p.y > y - 0.2;
        const loaded = s.physics.bodies.get(plank.id)!.body.translation().y;
        let upLoaded = 0;
        for (let k = 0; k < 60; k++) {
            step();
            upLoaded += up() / 60;
        }
        const W = plankW + (CHARACTER.mass + s.physics.bodies.get(beam.id)!.body.mass()) * GRAVITY;
        const snapped = s.events.filter((e) => e.kind === 'rope' && e.text.startsWith('Snap')).length;
        console.log(
            `yard: a deck (two planks nailed under two outriggers) on six ropes tied by input dropped ${((y0 - hung) * 1000).toFixed(1)} mm off its prop; the ropes hold up ${upEmpty.toFixed(0)} N (its weight ${plankW.toFixed(0)} N). ` +
                `A beaver with beam-0 over the middle (z ${p.z.toFixed(2)}, ${onPlank ? 'on it' : 'NOT on it'}): it sits ${((hung - loaded) * 1000).toFixed(0)} mm lower, the ropes hold up ${upLoaded.toFixed(0)} N of ${W.toFixed(0)} N (${(((upLoaded - upEmpty) / (W - plankW)) * 100).toFixed(0)} % of what it adds); most tension ${Math.max(...ropes.map((r) => r.tension)).toFixed(0)} N (strength ${ROPE.strength} N); ${snapped} snapped`
        );
        expect(onPlank).toBe(true);
        expect(s.physics.heldIdOf(0)).toBe(beam.id);
        expect(snapped).toBe(0);
        expect(s.ropes.size).toBe(6);
        expect(Math.abs(upEmpty - plankW) / plankW).toBeLessThan(0.05);
        // what the beaver and the beam add, the ropes add (the band breaking.test.ts holds a beaver's
        // weight on nailed beams to)
        const added = (upLoaded - upEmpty) / (W - plankW);
        expect(added).toBeGreaterThan(0.9);
        expect(added).toBeLessThan(1.1);
        // it gives a little and holds: well clear of the creek
        expect(hung - loaded).toBeLessThan(0.25);
    }, 60_000);
});
