import { beforeAll, describe, expect, it } from 'vitest';

import { BEAM_HALF } from '../../src/assets/props.ts';
import { CREVASSE, DITCH, ROUTE_YAW, roadT, routeToWorld, routeU, valleyLevel } from '../../src/levels/valley.ts';
import { GuestSession, HostSession, listGames } from '../../src/net/session.ts';
import { MemoryHub } from '../../src/net/transport.ts';
import { ACTION_NAIL, ACTION_RESET_PROPS, neutralCommand } from '../../src/sim/commands.ts';
import { LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { pose, quatFromYawPitchRoll } from '../../src/voxels/math.ts';

import { Player } from './play.ts';
import { gapsAt, hAt } from './valley-play.ts';

beforeAll(() => initPhysics());

/**
 * Built structures persist through checkpoint recovery (#89, the owner's ruling): the bucket going
 * back to the stage start and a beaver fished out and put back on the bank leave what was built where
 * it was built. A nailed piece that falls out of the world comes back loose (its nails out first), so
 * it never drags the rest across the map; Reset props, an explicit reset, takes every nail out
 * before it puts the props back. Players act by input (the Player helper); set-up places things.
 */

/** Where the structure is built: on the forest road, back from the culvert. */
const AT_U = 24;
const NAMES = ['beam-8', 'beam-9'];

function run(stage: number): LabSim {
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = stage;
    return s;
}

function stand(pl: Player, u: number, t: number): void {
    const w = routeToWorld(u, t);
    pl.s.placePlayer(w.x, w.z, ROUTE_YAW, pl.slot);
    pl.yaw = pl.p.yaw;
    pl.pitch = 0;
    pl.step({}, 20);
}

const beams = (s: LabSim) => NAMES.map((n) => s.entities.find((e) => e.name === n)!);

/**
 * Set-up: two beams crossed on the road, one along it and one across it on top. Then by input: a
 * beaver beside the crossing looks at its top and drives a nail through both (F), and walks off.
 */
function buildCrossed(s: LabSim, pl: Player = new Player(s)): void {
    const t = roadT(AT_U);
    const w = routeToWorld(AT_U, t);
    const y = hAt(AT_U, t);
    const [a, b] = beams(s);
    const along = quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, Math.PI / 2, 0);
    const across = quatFromYawPitchRoll(ROUTE_YAW, Math.PI / 2, 0);
    s.physics.place(a.id, pose(w.x, y + BEAM_HALF.y + 0.02, w.z, along));
    s.physics.place(b.id, pose(w.x, y + 3 * BEAM_HALF.y + 0.06, w.z, across));
    pl.step({}, 90);
    stand(pl, AT_U - 0.6, t + 0.05);
    const top = b.pose.p;
    pl.lookAt(top.x, top.y + BEAM_HALF.y, top.z, 20);
    pl.step({ action: ACTION_NAIL });
    pl.step({}, 30);
    expect(s.joints.graph.nailCount, 'the set-up nail went in').toBeGreaterThan(0);
    stand(pl, AT_U - 6, t);
    pl.step({}, 120);
}

/** Every piece's pose and every nail, to compare before and after. */
function snapshot(s: LabSim) {
    return {
        poses: beams(s).map((e) => ({ p: { ...e.pose.p }, q: { ...e.pose.q } })),
        nails: s.joints.graph.nailCount,
        connections: [...s.joints.graph.connections()].map((c) => ({ id: c.id, a: c.a, b: c.b })),
        strain: [...s.joints.graph.connections()].map((c) => s.joints.strainLevel(c.id))
    };
}

/** Each piece within 1 mm and its rotation within 1e-3 of where it was; the same nails and strain. */
function expectUnchanged(before: ReturnType<typeof snapshot>, after: ReturnType<typeof snapshot>): void {
    expect(after.nails).toBe(before.nails);
    expect(after.connections).toEqual(before.connections);
    expect(after.strain).toEqual(before.strain);
    before.poses.forEach((b, i) => {
        const a = after.poses[i];
        expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y, a.p.z - b.p.z), `${NAMES[i]} moved`).toBeLessThan(0.001);
        const dot = Math.abs(a.q.x * b.q.x + a.q.y * b.q.y + a.q.z * b.q.z + a.q.w * b.q.w);
        expect(1 - dot, `${NAMES[i]} turned`).toBeLessThan(1e-3);
    });
}

