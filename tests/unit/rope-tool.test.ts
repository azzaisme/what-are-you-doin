/**
 * The rope tool (Epic 11, #176; ADR 0016), by input in the Timber Yard: a tap ties a rope's first
 * end, it pays out as the beaver walks, a tap ties the other end tight and a hold ties it slack at
 * the length paid out; a hold on a player rope cuts it, a tap ties a knot onto it; Drop lets go;
 * the cap; the prompts. Every action goes through the sanitized command path.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { yardSurfaceY, timberYardLevel } from '../../src/levels/timber-yard.ts';
import { ACTION_DROP, ACTION_ROPE, ACTION_ROPE_ALT, neutralCommand, sanitizeCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { ROPE, knotEnd, knotOf, ropePoints } from '../../src/sim/joints/rope.ts';
import { EYE_HEIGHT, LabSim, ROPE_HOWTO } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { PLAYER_ROPE, unpackRopeHud } from '../../src/sim/rope-tool.ts';
import { ropeHint } from '../../src/ui/rope-hud.ts';
import { pose } from '../../src/voxels/math.ts';
import type { Vec3 } from '../../src/voxels/math.ts';

import { aim } from './bridge-helpers.ts';

beforeAll(() => initPhysics());

/** The yard with beam-0 lying across the gravel pad at (0, 5), the player beside it. */
function yard() {
    const s = new LabSim({ level: timberYardLevel });
    s.fpActive = true;
    const beam = s.entities.find((e) => e.name === 'beam-0')!;
    const gy = yardSurfaceY(0, 5);
    s.physics.place(beam.id, pose(0, gy + 0.1, 5));
    let n = 0;
    let yaw = 0;
    let pitch = 0;
    const step = (c: Partial<PlayerCommand> = {}, k = 1) => {
        for (let i = 0; i < k; i++) s.step(sanitizeCommand({ ...neutralCommand(n++), yaw, pitch, ...c }));
    };
    const eye = () => ({ x: s.players[0].x, y: s.players[0].y + EYE_HEIGHT, z: s.players[0].z });
    /** Stand at (x, z) and look at a point. */
    const standLook = (x: number, z: number, at: Vec3) => {
        s.placePlayer(x, z, 0, 0);
        step({}, 20);
        ({ yaw, pitch } = aim(eye(), at));
        step({}, 2);
    };
    const hud = () => unpackRopeHud(s.interactionIds(0).rope);
    step({}, 60);
    const beamTop = () => {
        const t = s.physics.bodies.get(beam.id)!.body.translation();
        return { x: t.x + 0.6, y: t.y + 0.075, z: t.z };
    };
    return { s, beam, gy, step, standLook, hud, beamTop, eye };
}

const playerRopes = (s: LabSim) => [...s.ropes.ropes()].filter((r) => r.owner === PLAYER_ROPE);

