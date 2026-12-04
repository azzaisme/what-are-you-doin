/**
 * Drawing the players' ropes (#176; ADR 0016): from the wire records and the snapshot poses, the
 * same on host and guests. Taut ropes straight, slack ones hanging; knots settled where the host's
 * physics put them; a carried rope to the carrier's hands; a creak as a rope's strain rises.
 */
import { AppBase, AppOptions, Layer, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { sfx } from '../../src/audio/sfx.ts';
import type { SfxName } from '../../src/audio/sfx.ts';
import { NailSyncDecoder, NailSyncEncoder } from '../../src/net/nail-sync.ts';
import { ROPE_END_GROUND, ROPE_END_HAND, ropeWires } from '../../src/net/rope-wire.ts';
import type { RopeMark } from '../../src/net/rope-wire.ts';
import { ROPE_PIECES, RopeLines } from '../../src/render/rope-lines.ts';
import { GROUND } from '../../src/sim/joints/graph.ts';
import { RopeSystem, knotEnd, ropeSag } from '../../src/sim/joints/rope.ts';
import { PhysicsWorld, initPhysics } from '../../src/sim/physics/world.ts';
import { PLAYER_ROPE, RopeTool } from '../../src/sim/rope-tool.ts';
import { STRIDE, SnapshotRing } from '../../src/sim/snapshots.ts';
import { pose } from '../../src/voxels/math.ts';

beforeAll(() => initPhysics());
afterEach(() => sfx.setSink(null));

function lines() {
    const canvas = {
        width: 64,
        height: 64,
        style: {},
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 64, height: 64 })
    } as unknown as HTMLCanvasElement;
    const app = new AppBase(canvas);
    const o = new AppOptions();
    o.graphicsDevice = new NullGraphicsDevice(canvas);
    o.componentSystems = [RenderComponentSystem];
    app.init(o);
    return new RopeLines(app, new Layer({ name: 'w' }));
}

/** A ring with entity `i` at `p` (unrotated), shown. */
function ringWith(entries: [number, { x: number; y: number; z: number }][]): SnapshotRing {
    const ring = new SnapshotRing(10);
    const d = ring.beginWrite(0);
    d.fill(0);
    for (const [i, p] of entries) d.set([p.x, p.y, p.z, 0, 0, 0, 1, 1], i * STRIDE);
    return ring;
}

const mark = (over: Partial<RopeMark>): RopeMark => ({
    a: 0,
    b: ROPE_END_GROUND,
    la: { x: 0, y: 0, z: 0 },
    lb: { x: 0, y: 0, z: 0 },
    length: 1,
    strain: 0,
    ...over
});