/** By input: the bucket carried to the crevasse's edge and tossed in; steps until it is recovered. */
function tossIntoCrevasse(s: LabSim, pl: Player): void {
    const t = roadT(CREVASSE.u);
    const [[a]] = gapsAt(CREVASSE.u);
    const w = routeToWorld(a - 1.1, t);
    s.physics.place(s.bucket.id, pose(w.x, hAt(a - 1.1, t) + 0.05, w.z));
    pl.step({}, 30);
    stand(pl, a - 2.2, t);
    expect(pl.grabBucket(), 'picked up on the near rim').toBe(true);
    pl.yaw = ROUTE_YAW;
    for (let i = 0; i < 400 && routeU(pl.p.x, pl.p.z) < a - 0.5; i++) pl.step({ moveZ: 0.4 });
    pl.pitch = -1.2;
    pl.step({}, 20);
    pl.step({ throw: true });
    for (let i = 0; i < 300 && s.progress.recoveries === 0; i++) pl.step();
    expect(s.progress.recoveries, 'the bucket went back to the stage start').toBe(1);
}

describe('built structures persist through recovery (#89)', () => {
    it('the bucket tossed into the crevasse goes back to the stage start; the nailed beams on the forest road stay as built', () => {
        const s = run(5);
        const pl = new Player(s);
        buildCrossed(s, pl);
        const before = snapshot(s);
        tossIntoCrevasse(s, pl);
        pl.step({}, 60);
        expectUnchanged(before, snapshot(s));
    }, 180_000);

    it('a beaver walks off the culvert’s edge, falls in and is put back on the bank; the nailed beams stay as built', () => {
        const s = run(2);
        const pl = new Player(s);
        buildCrossed(s, pl);
        const before = snapshot(s);
        const t = roadT(DITCH.u);
        const [[a]] = gapsAt(DITCH.u);
        stand(pl, a - 1.5, t);
        pl.yaw = ROUTE_YAW;
        const falls = s.progress.falls;
        for (let i = 0; i < 600 && s.progress.falls === falls; i++) pl.step({ moveZ: 1 });
        expect(s.progress.falls, 'fell in and was put back').toBe(falls + 1);
        pl.step({}, 60);
        expectUnchanged(before, snapshot(s));
    }, 180_000);

    it('online: a guest sees the same nails as the host, built and after Reset props takes them out', async () => {
        const hub = new MemoryHub();
        const host = run(2);
        const hs = await HostSession.start(hub.transport('host'), host, 'valley', 'strc');
        const ad = listGames(hub.channel('lobby', 'watcher'))[0];
        let clock = 0;
        const gsim = new LabSim({ level: valleyLevel, hazards: false });
        const gs = await GuestSession.join(hub.transport('guest'), gsim, ad, { now: () => clock });
        const pl: Player = new Player(host, 0, (c) => {
            gs.sendInput(neutralCommand(0, host.players[1].yaw, 0));
            host.step(c, hs.commandFor(1), [hs.commandFor(2), hs.commandFor(3)]);
            hs.afterStep((slot) => host.interactionIds(slot));
            clock += 1000 / 60;
        });
        pl.step({}, 10);
        expect(host.isSlotActive(1)).toBe(true);
        buildCrossed(host, pl);
        pl.step({}, 30);
        const built = host.joints.graph.nailCount;
        expect(gs.nails.length, 'the guest sees the nails').toBe(built);
        // the host resets the props: the nails come out, and the guest's view loses them too
        pl.step({ action: ACTION_RESET_PROPS });
        pl.step({}, 30);
        expect(host.joints.graph.nailCount).toBe(0);
        expect(gs.nails.length, 'the guest sees them gone').toBe(0);
        gs.leave();
        hs.stop();
    }, 180_000);

    it('Reset props takes every nail out first: the beams are back at their spawns with no nails and no joints left', () => {
        const s = run(2);
        const pl = new Player(s);
        buildCrossed(s, pl);
        const ids = [...s.joints.graph.connections()].map((c) => c.id);
        expect(ids.length).toBeGreaterThan(0);
        // (the level's own joints, not nails: counted before the reset, all but the nails' remain)
        let before = 0;
        s.physics.world.impulseJoints.forEach(() => before++);
        pl.step({ action: ACTION_RESET_PROPS });
        pl.step({}, 60);
        expect(s.joints.graph.nailCount).toBe(0);
        expect(s.joints.graph.size).toBe(0);
        for (const id of ids) expect(s.joints.jointOf(id), `joint ${id}`).toBeUndefined();
        let joints = 0;
        s.physics.world.impulseJoints.forEach(() => joints++);
        expect(joints, 'no stray joints in the physics world').toBe(before - ids.length);
        for (const e of beams(s)) {
            const spawn = s.physics.bodies.get(e.id)!.spawn.p;
            expect(Math.hypot(e.pose.p.x - spawn.x, e.pose.p.z - spawn.z), `${e.name} at its spawn`).toBeLessThan(0.5);
        }
    }, 180_000);
});
