/**
 * Ropes (Epic 5, #52; for Epic 8's #75): taut-only lines with a known tension, a breaking load,
 * and a length a winch can change.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { SIM_DT } from '../../src/sim/clock.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { JointSystem } from '../../src/sim/joints/joints.ts';
import type { RopeEvent } from '../../src/sim/joints/rope.ts';
import { ROPE, RopeSystem, knotEnd, knotOf, ropePoints, ropeSag, ropeStrain } from '../../src/sim/joints/rope.ts';
import { GRAVITY, PhysicsWorld, initPhysics } from '../../src/sim/physics/world.ts';
import { pose } from '../../src/voxels/math.ts';

import { hammerAt } from './bridge-helpers.ts';

beforeAll(() => initPhysics());

const O = { x: 0, y: 0, z: 0 };

function world(): PhysicsWorld {
    const pw = new PhysicsWorld();
    pw.addTerrain(() => -5, -20, 20, -20, 20, 20);
    pw.createCharacter(0, -5, 10, 0);
    return pw;
}

/** A block of `mass` kg (0.4 m cube) hanging from a fixed point 2 m above it. */
function hang(mass: number) {
    const pw = world();
    const box = pw.addDynamic(1, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(0, 3, 0), {
        density: mass / 0.064
    });
    const ropes = new RopeSystem(pw);
    const id = ropes.tie(1, { x: 0, y: 0.2, z: 0 }, GROUND, { x: 0, y: 5.2, z: 0 });
    return { pw, box, ropes, id };
}