describe('drawing ropes (#176)', () => {
    it('taut: straight from the piece to the ground point; slack: hanging its sag at the middle', () => {
        const rl = lines();
        const ring = ringWith([[2, { x: 0, y: 3, z: 0 }]]);
        const taut = mark({ a: 2, la: { x: 0, y: 0.1, z: 0 }, lb: { x: 4, y: 3.1, z: 0 }, length: 4 });
        const slack = mark({ a: 2, la: { x: 0, y: 0.1, z: 0 }, lb: { x: 4, y: 3.1, z: 0 }, length: 5 });
        rl.update([taut, slack], ring, 0, () => -1);
        expect(rl.drawn).toBe(2);
        const [t, s] = rl.lines;
        expect(t).toHaveLength(ROPE_PIECES + 1);
        expect(t[0]).toEqual({ x: 0, y: 3.1, z: 0 });
        expect(t[ROPE_PIECES]).toEqual({ x: 4, y: 3.1, z: 0 });
        expect(t[ROPE_PIECES / 2].y).toBeCloseTo(3.1, 9);
        expect(s[ROPE_PIECES / 2].y).toBeCloseTo(3.1 - ropeSag(4, 5), 9);
        // a piece with no pose yet is not drawn
        rl.update([mark({ a: 7 })], ring, 0, () => -1);
        expect(rl.drawn).toBe(0);
    });

    it('a carried rope hangs from its tied end to the carrier’s hands', () => {
        const rl = lines();
        const ring = ringWith([
            [2, { x: 0, y: 1, z: 0 }],
            [5, { x: 3, y: 0, z: 0 }]
        ]);
        rl.update([mark({ a: 2, b: ROPE_END_HAND | 1, length: 0 })], ring, 0, (slot) => (slot === 1 ? 5 : -1));
        const pts = rl.lines[0];
        expect(pts[ROPE_PIECES].x).toBe(3);
        expect(pts[ROPE_PIECES].y).toBeCloseTo(0.45, 9);
        // hanging a little below the straight line
        expect(pts[ROPE_PIECES / 2].y).toBeLessThan((1 + 0.45) / 2 - 0.05);
    });

    it('a guest settles a knot where the host’s physics put it: a cable knotted over a hanging 40 kg block', () => {
        // the host: a 6 m cable slung between ground points, knotted at its middle, a block hung there
        const pw = new PhysicsWorld();
        pw.addTerrain(() => -8, -10, 10, -10, 10, 20);
        pw.createCharacter(0, -8, 5, 0);
        pw.addDynamic(3, { type: 'box', hx: 0.2, hy: 0.2, hz: 0.2 }, pose(0, 1, 0), { density: 40 / 0.064 });
        const ropes = new RopeSystem(pw);
        const tool = new RopeTool(pw, ropes);
        const cable = ropes.tie(GROUND, { x: -3, y: 4, z: 0 }, GROUND, { x: 3, y: 4, z: 0 }, 6.4, PLAYER_ROPE);
        const k = ropes.tieOnto(cable, 0.5);
        ropes.tie(3, { x: 0, y: 0.2, z: 0 }, knotEnd(k), { x: 0, y: 0, z: 0 }, 1.6, PLAYER_ROPE);
        for (let i = 0; i < 600; i++) pw.step();
        const host = ropes.knot(k)!.p;
        // on the wire, entity index = body id here
        const enc = new NailSyncEncoder();
        enc.syncRopes(ropeWires(ropes, tool, (id) => id, 0));
        const dec = new NailSyncDecoder();
        dec.apply(enc.encode(3, ['g'], 4000), 10);
        expect(dec.ropeCount).toBe(3);
        const t = pw.bodies.get(3)!.body.translation();
        const rl = lines();
        const ring = ringWith([[3, t]]);
        // a few frames from a cold start (a knot first appears between its ropes' far ends)
        for (let f = 0; f < 3; f++) rl.update(dec.ropes(), ring, 0, () => -1);
        const drawn = rl.knots.get(k)!;
        console.log(
            `knot: host (${host.x.toFixed(3)}, ${host.y.toFixed(3)}), drawn on a guest (${drawn.x.toFixed(3)}, ${drawn.y.toFixed(3)})`
        );
        expect(Math.hypot(drawn.x - host.x, drawn.y - host.y, drawn.z - host.z)).toBeLessThan(0.05);
        // the hanger is drawn to the knot
        const hanger = rl.lines.find((l) => Math.abs(l[0].y - (t.y + 0.2)) < 1e-3)!;
        expect(hanger[ROPE_PIECES]).toEqual(drawn);
    });

    it('a rope’s strain rising creaks where it is (louder groaning); staying strained, it doesn’t again', () => {
        const heard: { name: SfxName; gain: number }[] = [];
        sfx.setSink({ play: (name, _at, o) => heard.push({ name, gain: o?.gain ?? 1 }), hold: () => undefined });
        const rl = lines();
        const ring = ringWith([[2, { x: 0, y: 3, z: 0 }]]);
        const r = (strain: number) => mark({ key: '9', a: 2, lb: { x: 4, y: 3, z: 0 }, length: 4, strain });
        rl.update([r(0)], ring, 0, () => -1);
        rl.update([r(1)], ring, 0, () => -1);
        rl.update([r(1)], ring, 0, () => -1);
        rl.update([r(2)], ring, 0, () => -1);
        expect(heard.map((h) => h.name)).toEqual(['creak', 'creak']);
        expect(heard[1].gain).toBeGreaterThan(heard[0].gain);
    });
});
