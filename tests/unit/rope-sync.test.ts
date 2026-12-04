/**
 * Player ropes on the wire (Epic 11, #176; ADR 0016): listed with the nails, acknowledged one by
 * one, sharing their room; a guest ties a rope by input online and every guest gets it.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { timberYardLevel, yardSurfaceY } from '../../src/levels/timber-yard.ts';
import {
    NAIL_HEADER_BYTES,
    NAIL_RECORD_BYTES,
    NailSyncDecoder,
    NailSyncEncoder,
    ROPE_RECORD_BYTES
} from '../../src/net/nail-sync.ts';
import { ROPE_END_GROUND, ROPE_END_HAND, ROPE_END_KNOT } from '../../src/net/rope-wire.ts';
import type { RopeWire } from '../../src/net/rope-wire.ts';
import { GuestSession, HostSession, listGames } from '../../src/net/session.ts';
import { MemoryHub } from '../../src/net/transport.ts';
import { ACTION_ROPE, neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { GROUND, JointGraph } from '../../src/sim/joints/graph.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { PLAYER_ROPE } from '../../src/sim/rope-tool.ts';
import { pose } from '../../src/voxels/math.ts';

import { aim } from './bridge-helpers.ts';

beforeAll(() => initPhysics());

const rope = (key: string, over: Partial<RopeWire> = {}): RopeWire => ({
    key,
    a: 3,
    b: ROPE_END_GROUND,
    la: [100, -200, 300],
    lb: [2500, 100, -1250],
    length: 4321,
    strain: 0,
    ...over
});

describe('the rope list, encoder and decoder alone', () => {
    it('round trip: an entity end (mm), the ground (4 mm, world), a knot and a hand (no point); 21 bytes each', () => {
        const enc = new NailSyncEncoder();
        enc.syncRopes([
            rope('r1'),
            rope('r2', { a: 5, b: ROPE_END_KNOT | 7, lb: [0, 0, 0], length: 1800, strain: 2 }),
            rope('c0', { a: 5, b: ROPE_END_HAND | 1, lb: [0, 0, 0], length: 0 })
        ]);
        const bytes = enc.encode(3, ['g'], 4000);
        expect(bytes.length).toBe(NAIL_HEADER_BYTES + 3 * ROPE_RECORD_BYTES);
        const dec = new NailSyncDecoder();
        expect(dec.apply(bytes, 10)).toBe(true);
        const [r1, r2, c0] = dec.ropes();
        expect(r1.a).toBe(3);
        expect(r1.la.x).toBeCloseTo(0.1, 9);
        expect(r1.la.y).toBeCloseTo(-0.2, 9);
        expect(r1.b).toBe(ROPE_END_GROUND);
        expect(r1.lb.x).toBeCloseTo(10, 9);
        expect(r1.lb.z).toBeCloseTo(-5, 9);
        expect(r1.length).toBeCloseTo(4.321, 9);
        expect(r2.b).toBe(ROPE_END_KNOT | 7);
        expect(r2.strain).toBe(2);
        expect(c0.b).toBe(ROPE_END_HAND | 1);
        expect(c0.length).toBe(0);
        expect(dec.nails).toBeUndefined;
        expect(dec.size).toBe(0);
    });

    it('acknowledged, a rope is not sent again; a strain change is a 3-byte must-send; a changed rope is tombstoned and listed anew', () => {
        const enc = new NailSyncEncoder();
        const dec = new NailSyncDecoder();
        enc.syncRopes([rope('r1'), rope('r2', { a: 4 })]);
        dec.apply(enc.encode(3, ['g'], 4000), 10);
        enc.ack('g', 3);
        expect(enc.encode(6, ['g'], 4000).length).toBe(NAIL_HEADER_BYTES);
        // strain: creaking
        enc.syncRopes([rope('r1', { strain: 1 }), rope('r2', { a: 4 })]);
        const s = enc.encode(9, ['g'], 4000);
        expect(s.length).toBe(NAIL_HEADER_BYTES + 3);
        dec.apply(s, 10);
        expect(dec.ropes()[0].strain).toBe(1);
        enc.ack('g', 9);
        // r2 knotted: another rope (its key changed), r2's record tombstoned
        enc.syncRopes([rope('r1', { strain: 1 }), rope('r2b', { a: 4, b: ROPE_END_KNOT, lb: [0, 0, 0] })]);
        const t = enc.encode(12, ['g'], 4000);
        expect(t.length).toBe(NAIL_HEADER_BYTES + ROPE_RECORD_BYTES + 2);
        dec.apply(t, 10);
        expect(dec.ropes().map((r) => r.b)).toEqual([ROPE_END_GROUND, ROPE_END_KNOT]);
        enc.ack('g', 12);
        expect(enc.ropeTombstones).toBe(1);
        expect(enc.encode(15, ['g'], 4000).length).toBe(NAIL_HEADER_BYTES);
        expect(enc.ropeTombstones).toBe(0);
    });

    it('nails and ropes share the room: stalest first, the rest deferred to the next snapshot', () => {
        const g = new JointGraph();
        const o = { x: 0, y: 0, z: 0 };
        g.add({
            a: 1,
            b: 2,
            type: 'nail',
            anchorA: o,
            anchorB: o,
            rel: { x: 0, y: 0, z: 0, w: 1 },
            nails: [o],
            stiffness: 1,
            tick: 0
        });
        const enc = new NailSyncEncoder();
        enc.sync(
            g,
            (id) => id,
            () => 0
        );
        enc.syncRopes([rope('r1'), rope('r2')]);
        // room for the nail and one rope
        const budget = NAIL_HEADER_BYTES + NAIL_RECORD_BYTES + ROPE_RECORD_BYTES;
        const a = enc.encode(3, ['g'], budget);
        expect(a.length).toBe(budget);
        expect(enc.last).toMatchObject({ records: 1, ropes: 1, ropeDeferred: 1 });
        // not acknowledged: next time the stalest (the rope never listed) goes first
        const b = enc.encode(6, ['g'], NAIL_HEADER_BYTES + ROPE_RECORD_BYTES);
        expect(b.length).toBe(NAIL_HEADER_BYTES + ROPE_RECORD_BYTES);
        expect(enc.last).toMatchObject({ records: 0, ropes: 1 });
        expect(enc.pendingRecordBytes(['g'])).toBe(NAIL_RECORD_BYTES + 2 * ROPE_RECORD_BYTES);
    });

    it('untrusted: a truncated rope list applies nothing; ends out of range are dropped', () => {
        const enc = new NailSyncEncoder();
        enc.syncRopes([rope('r1'), rope('bad', { a: 9 }), rope('knot', { b: ROPE_END_KNOT | 0x7000, lb: [0, 0, 0] })]);
        const bytes = enc.encode(3, ['g'], 4000);
        const dec = new NailSyncDecoder();
        expect(dec.apply(bytes.subarray(0, bytes.length - 5), 10)).toBe(false);
        expect(dec.ropeCount).toBe(0);
        // entity 9 is past a guest's 5 entities; knot 0x7000 is past the knots there can be
        expect(dec.apply(bytes, 5)).toBe(true);
        expect(dec.ropes()).toHaveLength(1);
        expect(dec.ropes()[0].a).toBe(3);
    });
});

describe('ropes online (#176)', () => {
    it('a guest ties a rope by input: the host ties it; every guest gets it, carried to the hand and then tied; a late joiner too', async () => {
        const host = new LabSim({ level: timberYardLevel });
        host.fpActive = true;
        const beam = host.entities.find((e) => e.name === 'beam-0')!;
        const gy = yardSurfaceY(0, 5);
        host.physics.place(beam.id, pose(0, gy + 0.1, 5));
        const hub = new MemoryHub();
        const hs = await HostSession.start(hub.transport('host'), host, 'yard', 'rope');
        const ad = listGames(hub.channel('lobby', 'watcher'))[0];
        const guests = [await GuestSession.join(hub.transport('g0'), new LabSim({ level: timberYardLevel }), ad)];
        let n = host.tick;
        const tick = (cmd: PlayerCommand) => {
            guests[0].sendInput(cmd);
            host.step(neutralCommand(n), hs.commandFor(1), [hs.commandFor(2), hs.commandFor(3)]);
            hs.afterStep((slot) => host.interactionIds(slot));
            n++;
        };
        const eye = () => ({ x: host.players[1].x, y: host.players[1].y + EYE_HEIGHT, z: host.players[1].z });
        let look = { yaw: 0, pitch: 0 };
        const standLook = (x: number, z: number, at: { x: number; y: number; z: number }) => {
            host.placePlayer(x, z, 0, 1);
            for (let k = 0; k < 20; k++) tick(neutralCommand(n));
            look = aim(eye(), at);
            for (let k = 0; k < 6; k++) tick(neutralCommand(n, look.yaw, look.pitch));
        };
        for (let k = 0; k < 30; k++) tick(neutralCommand(n));
        const t = host.physics.bodies.get(beam.id)!.body.translation();
        standLook(0.6, 6.3, { x: t.x + 0.6, y: t.y + 0.075, z: t.z });
        tick({ ...neutralCommand(n, look.yaw, look.pitch), action: ACTION_ROPE });
        for (let k = 0; k < 6; k++) tick(neutralCommand(n, look.yaw, look.pitch));
        expect(host.ropeTool.carried[1]).toBeTruthy();
        // carried: the guest has it, to player 2's hand
        const beamIndex = host.entities.indexOf(beam);
        expect(guests[0].ropes).toHaveLength(1);
        expect(guests[0].ropes[0]).toMatchObject({ a: beamIndex, b: ROPE_END_HAND | 1, length: 0 });
        // its own prompt comes from the host: rope out
        expect(guests[0].hud[1].rope).toBeGreaterThan(100);
        standLook(0.6, 9.4, { x: 0.6, y: gy, z: 10.2 });
        tick({ ...neutralCommand(n, look.yaw, look.pitch), action: ACTION_ROPE });
        for (let k = 0; k < 6; k++) tick(neutralCommand(n));
        const tied = [...host.ropes.ropes()].filter((r) => r.owner === PLAYER_ROPE);
        expect(tied).toHaveLength(1);
        expect(tied[0].b).toBe(GROUND);
        expect(guests[0].ropes).toHaveLength(1);
        const g = guests[0].ropes[0];
        expect(g).toMatchObject({ a: beamIndex, b: ROPE_END_GROUND });
        expect(g.length).toBeCloseTo(tied[0].length, 3);
        expect(g.lb.z).toBeCloseTo(tied[0].lb.z, 2);
        // a late joiner gets it
        guests.push(await GuestSession.join(hub.transport('g1'), new LabSim({ level: timberYardLevel }), ad));
        for (let k = 0; k < 12; k++) tick(neutralCommand(n));
        expect(guests[1].ropes).toHaveLength(1);
        expect(guests[1].ropes[0]).toMatchObject({ a: beamIndex, b: ROPE_END_GROUND });
        hs.stop();
    });
});