describe('ropes (#52, #75)', () => {
    it('a hanging block: the rope carries its weight, stretched EA / L', () => {
        const { pw, box, ropes, id } = hang(100);
        expect(ropes.get(id)!.length).toBeCloseTo(2, 6);
        let sum = 0;
        let y0 = 0;
        for (let i = 0; i < 300; i++) {
            pw.step();
            if (i === 239) y0 = box.body.translation().y;
            if (i >= 240) sum += ropes.tension(id) / 60;
        }
        const W = box.body.mass() * GRAVITY;
        const stretch = ropes.span(id) - 2;
        console.log(
            `100 kg on a 2 m rope: tension ${sum.toFixed(1)} N (weight ${W.toFixed(1)} N), stretch ${(stretch * 1000).toFixed(1)} mm (W L / EA ${((W * 2 * 1000) / ROPE.EA).toFixed(1)} mm)`
        );
        expect(Math.abs(sum - W) / W).toBeLessThan(0.01);
        expect(stretch).toBeCloseTo((W * 2) / ROPE.EA, 3);
        // still: it does not bob (its velocity after a step holds that step's gravity, which the
        // rope's next pull takes out, so read where it is)
        expect(Math.abs(box.body.translation().y - y0)).toBeLessThan(5e-4);
    });

    it('slack, it pulls nothing: a block on the ground with a long rope rests there', () => {
        const pw = world();
        pw.addStatic(RAPIER.ColliderDesc.cuboid(2, 0.5, 2).setTranslation(0, 0.5, 0));
        const box = pw.addDynamic(1, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(0, 1.2, 0), { density: 500 });
        const ropes = new RopeSystem(pw);
        const id = ropes.tie(1, O, GROUND, { x: 0, y: 3, z: 0 }, 5);
        for (let i = 0; i < 120; i++) pw.step();
        expect(ropes.tension(id)).toBe(0);
        expect(box.body.translation().y).toBeCloseTo(1.2, 2);
    });

    it('past its breaking load it snaps, once, and lets go', () => {
        // 1.2 t hanging: 11.8 kN, past 10 kN
        const { pw, box, ropes, id } = hang(1200);
        const events = [];
        for (let i = 0; i < 120; i++) {
            pw.step();
            events.push(...ropes.events());
        }
        expect(events.length).toBe(1);
        expect(events[0]).toMatchObject({ kind: 'snap', id });
        expect(ropes.get(id)).toBeUndefined();
        expect(box.body.translation().y).toBeLessThan(2);
    });

    it('a rope on a body that leaves the world (the sawmill takes it) is dropped, with a loose event', () => {
        const { pw, box, ropes, id } = hang(50);
        for (let i = 0; i < 30; i++) pw.step();
        expect(ropes.tension(id)).toBeGreaterThan(0);
        // out of the world, as the sawmill takes a log (its body disabled, not removed)
        pw.setEnabled(1, false);
        pw.step();
        expect(ropes.get(id)).toBeUndefined();
        expect(ropes.events()).toEqual([expect.objectContaining({ kind: 'loose', id })]);
        // and nothing more is pulled on it
        for (let i = 0; i < 30; i++) pw.step();
        expect(ropes.size).toBe(0);
        // a body out of the world cannot be tied
        expect(ropes.tie(1, O, GROUND, { x: 0, y: 6, z: 0 })).toBe(-1);
        void box;
    });

    it('each rope’s events are its owner’s: one owner reading its own leaves the others’ queued', () => {
        const pw = world();
        const mk = (n: number, x: number) =>
            pw.addDynamic(n, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(x, 3, 0), { density: 1200 / 0.064 });
        mk(1, -3);
        mk(2, 3);
        const ropes = new RopeSystem(pw);
        // two 1.2 t blocks: both ropes snap
        const w = ropes.tie(1, { x: 0, y: 0.2, z: 0 }, GROUND, { x: -3, y: 5.2, z: 0 }, undefined, 'winch');
        const h = ropes.tie(2, { x: 0, y: 0.2, z: 0 }, GROUND, { x: 3, y: 5.2, z: 0 }, undefined, 'hazard');
        expect(ropes.get(w)!.owner).toBe('winch');
        for (let i = 0; i < 60; i++) pw.step();
        expect(ropes.size).toBe(0);
        const winch = ropes.events('winch');
        expect(winch).toEqual([expect.objectContaining({ kind: 'snap', id: w, owner: 'winch' })]);
        // the hazard's is still there for the hazard, and only once
        expect(ropes.events('winch')).toEqual([]);
        expect(ropes.events('hazard')).toEqual([expect.objectContaining({ kind: 'snap', id: h, owner: 'hazard' })]);
        expect(ropes.events()).toEqual([]);
    });

    it('wound in, it draws two loose blocks together, equal and opposite (no launch)', () => {
        const pw = world();
        pw.world.gravity = { x: 0, y: 0, z: 0 };
        const a = pw.addDynamic(1, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(-2, 3, 0), { density: 500 });
        const b = pw.addDynamic(2, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(2, 3, 0), { density: 1500 });
        // (no air drag, and kept awake: the world puts slow props to sleep, losing their momentum)
        for (const x of [a, b]) x.body.setLinearDamping(0);
        const ropes = new RopeSystem(pw);
        const id = ropes.tie(1, { x: 0.2, y: 0, z: 0 }, 2, { x: -0.2, y: 0, z: 0 });
        expect(ropes.get(id)!.length).toBeCloseTo(3.6, 6);
        let fastest = 0;
        // wind in at 0.25 m/s for 8 s: 2 m
        for (let i = 0; i < 480; i++) {
            ropes.setLength(id, ropes.get(id)!.length - 0.25 * SIM_DT);
            for (const x of [a, b]) x.body.wakeUp();
            pw.step();
            fastest = Math.max(fastest, Math.abs(a.body.linvel().x), Math.abs(b.body.linvel().x));
        }
        const pa = a.body.mass() * a.body.linvel().x;
        const pb = b.body.mass() * b.body.linvel().x;
        const gap = b.body.translation().x - a.body.translation().x - 0.4;
        console.log(
            `wound 2 m in: gap ${gap.toFixed(3)} m (rope ${ropes.get(id)!.length.toFixed(3)} m), momenta ${pa.toFixed(2)} / ${pb.toFixed(2)} kg m/s, fastest ${fastest.toFixed(2)} m/s`
        );
        // the rope only pulls: drawn in, they coast on together (nothing here stops them)
        expect(gap).toBeLessThan(ropes.get(id)!.length + 0.05);
        expect(Math.abs(pa + pb)).toBeLessThan(1e-3);
        // moved by the winding, not flung: about its rate, shared by mass
        expect(fastest).toBeLessThan(0.5);
    });

    it("tied to a nailed beam, its pull is a load the beam's joint carries", () => {
        // a beam cantilevered off a stone block on one spike (as breaking.test.ts), its tip tied
        // down to a ground stake below: the nails (with their seat) carries the rope's pull as well
        // as the beam. Run with and without the rope: what the joint carries grows by the tension
        const run = (tie: boolean) => {
            const pw = world();
            pw.addStatic(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setTranslation(-0.5, 0.5, 0));
            const pb = pw.addDynamic(1, { type: 'box', hx: 1.6, hy: 0.075, hz: 0.1 }, pose(1.2, 1.076, 0), {
                density: 380,
                nailable: true
            });
            pb.body.setGravityScale(0, true);
            pw.step();
            const js = new JointSystem(pw);
            // four nails over 25 cm (one spike creaks at the beam alone)
            for (let k = 0; k < 4; k++) hammerAt(js, { x: -0.3 + (k * 0.25) / 3, y: 1.15, z: 0 }, 0);
            pb.body.setGravityScale(1, true);
            const ropes = new RopeSystem(pw);
            const id = tie ? ropes.tie(1, { x: 1.5, y: 0, z: 0 }, GROUND, { x: 2.7, y: -4, z: 0 }) : -1;
            if (tie) ropes.setLength(id, ropes.span(id) - 0.03);
            const c = [...js.graph.connections()][0];
            let T = 0;
            let fy = 0;
            for (let i = 0; i < 240; i++) {
                pw.step();
                const ev = js.update(i).filter((e) => e.kind === 'break');
                expect(ev).toEqual([]);
                if (i >= 180) {
                    T += ropes.tension(id) / 60;
                    fy += js.stress.loads.get(c.id)!.fy / 60;
                }
            }
            return { T, fy };
        };
        const bare = run(false);
        const tied = run(true);
        console.log(
            `rope pulling the cantilever's tip down: tension ${tied.T.toFixed(1)} N; the joint holds the beam up with ${bare.fy.toFixed(1)} N, ${tied.fy.toFixed(1)} N tied (${(tied.fy - bare.fy).toFixed(1)} N more)`
        );
        expect(tied.T).toBeGreaterThan(50);
        expect(Math.abs(tied.fy - bare.fy - tied.T) / tied.T).toBeLessThan(0.05);
    });
});