describe('the rope tool by input (#176)', () => {
    it('X on a beam ties the first end; walked out it pays out; X on the ground ties it tight', () => {
        const { s, beam, gy, step, standLook, hud, beamTop } = yard();
        standLook(0.6, 6.3, beamTop());
        expect(hud()).toEqual({ tap: 'tie-first', hold: 'none', out: -1 });
        expect(ropeHint(s.interactionIds(0).rope, 'X', 'Q')).toBe('X to tie a rope');
        step({ action: ACTION_ROPE });
        expect(s.ropeTool.carried[0]).toMatchObject({ end: beam.id, paidOut: expect.any(Number) });
        expect(s.events.some((e) => e.kind === 'rope' && e.text === ROPE_HOWTO)).toBe(true);
        // walk off 4 m: the rope pays out to the hand
        const ground = { x: 0.6, y: gy, z: 10.2 };
        standLook(0.6, 9.4, ground);
        const h = hud();
        expect(h.tap).toBe('tie');
        expect(h.out).toBeGreaterThan(3);
        expect(ropeHint(s.interactionIds(0).rope, 'X', 'Q')).toMatch(
            /^Rope out \d+\.\d m · X to tie it tight · hold X: slack · Q to let go$/
        );
        step({ action: ACTION_ROPE });
        expect(s.ropeTool.carried[0]).toBeNull();
        const ropes = playerRopes(s);
        expect(ropes).toHaveLength(1);
        const r = ropes[0];
        expect(r.a).toBe(beam.id);
        expect(r.b).toBe(GROUND);
        // tight: its length the distance between its ends when tied
        expect(r.length).toBeCloseTo(s.ropes.span(r.id), 1);
        expect(s.events.some((e) => e.kind === 'rope' && e.text === 'Tied.')).toBe(true);
    });

    it('a hold ties it slack: its length is what was paid out (walked out 6 m, tied from 3 m)', () => {
        const { s, gy, step, standLook, beamTop } = yard();
        standLook(0.6, 6.3, beamTop());
        step({ action: ACTION_ROPE });
        standLook(0.6, 11.4, { x: 0.6, y: gy, z: 12.2 });
        const out = s.ropeTool.carried[0]!.paidOut;
        expect(out).toBeGreaterThan(5);
        standLook(0.6, 7.4, { x: 0.6, y: gy, z: 8.2 });
        step({ action: ACTION_ROPE_ALT });
        const [r] = playerRopes(s);
        expect(r.length).toBeCloseTo(out, 6);
        expect(r.length).toBeGreaterThan(s.ropes.span(r.id) + 1.5);
        expect(r.tension).toBe(0);
    });

    it('a hold on a player rope cuts it; a tap ties a knot onto it and starts a rope from there', () => {
        const { s, gy, step, standLook, beamTop } = yard();
        // a rope from the beam to the ground 3 m off, tight
        standLook(0.6, 6.3, beamTop());
        step({ action: ACTION_ROPE });
        standLook(0.6, 8.6, { x: 0.6, y: gy, z: 9.4 });
        step({ action: ACTION_ROPE });
        const [r] = playerRopes(s);
        const [p, q] = s.ropes.ends(r);
        const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 };
        // looking at its middle from the side
        standLook(mid.x + 1.6, mid.z, mid);
        expect(unpackRopeHud(s.interactionIds(0).rope)).toEqual({ tap: 'tie-first', hold: 'cut', out: -1 });
        expect(ropeHint(s.interactionIds(0).rope, 'X', 'Q')).toBe('X to tie a rope · hold X to cut');
        // a tap: a knot on it, and a rope carried from there
        step({ action: ACTION_ROPE });
        const c = s.ropeTool.carried[0]!;
        const k = knotOf(c.end);
        expect(k).toBeGreaterThanOrEqual(0);
        expect(s.ropes.knot(k)!.ropes.size).toBe(2);
        expect(playerRopes(s)).toHaveLength(2);
        // the knot's pieces and the carried one count against the cap
        expect(s.ropeTool.count()).toBe(3);
        step({ action: ACTION_DROP });
        expect(s.ropeTool.carried[0]).toBeNull();
        expect(s.events.some((e) => e.text === 'You let the rope go.')).toBe(true);
        // the knot stays (two ropes on it); a hold on either piece cuts it, and the other comes
        // away with it (the knot left with one rope lets it go)
        step({}, 5);
        const k2 = s.ropes.knot(k)!.p;
        const first = [...s.ropes.knot(k)!.ropes][0];
        const [a] = s.ropes.ends(s.ropes.get(first)!);
        const at = { x: (a.x + k2.x) / 2, y: (a.y + k2.y) / 2, z: (a.z + k2.z) / 2 };
        standLook(at.x + 1.6, at.z, at);
        expect(unpackRopeHud(s.interactionIds(0).rope).hold).toBe('cut');
        step({ action: ACTION_ROPE_ALT });
        expect(playerRopes(s)).toHaveLength(0);
        expect(s.ropes.knotCount).toBe(0);
        expect(s.events.some((e) => e.text === 'You cut the rope.')).toBe(true);
    });

    it('Drop lets go of a carried rope only with empty hands: holding a piece, it drops the piece', () => {
        const { s, beam, step, standLook, beamTop } = yard();
        standLook(0.6, 6.3, beamTop());
        step({ action: ACTION_ROPE });
        // grab the beam (the rope's on it), then Drop: the beam goes, the rope stays carried
        step({ grab: true });
        step({}, 3);
        expect(s.physics.heldIdOf(0)).toBe(beam.id);
        expect(ropeHint(s.interactionIds(0).rope, 'X', 'Q', false)).not.toMatch(/let go/);
        step({ action: ACTION_DROP });
        expect(s.physics.heldIdOf(0)).toBe(-1);
        expect(s.ropeTool.carried[0]).not.toBeNull();
        step({ action: ACTION_DROP });
        expect(s.ropeTool.carried[0]).toBeNull();
    });

    it('walked past 25 m the rope runs out and is let go; tied to the same piece it is refused', () => {
        const { s, beam, step, standLook, beamTop } = yard();
        standLook(0.6, 6.3, beamTop());
        step({ action: ACTION_ROPE });
        // the same piece again: refused
        expect(unpackRopeHud(s.interactionIds(0).rope).tap).toBe('same-piece');
        step({ action: ACTION_ROPE });
        expect(s.ropeTool.carried[0]!.end).toBe(beam.id);
        expect(playerRopes(s)).toHaveLength(0);
        // off across the creek, further than a rope reaches (the yard is 56 m: diagonally)
        s.placePlayer(-18, -16, 0, 0);
        step({}, 3);
        const t = s.physics.bodies.get(beam.id)!.body.translation();
        expect(Math.hypot(s.players[0].x - t.x, s.players[0].z - t.z)).toBeGreaterThan(ROPE.maxLength + 1);
        expect(s.ropeTool.carried[0]).toBeNull();
        expect(s.events.some((e) => e.text === `The rope runs out (${ROPE.maxLength} m): you let it go.`)).toBe(true);
    });

    it('out of rope at the cap (ROPE.maxTotal): the prompt says so and a tap ties nothing', () => {
        const { s, gy, step, standLook, beamTop } = yard();
        for (let i = 0; s.ropeTool.count() < ROPE.maxTotal; i++)
            s.ropes.tie(
                GROUND,
                { x: -10 + i * 0.2, y: gy + 1, z: 2 },
                GROUND,
                { x: -10 + i * 0.2, y: gy + 1, z: 3 },
                1.2,
                PLAYER_ROPE
            );
        standLook(0.6, 6.3, beamTop());
        expect(unpackRopeHud(s.interactionIds(0).rope).tap).toBe('limit');
        expect(ropeHint(s.interactionIds(0).rope, 'X', 'Q')).toBe('no rope: out of rope');
        step({ action: ACTION_ROPE });
        expect(s.ropeTool.carried[0] ?? null).toBeNull();
        expect(s.ropeTool.count()).toBe(ROPE.maxTotal);
    });

    /**
     * A player cable slung ground to ground along z at x, `y` up, from z0 to z1, knotted `n` times
     * along it (set-up): its knots and segments, from z0 on.
     */
    function cable(s: LabSim, x: number, z0: number, z1: number, y: number, n: number) {
        let rest = s.ropes.tie(GROUND, { x, y, z: z0 }, GROUND, { x, y, z: z1 }, z1 - z0, PLAYER_ROPE);
        const segs = [rest];
        const knots: number[] = [];
        for (let i = 0; i < n; i++) {
            const k = s.ropes.tieOnto(rest, 1 / (n + 1 - i));
            expect(k).toBeGreaterThanOrEqual(0);
            knots.push(k);
            rest = [...s.ropes.ropes()].find((r) => r.a === knotEnd(k))!.id;
            segs.push(rest);
        }
        return { knots, segs };
    }
    /** A segment's middle, where the beaver looks at it from 1.6 m to its +x side. */
    const midOf = (s: LabSim, id: number) => {
        const [p, q] = s.ropes.ends(s.ropes.get(id)!);
        return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 };
    };

    it('a knot onto a rope between two knots of one group counts that group once (#181: refused at 16, not 32)', () => {
        const { s, gy, step, standLook, hud } = yard();
        // 31 knots in one group: one more is the cap, and allowed
        const a = cable(s, -2, 8, 16, gy + 1.4, ROPE.maxGroupKnots - 1);
        step({}, 5);
        const at = midOf(s, a.segs[15]);
        standLook(at.x + 1.6, at.z, at);
        expect(hud().tap).toBe('tie-first');
        step({ action: ACTION_ROPE });
        expect(s.ropeTool.carried[0], 'a knot tied, a rope carried from it').toBeTruthy();
        expect(s.ropes.groupSize(a.knots[0])).toBe(ROPE.maxGroupKnots);
        step({ action: ACTION_DROP });
        // at the cap: the next is refused
        const at2 = midOf(s, a.segs[5]);
        standLook(at2.x + 1.6, at2.z, at2);
        expect(hud().tap).toBe('knots');
    });

    it("tying a rope's second end onto a rope counts the carried end's knot group with the rope's (#181: 23 + 23 made 47)", () => {
        const { s, gy, step, standLook, hud } = yard();
        const a = cable(s, -2, 8, 14, gy + 1.4, 20);
        const big = cable(s, 2, 8, 14, gy + 1.4, 20);
        const small = cable(s, 6, 8, 14, gy + 1.4, 5);
        step({}, 5);
        // a rope started from a knot on the first cable (its group: 21)
        const at = midOf(s, a.segs[10]);
        standLook(at.x + 1.6, at.z, at);
        step({ action: ACTION_ROPE });
        const c = s.ropeTool.carried[0]!;
        expect(s.ropes.groupSize(knotOf(c.end))).toBe(21);
        // onto the second (20): 21 + 20 + its new knot is over the cap, refused, still carried
        const at2 = midOf(s, big.segs[10]);
        standLook(at2.x + 1.6, at2.z, at2);
        expect(hud().tap).toBe('knots');
        const n = s.ropes.size;
        step({ action: ACTION_ROPE });
        expect(s.ropeTool.carried[0]).toBeTruthy();
        expect(s.ropes.size).toBe(n);
        // onto the third (5): 27, tied
        const at3 = midOf(s, small.segs[3]);
        standLook(at3.x + 1.6, at3.z, at3);
        expect(hud().tap).toBe('tie');
        step({ action: ACTION_ROPE });
        expect(s.ropeTool.carried[0] ?? null).toBeNull();
        expect(s.ropes.groupSize(small.knots[0])).toBe(27);
    });

    it('at the cap, a knot is two more ropes to start and one more to end with: a piece is still one', () => {
        const { s, gy, step, standLook, hud, beamTop } = yard();
        const a = cable(s, -2, 8, 14, gy + 1.4, 1);
        const fill = (to: number) => {
            for (let i = 0; s.ropeTool.count() < to; i++)
                s.ropes.tie(
                    GROUND,
                    { x: -10 + i * 0.2, y: gy + 1, z: 2 },
                    GROUND,
                    { x: -10 + i * 0.2, y: gy + 1, z: 3 },
                    1.2,
                    PLAYER_ROPE
                );
        };
        // one short of the cap: a rope from the beam starts (one more), one from a knot doesn't (two)
        fill(ROPE.maxTotal - 1);
        step({}, 5);
        const at = midOf(s, a.segs[0]);
        standLook(at.x + 1.6, at.z, at);
        expect(hud().tap).toBe('limit');
        standLook(0.6, 6.3, beamTop());
        expect(hud().tap).toBe('tie-first');
        step({ action: ACTION_ROPE });
        expect(s.ropeTool.count()).toBe(ROPE.maxTotal);
        // carrying at the cap: its other end onto the ground ties (the carried one becomes it), onto
        // a rope doesn't (its knot splits that rope: one more)
        standLook(at.x + 1.6, at.z, at);
        expect(hud().tap).toBe('limit');
        standLook(0.6, 7.4, { x: 0.6, y: gy, z: 8.2 });
        expect(hud().tap).toBe('tie');
    });

    it("someone else's rope (the winch's) can't be cut or knotted", () => {
        const { s, gy, step, standLook } = yard();
        const id = s.ropes.tie(GROUND, { x: -2, y: gy + 1.2, z: 8 }, GROUND, { x: 2, y: gy + 1.2, z: 8 }, 4.2, 'winch');
        const [p, q] = s.ropes.ends(s.ropes.get(id)!);
        // its middle as it hangs
        const mid = ropePoints(p, q, 4.2)[4];
        standLook(mid.x, mid.z + 1.6, mid);
        expect(unpackRopeHud(s.interactionIds(0).rope)).toEqual({
            tap: 'not-player-rope',
            hold: 'not-player-rope',
            out: -1
        });
        step({ action: ACTION_ROPE_ALT });
        step({ action: ACTION_ROPE });
        expect(s.ropes.get(id)).toBeDefined();
        expect(s.ropes.knotCount).toBe(0);
    });
});