/** Epic 11 (#176; ADR 0016): knots, the shared stiffness limit, and the hanging shape. */
describe('rope building: knots and many ropes (#176)', () => {
    /** A 24 kg plank held up by `n` short ropes, each 1 cm short, to ground points round it. */
    function plankOnRopes(n: number) {
        const pw = world();
        const pb = pw.addDynamic(1, { type: 'box', hx: 1.2, hy: 0.05, hz: 0.1 }, pose(0, 1, 0), {
            density: 24 / 0.048
        });
        const ropes = new RopeSystem(pw);
        for (let i = 0; i < n; i++) {
            const a = (2 * Math.PI * i) / n;
            const lx = Math.cos(a) * 1.1;
            const lz = Math.sin(a) * 0.09;
            const id = ropes.tie(1, { x: lx, y: 0.05, z: lz }, GROUND, { x: lx * 1.1, y: 1.35, z: lz * 3 });
            ropes.setLength(id, ropes.span(id) - 0.01);
        }
        let fastest = 0;
        let snaps = 0;
        for (let i = 0; i < 600; i++) {
            pw.step();
            snaps += ropes.events().length;
            if (i > 300) {
                const v = pb.body.linvel();
                const w = pb.body.angvel();
                fastest = Math.max(fastest, Math.hypot(v.x, v.y, v.z) + Math.hypot(w.x, w.y, w.z));
            }
        }
        return { fastest, snaps, ropes };
    }

    it('many short ropes on one plank share its stiffness: it hangs still with 2 to 24 of them, none snapping', () => {
        // (each rope held to the step's limit on its own, 12 rang the plank at 4 m/s, 16 at 17 m/s,
        // and 24 snapped 13 ropes: ADR 0016's table)
        const rows: string[] = [];
        for (const n of [2, 4, 8, 12, 16, 24]) {
            const { fastest, snaps, ropes } = plankOnRopes(n);
            const T = [...ropes.ropes()].map((r) => r.tension);
            rows.push(`${n}: ${(fastest * 1000).toFixed(0)} mm/s, ${Math.max(...T).toFixed(0)} N at most`);
            expect(snaps).toBe(0);
            expect(ropes.size).toBe(n);
            // still: what's left is the step's own gravity (9.81 / 60 m/s) and a little more
            expect(fastest).toBeLessThan(0.1);
        }
        console.log(`a 24 kg plank on short ropes (fastest after 5 s; most tension): ${rows.join('; ')}`);
    });

    it('two ropes on one body (both winches into the dolly, #86): a V-hang still carries its weight exactly', () => {
        const pw = world();
        const box = pw.addDynamic(1, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(0, 2, 0), {
            density: 60 / 0.064
        });
        const ropes = new RopeSystem(pw);
        const l = ropes.tie(1, { x: 0, y: 0.2, z: 0 }, GROUND, { x: -2, y: 4.2, z: 0 });
        const r = ropes.tie(1, { x: 0, y: 0.2, z: 0 }, GROUND, { x: 2, y: 4.2, z: 0 });
        let up = 0;
        let y0 = 0;
        for (let i = 0; i < 600; i++) {
            pw.step();
            if (i === 479) y0 = box.body.translation().y;
            if (i >= 480) up += ((ropes.tension(l) + ropes.tension(r)) * Math.SQRT1_2) / 120;
        }
        const W = box.body.mass() * GRAVITY;
        const drop = 2 - box.body.translation().y;
        console.log(
            `60 kg hung in a V from two 2.83 m ropes: they hold up ${up.toFixed(1)} N of ${W.toFixed(1)} N, it sits ${(drop * 1000).toFixed(1)} mm low`
        );
        expect(Math.abs(up - W) / W).toBeLessThan(0.01);
        expect(Math.abs(box.body.translation().y - y0)).toBeLessThan(5e-4);
    });

    /**
     * A 16 m cable slung between ground points 4 m up (a 2 m design sag), knotted at `hangers`
     * points, each holding a 36 kg block on a hanger, the middle one 126 kg (a beaver with a beam).
     */
    function suspension(hangers: number) {
        const pw = new PhysicsWorld();
        pw.addTerrain(() => -8, -10, 30, -10, 10, 20);
        pw.createCharacter(0, -8, 5, 0);
        const ropes = new RopeSystem(pw);
        const span = 16;
        const xs = Array.from({ length: hangers }, (_, i) => (span * (i + 1)) / (hangers + 1));
        const sagAt = (x: number) => 4 - 2 * (1 - ((x - span / 2) / (span / 2)) ** 2);
        // the cable's length along the parabola
        let length = 0;
        for (let i = 0; i < 400; i++) {
            const x0 = (span * i) / 400;
            const x1 = (span * (i + 1)) / 400;
            length += Math.hypot(x1 - x0, sagAt(x1) - sagAt(x0));
        }
        const cable = ropes.tie(GROUND, { x: 0, y: 4, z: 0 }, GROUND, { x: span, y: 4, z: 0 }, length);
        expect(cable).toBeGreaterThan(0);
        // knot it at each hanger's place, left to right: each knot splits what's left of the cable
        // (the new rope, knot to the right tower) at its share of the remaining length
        const knots: number[] = [];
        let rest = cable;
        let done = 0;
        let x0 = 0;
        for (const x of xs) {
            let along = 0;
            for (let i = 0; i < 100; i++) {
                const a = x0 + ((x - x0) * i) / 100;
                const b = x0 + ((x - x0) * (i + 1)) / 100;
                along += Math.hypot(b - a, sagAt(b) - sagAt(a));
            }
            const k = ropes.tieOnto(rest, along / (length - done));
            expect(k).toBeGreaterThanOrEqual(0);
            knots.push(k);
            done += along;
            x0 = x;
            rest = [...ropes.ropes()].find((r) => r.a === knotEnd(k))!.id;
        }
        const segments = [...ropes.ropes()].map((r) => r.id);
        const blocks: number[] = [];
        const hangersIds: number[] = [];
        let mass = 0;
        xs.forEach((x, i) => {
            const m = 36 + (i === Math.floor(hangers / 2) ? 90 : 0);
            pw.addDynamic(10 + i, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(x, 0.3, 0), {
                density: m / 0.064,
                linearDamping: 0.5
            });
            blocks.push(10 + i);
            mass += m;
            hangersIds.push(ropes.tie(10 + i, { x: 0, y: 0.2, z: 0 }, knotEnd(knots[i]), O));
        });
        const towers = () => {
            // what the two end segments pull down on the towers (and in)
            let up = 0;
            const h: number[] = [];
            for (const r of ropes.ropes()) {
                if (r.a !== GROUND && r.b !== GROUND) continue;
                const [p, q] = ropes.ends(r);
                const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
                up += (r.tension * Math.abs(q.y - p.y)) / d;
                h.push((r.tension * Math.abs(q.x - p.x)) / d);
            }
            return { up, h };
        };
        return { pw, ropes, blocks, knots, segments, hangersIds, mass, length, towers };
    }

    it('a cable slung rock to rock, knotted at seven hangers: the towers carry every block and the rope, and it settles still', () => {
        const { pw, ropes, blocks, mass, length, towers } = suspension(7);
        expect(ropes.knotCount).toBe(7);
        expect(ropes.size).toBe(8 + 7);
        for (let i = 0; i < 1200; i++) pw.step();
        const y0 = blocks.map((id) => pw.bodies.get(id)!.body.translation().y);
        let up = 0;
        let hl = 0;
        let hr = 0;
        let iterations = 0;
        for (let i = 0; i < 180; i++) {
            pw.step();
            const t = towers();
            up += t.up / 180;
            hl += t.h[0] / 180;
            hr += t.h[1] / 180;
            iterations += ropes.knotIterations / 180;
        }
        const W = (mass + length * ROPE.linearMass) * GRAVITY;
        const drift = Math.max(...blocks.map((id, i) => Math.abs(pw.bodies.get(id)!.body.translation().y - y0[i])));
        console.log(
            `16 m cable, 7 knotted hangers, 126 kg at midspan: the towers hold up ${up.toFixed(0)} N of ${W.toFixed(0)} N (blocks and rope), pull in ${hl.toFixed(0)} / ${hr.toFixed(0)} N; drift over 3 s ${(drift * 1000).toFixed(2)} mm; ${iterations.toFixed(1)} Newton iterations a step`
        );
        expect(Math.abs(up - W) / W).toBeLessThan(0.01);
        // the horizontal pull is the same at both ends (the knots are in balance)
        expect(Math.abs(hl - hr) / hl).toBeLessThan(0.01);
        expect(drift).toBeLessThan(1e-3);
        expect(iterations).toBeLessThan(4);
    });

    it('tying onto a rope splits it at a knot: the two keep its length and owner, the knot lies on it', () => {
        const pw = world();
        pw.addDynamic(1, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(0, 0, 0), { density: 100 });
        const ropes = new RopeSystem(pw);
        const id = ropes.tie(1, O, GROUND, { x: 4, y: 0, z: 0 }, 5, 'player');
        const [p, q] = ropes.ends(ropes.get(id)!);
        const k = ropes.tieOnto(id, 0.25);
        expect(k).toBeGreaterThanOrEqual(0);
        const a = ropes.get(id)!;
        const b = [...ropes.ropes()].find((r) => r.id !== id)!;
        expect(a.b).toBe(knotEnd(k));
        expect(knotOf(a.b)).toBe(k);
        expect(b.a).toBe(knotEnd(k));
        expect(b.b).toBe(GROUND);
        expect(b.lb).toEqual({ x: 4, y: 0, z: 0 });
        expect(a.length + b.length).toBeCloseTo(5, 9);
        expect(a.length).toBeCloseTo(1.25, 9);
        expect(b.owner).toBe('player');
        expect([...ropes.knot(k)!.ropes].sort()).toEqual([id, b.id].sort());
        // where it was tied: a quarter of the way along the rope as it hangs (slack: below the chord)
        const kp = ropes.knot(k)!.p;
        expect(kp.x).toBeCloseTo(p.x + (q.x - p.x) * 0.25, 6);
        expect(kp.y).toBeCloseTo(p.y - 4 * ropeSag(4, 5) * 0.25 * 0.75, 6);
        // at an end, or a rope that isn't there: no knot
        expect(ropes.tieOnto(id, 0)).toBe(-1);
        expect(ropes.tieOnto(id, 1)).toBe(-1);
        expect(ropes.tieOnto(999, 0.5)).toBe(-1);
    });

    it('a knot left with one rope lets it go (along a cable); a knot with two stays; a snap says where the loose end fell', () => {
        const { ropes, knots, segments, hangersIds } = suspension(3);
        // cut a hanger: its knot keeps the two cable segments (a kink, harmless)
        expect(ropes.cut(hangersIds[1])).toBe(true);
        expect(ropes.knot(knots[1])!.ropes.size).toBe(2);
        expect(ropes.events()).toEqual([]);
        // cut the cable's middle-left segment (knot 0 to knot 1): knot 1 is left with one rope
        // (the segment on to knot 2), which goes; knot 0 keeps its hanger and its tower segment
        const mid = segments.find((id) => {
            const r = ropes.get(id)!;
            return r.a === knotEnd(knots[0]) && r.b === knotEnd(knots[1]);
        })!;
        const onward = segments.find((id) => ropes.get(id)!.a === knotEnd(knots[1]))!;
        expect(ropes.cut(mid)).toBe(true);
        expect(ropes.get(onward)).toBeUndefined();
        expect(ropes.knot(knots[1])).toBeUndefined();
        expect(ropes.knot(knots[0])!.ropes.size).toBe(2);
        // knot 2 had three ropes (from knot 1, its hanger, to the tower): two left, it stays
        expect(ropes.knot(knots[2])!.ropes.size).toBe(2);
        // a cut makes no events
        expect(ropes.events()).toEqual([]);
        // overload knot 0's hanger (wound to nothing): one of knot 0's two ropes snaps (the tower
        // segment carries the hanger's pull and the cable's, so it can go first), and the other,
        // left alone on the knot, comes loose where the knot was
        const hanger0 = hangersIds[0];
        ropes.setLength(hanger0, 0.3);
        const tower0 = segments.find((id) => ropes.get(id)?.a === GROUND)!;
        const ev: RopeEvent[] = [];
        for (let i = 0; i < 60 && ropes.get(hanger0); i++) {
            ropes['pw'].step();
            ev.push(...ropes.events());
        }
        expect(ev.map((e) => e.kind)).toEqual(['snap', 'loose']);
        expect(ev.map((e) => e.id).sort()).toEqual([hanger0, tower0].sort());
        expect(ropes.get(hanger0)).toBeUndefined();
        expect(ropes.get(tower0)).toBeUndefined();
        expect(ropes.knot(knots[0])).toBeUndefined();
    });

    it('two knot groups joined by a rope stay within ROPE.maxGroupKnots (#181: 23 + 23 made one of 47)', () => {
        const pw = world();
        const ropes = new RopeSystem(pw);
        /** A cable rock to rock knotted `n` times: its knots. */
        const cable = (z: number, n: number) => {
            let rest = ropes.tie(GROUND, { x: 0, y: 3, z }, GROUND, { x: 20, y: 3, z }, 21);
            const ks: number[] = [];
            for (let i = 0; i < n; i++) {
                const k = ropes.tieOnto(rest, 0.1);
                expect(k).toBeGreaterThanOrEqual(0);
                ks.push(k);
                rest = [...ropes.ropes()].find((r) => r.a === knotEnd(k))!.id;
            }
            return ks;
        };
        const a = cable(0, 23);
        const b = cable(4, 23);
        expect(ropes.joinedSize([knotEnd(a[5]), knotEnd(b[5])])).toBe(46);
        // knot to knot across the two: refused, nothing tied
        const before = ropes.size;
        expect(ropes.tie(knotEnd(a[5]), O, knotEnd(b[5]), O, 5)).toBe(-1);
        expect(ropes.size).toBe(before);
        // within one group (a brace along a cable): no group grows, so it is tied; a group as big as
        // the cap may join one knot, no more
        expect(ropes.tie(knotEnd(a[2]), O, knotEnd(a[9]), O, 3)).toBeGreaterThanOrEqual(0);
        expect(ropes.joinedSize([knotEnd(a[2]), knotEnd(a[9])])).toBe(23);
        expect(ropes.joinedSize([knotEnd(a[0]), GROUND, 7])).toBe(23);
    });

    it('a knot group left hanging from nothing is taken out, its ropes loose (#181: a braced one fell for ever)', () => {
        const pw = world();
        const ropes = new RopeSystem(pw);
        // A - k2 - k1 - k3 - B, rock to rock, and a brace k2 - k3
        let rest = ropes.tie(GROUND, { x: 0, y: 3, z: 0 }, GROUND, { x: 12, y: 3, z: 0 }, 12.5);
        const fromA = rest;
        const k2 = ropes.tieOnto(rest, 0.25);
        rest = [...ropes.ropes()].find((r) => r.a === knotEnd(k2))!.id;
        const k1 = ropes.tieOnto(rest, 1 / 3);
        rest = [...ropes.ropes()].find((r) => r.a === knotEnd(k1))!.id;
        const k3 = ropes.tieOnto(rest, 0.5);
        const toB = [...ropes.ropes()].find((r) => r.a === knotEnd(k3))!.id;
        const brace = ropes.tie(knotEnd(k2), O, knotEnd(k3), O, 6.5);
        expect(brace).toBeGreaterThanOrEqual(0);
        expect(ropes.size).toBe(5);
        // cut free at both rocks: every knot keeps two ropes, so nothing cascades yet
        ropes.cut(fromA);
        ropes.cut(toB);
        expect(ropes.knotCount).toBe(3);
        // the next step takes the group out, each rope loose where it was
        pw.step();
        const ev = ropes.events();
        expect(ropes.size).toBe(0);
        expect(ropes.knotCount).toBe(0);
        expect(ev.map((e) => e.kind)).toEqual(['loose', 'loose', 'loose']);
        // a group still hanging from something stays: a cable cut at one rock only hangs from the other
        const pw2 = world();
        const r2 = new RopeSystem(pw2);
        const c = r2.tie(GROUND, { x: 0, y: 3, z: 0 }, GROUND, { x: 12, y: 3, z: 0 }, 12.5);
        const j = r2.tieOnto(c, 0.5);
        const hang = r2.tie(knotEnd(j), O, GROUND, { x: 6, y: 1, z: 0 }, 2.5);
        r2.cut(c);
        pw2.step();
        expect(r2.knotCount).toBe(1);
        expect(r2.get(hang)).toBeDefined();
    });

    it('a knot the solve left non-finite starts again from what it hangs between, and the cable carries on', () => {
        const { ropes, knots } = suspension(3);
        const k = ropes.knot(knots[1])!;
        k.p = { x: NaN, y: NaN, z: NaN };
        ropes['pw'].step();
        for (const kn of ropes.knots()) {
            expect(Number.isFinite(kn.p.x) && Number.isFinite(kn.p.y) && Number.isFinite(kn.p.z)).toBe(true);
        }
        for (let i = 0; i < 60; i++) ropes['pw'].step();
        for (const kn of ropes.knots()) expect(Number.isFinite(kn.p.y)).toBe(true);
        expect(ropes.events().filter((e) => e.kind === 'snap')).toEqual([]);
    });

    it('a knot whose ropes are all slack hangs from them: a slack cable knotted once drapes in a V of its length', () => {
        const pw = world();
        const ropes = new RopeSystem(pw);
        const id = ropes.tie(GROUND, { x: 0, y: 3, z: 0 }, GROUND, { x: 4, y: 3, z: 0 }, 5);
        const k = ropes.tieOnto(id, 0.5);
        for (let i = 0; i < 30; i++) pw.step();
        const p = ropes.knot(k)!.p;
        // two 2.5 m halves from points 4 m apart: the knot 1.5 m below their middle (stretched a
        // hair by the rope's own weight)
        console.log(`a 5 m cable slung 4 m, knotted at its middle: the knot hangs ${(3 - p.y).toFixed(4)} m low`);
        expect(p.x).toBeCloseTo(2, 4);
        expect(3 - p.y).toBeGreaterThan(1.5);
        expect(3 - p.y).toBeLessThan(1.5 + 0.005);
    });

    it('knots are capped: in the world (ROPE.maxKnots) and in one group (ROPE.maxGroupKnots)', () => {
        const pw = world();
        const ropes = new RopeSystem(pw);
        // one long cable knotted along: the group grows to its cap
        let rest = ropes.tie(GROUND, { x: 0, y: 3, z: 0 }, GROUND, { x: 20, y: 3, z: 0 }, 21);
        let made = 0;
        for (;;) {
            const k = ropes.tieOnto(rest, 0.1);
            if (k < 0) break;
            made++;
            rest = [...ropes.ropes()].find((r) => r.a === knotEnd(k))!.id;
        }
        expect(made).toBe(ROPE.maxGroupKnots);
        // more cables: knots up to the world's cap
        for (let c = 0; ropes.knotCount < ROPE.maxKnots && c < 10; c++) {
            const id = ropes.tie(GROUND, { x: 0, y: 3, z: 2 + c }, GROUND, { x: 20, y: 3, z: 2 + c }, 21);
            let r2 = id;
            while (ropes.knotCount < ROPE.maxKnots) {
                const k = ropes.tieOnto(r2, 0.2);
                if (k < 0) break;
                r2 = [...ropes.ropes()].find((r) => r.a === knotEnd(k))!.id;
            }
        }
        expect(ropes.knotCount).toBe(ROPE.maxKnots);
        const spare = ropes.tie(GROUND, { x: 0, y: 3, z: -3 }, GROUND, { x: 20, y: 3, z: -3 }, 21);
        expect(ropes.tieOnto(spare, 0.5)).toBe(-1);
    });

    it('the hanging shape: a parabola for a little slack, a rope hanging doubled as its ends meet', () => {
        expect(ropeSag(4, 4)).toBe(0);
        expect(ropeSag(4, 3)).toBe(0);
        // L = d + 8 s^2 / 3 d for a shallow parabola
        const s = ropeSag(10, 10.1);
        expect(10 + (8 * s * s) / 30).toBeCloseTo(10.1, 2);
        expect(ropeSag(0, 3)).toBeCloseTo(1.5, 9);
        const pts = ropePoints({ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, 5, 8);
        expect(pts).toHaveLength(9);
        expect(pts[4].y).toBeCloseTo(-ropeSag(4, 5), 9);
        expect(pts[0]).toEqual({ x: 0, y: 0, z: 0 });
        expect(pts[8]).toEqual({ x: 4, y: 0, z: 0 });
        expect(ropeStrain(0.5 * ROPE.strength)).toBe(0);
        expect(ropeStrain(0.7 * ROPE.strength)).toBe(1);
        expect(ropeStrain(0.9 * ROPE.strength)).toBe(2);
    });
});
