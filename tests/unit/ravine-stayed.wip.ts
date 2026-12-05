/** WIP (Epic 11, #176): the ravine's stayed single-line bay 1 by input. Not collected (rename to .test.ts to run); becomes tests/unit/ravine-play.ts. */
import { beforeAll, it } from 'vitest';

import { BEAM_HALF, PLANK_HALF } from '../../src/assets/props.ts';
import {
    RAVINE,
    VALLEY_STAGES,
    ravinePlank,
    routeT,
    routeToWorld,
    routeU,
    valleyLevel
} from '../../src/levels/valley.ts';
import { ACTION_NAIL, ACTION_ROPE, ACTION_ROPE_ALT, neutralCommand } from '../../src/sim/commands.ts';
import { EXTRA_BEAMS } from '../../src/sim/lab-entities.ts';
import { EYE_HEIGHT, LabSim } from '../../src/sim/lab-sim.ts';
import { initPhysics } from '../../src/sim/physics/world.ts';
import { PLAYER_ROPE } from '../../src/sim/rope-tool.ts';
import { pose, quatRotate } from '../../src/voxels/math.ts';

import { aim } from './bridge-helpers.ts';
import { Player } from './play.ts';
import { NEAR_RIM } from './ravine-helpers.ts';
import { axisUT, ease, hAt, layBeam, nailAt, nailCantilever, standOn, ut, yawUT } from './valley-play.ts';

beforeAll(() => initPhysics());

const T = RAVINE.line;
const LINES = [T - PLANK_HALF.y - 0.005, T + PLANK_HALF.y + 0.005];
const OUT = 1.2;

it('bay 1 by input, stayed from the rocks', () => {
    const log: string[] = [];
    const trace = (l: string) => {
        if (process.env.BAY_TRACE) console.log(l);
    };
    const say = (l: string) => {
        log.push(l);
        console.log('BAY ' + l);
    };
    const s = new LabSim({ level: valleyLevel, hazards: false });
    s.step(neutralCommand(0));
    s.fpActive = true;
    s.progress.step = 5;
    const b0 = VALLEY_STAGES[5].bucket;
    s.physics.place(s.bucket.id, pose(b0.x, b0.y + 0.02, b0.z));
    for (let k = 0; k < 30; k++) s.step(neutralCommand(s.tick + 1));
    const st = routeToWorld(NEAR_RIM - 6, T);
    s.placePlayer(st.x, st.z, yawUT(1, 0));
    const pl = new Player(s);
    pl.yaw = yawUT(1, 0);
    pl.step({}, 20);
    const ent = (n: string) => s.entities.find((e) => e.name === n)!;
    const beam = `beam-${EXTRA_BEAMS}`;
    say(
        `pile: beam at ${JSON.stringify(ut(ent(beam).pose.p))}, plank0 at ${JSON.stringify(ut(ent(ravinePlank(0)).pose.p))}, mass ${s.physics.bodies
            .get(ent(ravinePlank(0)).id)!
            .body.mass()
            .toFixed(1)} kg, eye ${EYE_HEIGHT}`
    );

    /** By input: takes a piece from the pile by its road-side end, backs out onto the road, turns up it and sets it down there. */
    const fetchToLane = (name: string, half: number, laneT: number) => {
        const e = ent(name);
        const c = ut(e.pose.p);
        const ax = axisUT(s, e.id);
        const k = Math.abs(c.t + ax.t - laneT) < Math.abs(c.t - ax.t - laneT) ? 1 : -1;
        const end = (d: number) => routeToWorld(c.u + k * ax.u * d, c.t + k * ax.t * d);
        const st2 = end(half + 0.8);
        pl.walkTo(st2.x, st2.z, 0.1, 3000, 0.6);
        const g = end(half - 0.25);
        pl.lookAt(g.x, e.pose.p.y + 0.06, g.z, 30);
        pl.step({}, 5);
        pl.step({ grab: true });
        const held = () => s.physics.heldIdOf(0) === e.id;
        if (!held()) return `${name}: not taken`;
        say(`  ${name}: taken, piece at ${JSON.stringify(ut(e.pose.p))}, player ${JSON.stringify(ut(pl.p))}`);
        ease(pl, pl.yaw, -0.1, 40);
        // back out towards the lane, facing the piece
        for (let i = 0; i < 60 * 20 && held() && Math.abs(ut(pl.p).t - laneT) > 0.1; i++)
            pl.step({ moveZ: -Math.max(-0.4, Math.min(0.4, (laneT - ut(pl.p).t) * Math.sign(k * ax.t) * 1.5)) });
        say(
            `  ${name}: backed to t ${ut(pl.p).t.toFixed(2)}, held ${held()}, axis t ${axisUT(s, e.id).t.toFixed(2)}, piece at ${JSON.stringify(ut(e.pose.p))}`
        );
        ease(pl, yawUT(1, 0), -0.1, 150);
        pl.step({}, 30);
        say(
            `  ${name}: turned, held ${held()}, axis t ${axisUT(s, e.id).t.toFixed(2)}, piece at ${JSON.stringify(ut(e.pose.p))}, player ${JSON.stringify(ut(pl.p))}`
        );
        ease(pl, pl.yaw, -0.7, 40);
        pl.step({ grab: true });
        pl.step({}, 60);
        return `${name}: fetched to u ${ut(e.pose.p).u.toFixed(2)} t ${ut(e.pose.p).t.toFixed(2)}, axis t ${axisUT(s, e.id).t.toFixed(2)}, held ${held()}`;
    };
    /**
     * By input: a plank from the pile, carried by its middle (a plank's wrist can't hold it by an end:
     * 24 kg at 0.95 m is 224 N m against 70): taken from its +u side, turned to face +t (it then lies
     * along the road), carried to the lane and set down; taken again by its middle from behind (it
     * points ahead), carried up the road until its middle is at `midU`, lowered and let go.
     */
    /** How flat a piece lies: its thin (local z) axis' world up component (1 flat, 0 on edge). */
    const flat = (id: number) => {
        const q = s.physics.bodies.get(id)!.body.rotation();
        return Math.abs(2 * (q.y * q.z - q.w * q.x)).toFixed(2);
    };
    const carryPlank = (name: string, laneT: number, midU: number, settle = -0.75): string => {
        const e = ent(name);
        say(`  ${name}: at the pile, flat ${flat(e.id)}`);
        const held = () => s.physics.heldIdOf(0) === e.id;
        const c = ut(e.pose.p);
        const sw = routeToWorld(c.u + 0.95, c.t);
        pl.walkTo(sw.x, sw.z, 0.08, 3000, 0.5);
        pl.lookAt(e.pose.p.x, e.pose.p.y + 0.05, e.pose.p.z, 30);
        pl.step({}, 5);
        pl.step({ grab: true });
        if (!held()) return `${name}: not taken at the pile`;
        say(`  ${name}: taken, flat ${flat(e.id)}`);
        ease(pl, pl.yaw, -0.2, 30);
        say(`  ${name}: lifted, flat ${flat(e.id)}`);
        ease(pl, yawUT(0, Math.sign(laneT - c.t)), -0.2, 120);
        pl.step({}, 30);
        say(`  ${name}: turned, flat ${flat(e.id)}, axis t ${axisUT(s, e.id).t.toFixed(2)}`);
        for (let i = 0; i < 60 * 20 && held() && Math.abs(ut(e.pose.p).t - laneT) > 0.05; i++)
            pl.step({ moveZ: Math.max(-0.4, Math.min(0.4, (laneT - ut(e.pose.p).t) * Math.sign(laneT - c.t) * 1.5)) });
        ease(pl, pl.yaw, -0.8, 40);
        pl.step({ grab: true });
        pl.step({}, 60);
        const c2 = ut(e.pose.p);
        const a2 = axisUT(s, e.id);
        say(`  ${name}: set down, flat ${flat(e.id)}`);
        const set = `set down at u ${c2.u.toFixed(2)} t ${c2.t.toFixed(2)}, axis t ${a2.t.toFixed(2)}`;
        // again by its middle, from behind
        const bw = routeToWorld(c2.u - 1.75, c2.t);
        pl.walkTo(bw.x, bw.z, 0.08, 3000, 0.4);
        ease(pl, yawUT(1, 0), pl.pitch, 20);
        pl.lookAt(e.pose.p.x, e.pose.p.y + 0.05, e.pose.p.z, 30);
        pl.step({}, 5);
        pl.step({ grab: true });
        if (!held()) return `${name}: ${set}; not taken again`;
        say(`  ${name}: taken again, flat ${flat(e.id)}`);
        ease(pl, yawUT(1, 0), 0.0, 40);
        pl.step({}, 30);
        say(`  ${name}: raised, flat ${flat(e.id)}`);
        for (let i = 0; i < 60 * 30 && held() && ut(e.pose.p).u < midU - 0.03; i++) {
            const me = ut(pl.p);
            const off = laneT - ut(e.pose.p).t;
            pl.yaw = yawUT(1, 0) + Math.max(-0.02, Math.min(0.02, -axisUT(s, e.id).t * Math.sign(axisUT(s, e.id).u)));
            pl.step({
                moveZ: Math.max(0, Math.min(0.4, (midU - ut(e.pose.p).u) * 1.5)),
                moveX: Math.max(-0.3, Math.min(0.3, off * 2))
            });
            if (me.u > NEAR_RIM - 0.4) break;
        }
        // the rest of the way with the wheel (it reaches out)
        for (let i = 0; i < 400 && held() && Math.abs(ut(e.pose.p).u - midU) > 0.03; i++)
            pl.step({
                reach: Math.max(-0.05, Math.min(0.05, (midU - ut(e.pose.p).u) * 0.5)),
                moveX: Math.max(-0.3, Math.min(0.3, (laneT - ut(e.pose.p).t) * 2))
            });
        const before = ut(e.pose.p);
        say(`  ${name}: out, flat ${flat(e.id)}`);
        ease(pl, pl.yaw, settle, 40);
        pl.step({}, 20);
        pl.step({ grab: true });
        pl.step({}, 90);
        const f = ut(e.pose.p);
        return `${name}: ${set}; carried to u ${before.u.toFixed(2)} t ${before.t.toFixed(2)}, let down at u ${f.u.toFixed(2)} t ${f.t.toFixed(2)} y ${e.pose.p.y.toFixed(3)}, axis t ${axisUT(s, e.id).t.toFixed(3)}`;
    };
    // 1 the near cantilevers, by input (the crevasse's recipe), one under each line
    const v = { x: 0, y: 0, z: 0 };
    const tipOfId = (id: number, half: number) => {
        const cb = s.physics.bodies.get(id)!.body;
        quatRotate(cb.rotation(), half, 0, 0, v);
        const p = cb.translation();
        const a = { u: routeU(p.x + v.x, p.z + v.z), t: routeT(p.x + v.x, p.z + v.z), y: p.y + v.y };
        const b = { u: routeU(p.x - v.x, p.z - v.z), t: routeT(p.x - v.x, p.z - v.z), y: p.y - v.y };
        return a.u > b.u ? a : b;
    };
    const tips: { u: number; t: number; y: number }[] = [];
    for (const [k, lt] of LINES.entries()) {
        const beam = `beam-${EXTRA_BEAMS + k}`;
        say(fetchToLane(beam, BEAM_HALF.x, lt));
        const lb = layBeam(pl, beam, [NEAR_RIM, NEAR_RIM + 16], lt, trace, NEAR_RIM - 3.5, {
            mid: NEAR_RIM + OUT - BEAM_HALF.x,
            lower: -1.48,
            keep: true
        });
        say(lb.line);
        const n0 = s.joints.graph.nailCount;
        pl.step({ action: ACTION_NAIL });
        const first = s.joints.graph.nailCount - n0;
        pl.step({}, 10);
        const cn = nailCantilever(pl, beam, lb.t, first, 1);
        const tp = tipOfId(ent(beam).id, BEAM_HALF.x);
        tips.push(tp);
        say(
            `cantilever ${k}: ${first + cn.nails} nails, tip at u ${tp.u.toFixed(2)} t ${(tp.t - T).toFixed(3)} top y ${(tp.y + BEAM_HALF.z).toFixed(3)} (${cn.refusals.join(' | ')})`
        );
        // back off onto the rim
        for (let i = 0; i < 600 && ut(pl.p).u > NEAR_RIM - 2.5; i++) {
            pl.yaw = yawUT(1, 0);
            pl.step({ moveZ: -0.4 });
        }
    }
    const tipU = Math.min(...tips.map((x) => x.u));
    const R = RAVINE.rocks;
    const rockU = NEAR_RIM - R.back;
    /** Walks to (u, t), round behind the cantilever's back end when that crosses the bridge's line. */
    const goTo = (u: number, t: number, near = 0.15): boolean => {
        const me = ut(pl.p);
        if (Math.sign(me.t - T) !== Math.sign(t - T) && Math.max(me.u, u) > NEAR_RIM - 2.4) {
            const a = routeToWorld(NEAR_RIM - 2.9, me.t);
            pl.walkTo(a.x, a.z, 0.3, 3000, 0.5);
            const b = routeToWorld(NEAR_RIM - 2.9, t);
            pl.walkTo(b.x, b.z, 0.3, 3000, 0.5);
        }
        const w = routeToWorld(u, t);
        return pl.walkTo(w.x, w.z, near, 3000, 0.4);
    };
    const LAP1 = 1.25;
    const SHORT = 0.02;
    const name = ravinePlank(17);
    const pid = ent(name).id;
    const pb = s.physics.bodies.get(pid)!.body;
    say(`plank: ${carryPlank(name, T, tipU + 0.6 - PLANK_HALF.x)}`);
    let BACK = 0.12;
    const tieOn = () => {
        quatRotate(pb.rotation(), PLANK_HALF.x - BACK, 0, 0, v);
        const p = pb.translation();
        const sg = routeU(p.x + v.x, p.z + v.z) > routeU(p.x - v.x, p.z - v.z) ? 1 : -1;
        return { x: p.x + sg * v.x, y: p.y + sg * v.y + PLANK_HALF.z, z: p.z + sg * v.z };
    };
    const rest = ut(ent(name).pose.p);
    const pushBy = tipU + PLANK_HALF.x - LAP1 - rest.u;
    say(
        `plank resting: middle u ${rest.u.toFixed(3)} t ${(rest.t - T).toFixed(3)} y ${ent(name).pose.p.y.toFixed(3)}; push by ${pushBy.toFixed(3)}`
    );
    const stays: number[] = [];
    for (const side of [1, -1]) {
        const rockT = T + side * R.half;
        const rockAim = () => {
            const q = s.players[0];
            const fw = routeToWorld(rockU + R.r * 0.7, rockT);
            const a = aim(
                { x: q.x, y: q.y + EYE_HEIGHT, z: q.z },
                { x: fw.x, y: hAt(rockU, rockT) + R.top - 0.35, z: fw.z }
            );
            ease(pl, a.yaw, a.pitch, 20);
            pl.step({}, 5);
        };
        goTo(rockU + 0.9, rockT - side * 0.3, 0.2);
        rockAim();
        const rockAt = { ...s.ropePreview(0, false)!.at };
        // tie on at the plank's tip from the rim on the other side (crossed: the far rock's rope from the near side)
        BACK = side > 0 ? 0.12 : 0.4;
        goTo(NEAR_RIM - 0.3, T - 0.5, 0.1);
        let q = s.players[0];
        const tp = tieOn();
        const a1 = aim({ x: q.x, y: q.y + EYE_HEIGHT, z: q.z }, tp);
        ease(pl, a1.yaw, a1.pitch, 20);
        pl.step({}, 5);
        const pv1 = s.ropePreview(0, false)!;
        pl.step({ action: ACTION_ROPE });
        pl.step({}, 5);
        const now = s.ropeTool.carriedFrom(0);
        if (!now) {
            say(`stay ${side}: tie-first ${pv1.kind}/${pv1.target} from ${JSON.stringify(ut(q))}, NOT tied on`);
            continue;
        }
        const dw2 = routeToWorld(routeU(now.x, now.z) + pushBy, routeT(now.x, now.z));
        const L = Math.hypot(dw2.x - rockAt.x, now.y - rockAt.y, dw2.z - rockAt.z) - SHORT;
        const out = () => s.ropeTool.carried[0]?.paidOut ?? -1;
        for (let i = 0; i < 60 * 30 && out() < L; i++) {
            pl.yaw = yawUT(-1, 0);
            pl.step({
                moveZ: Math.min(0.5, Math.max(0.05, (L - out()) * 0.8)),
                moveX: Math.max(-0.3, Math.min(0.3, -(T + side * 1.0 - ut(pl.p).t) * 1.5))
            });
        }
        const paid = out();
        const ok = goTo(rockU + 0.9, rockT - side * 0.3, 0.2);
        rockAim();
        const pv2 = s.ropePreview(0, true)!;
        const before = new Set([...s.ropes.ropes()].map((r) => r.id));
        pl.step({ action: ACTION_ROPE_ALT });
        pl.step({}, 5);
        const nr = [...s.ropes.ropes()].find((r) => !before.has(r.id));
        if (nr) stays.push(nr.id);
        q = s.players[0];
        say(
            `stay ${side}: designed ${(L + SHORT).toFixed(3)} m less ${SHORT}, paid out ${paid.toFixed(3)}; at the rock ${ok}, hold ${pv2.kind}; tied ${nr ? nr.length.toFixed(3) + ' m' : 'NOT'}`
        );
    }
    // drag it out, taken from behind by its back part (it rests on the cantilevers throughout), until the stays stop it
    {
        const held = () => s.physics.heldIdOf(0) === pid;
        const back = ut(ent(name).pose.p).u - PLANK_HALF.x;
        goTo(back - 0.9, T, 0.08);
        const gp = routeToWorld(back + 0.35, T + 0.05);
        pl.lookAt(gp.x, ent(name).pose.p.y + PLANK_HALF.z, gp.z, 30);
        pl.step({ grab: true });
        say(`  dragging: taken ${held()} from u ${ut(pl.p).u.toFixed(2)}`);
        let maxT = 0;
        let last = -1;
        let stall = 0;
        const yTop = ent(name).pose.p.y + PLANK_HALF.z;
        const goalU = rest.u + pushBy;
        for (
            let i = 0;
            i < 60 * 40 && stall < 60 && held() && ut(ent(name).pose.p).u < goalU + 0.03 && ut(pl.p).u < tipU - 0.9;
            i++
        ) {
            if (i % 30 === 0)
                say(
                    `  drag ${i}: player u ${ut(pl.p).u.toFixed(2)} y ${pl.p.y.toFixed(2)}, middle u ${ut(ent(name).pose.p).u.toFixed(3)} y ${ent(name).pose.p.y.toFixed(3)}, stays ${stays.map((id) => s.ropes.get(id)?.tension.toFixed(0)).join('/')} N`
                );
            pl.yaw = yawUT(1, 0);
            {
                // keep it at the height it rests at: the view's pitch for this hold distance
                const q = s.players[0];
                const want = Math.asin(
                    Math.max(-1, Math.min(1, (yTop - (q.y + EYE_HEIGHT)) / s.physics.rig(0)!.holdDist))
                );
                pl.pitch += Math.max(-0.01, Math.min(0.01, want - pl.pitch));
            }
            pl.step({ moveZ: 0.2, moveX: Math.max(-0.2, Math.min(0.2, (T - ut(ent(name).pose.p).t) * 1.5)) });
            for (const id of stays) maxT = Math.max(maxT, s.ropes.get(id)?.tension ?? 0);
            const m = ut(ent(name).pose.p).u;
            stall = m - last < 0.0003 ? stall + 1 : 0;
            last = m;
        }
        // the first blow nails it where it is held (over the cantilevers) and lets go of it
        const n0 = s.joints.graph.nailCount;
        const pvn = s.joints.preview(
            { x: s.players[0].x, y: s.players[0].y + EYE_HEIGHT, z: s.players[0].z },
            pl.yaw,
            pl.pitch,
            0
        );
        pl.step({ action: ACTION_NAIL });
        say(`  the first blow: ${pvn.refusal} -> ${s.joints.graph.nailCount - n0} nail, held ${held()}`);
        if (held()) pl.step({ grab: true });
        pl.step({}, 60);
        const m = ut(ent(name).pose.p);
        say(
            `shoved: middle u ${m.u.toFixed(3)} (goal ${(rest.u + pushBy).toFixed(3)}) t ${(m.t - T).toFixed(3)} y ${ent(name).pose.p.y.toFixed(3)}, player u ${ut(pl.p).u.toFixed(2)}, stays now ${stays.map((id) => s.ropes.get(id)?.tension.toFixed(0)).join('/')} N, most ${maxT.toFixed(0)}`
        );
        // back off a step and nail the lap, from behind
        for (let i = 0; i < 30; i++) {
            pl.yaw = yawUT(1, 0);
            pl.step({ moveZ: -0.3 });
        }
        const lapU = tipU - 0.45;
        const nr2 = nailAt(
            pl,
            pid,
            [
                [lapU - 0.2, T + 0.04],
                [lapU - 0.2, T - 0.04],
                [lapU, T + 0.04],
                [lapU, T - 0.04],
                [lapU - 0.4, T + 0.04],
                [lapU - 0.4, T - 0.04],
                [lapU + 0.2, T]
            ],
            4
        );
        pl.step({}, 120);
        const m2 = ut(ent(name).pose.p);
        say(
            `nailed: ${nr2.nails} (${nr2.refusals.map((r) => r.split(' (')[0]).join(' ')}), from u ${ut(pl.p).u.toFixed(2)}; middle u ${m2.u.toFixed(3)} y ${ent(name).pose.p.y.toFixed(3)}, stays ${stays.map((id) => s.ropes.get(id)?.tension.toFixed(0)).join('/')} N`
        );
    }
    // 3 walk out onto bay 1, to 0.4 m short of its far end, and stand
    {
        const yaw = yawUT(1, 0);
        let lowest = Infinity;
        for (let i = 0; i < 60 * 30 && ut(pl.p).u < tipU + 0.85; i++) {
            pl.yaw = yaw;
            pl.pitch = 0;
            pl.step({ moveZ: 0.4, moveX: Math.max(-0.2, Math.min(0.2, (T - ut(pl.p).t) * 1.5)) });
            lowest = Math.min(lowest, pl.p.y);
        }
        pl.step({}, 180);
        let util = 0;
        for (const c2 of s.joints.graph.connections())
            util = Math.max(util, s.joints.health.states.get(c2.id)?.util ?? 0);
        const tens = [...s.ropes.ropes()].filter((x) => x.owner === PLAYER_ROPE).map((x) => x.tension.toFixed(0));
        say(
            `walked out: player u ${ut(pl.p).u.toFixed(2)} t ${(ut(pl.p).t - T).toFixed(2)} y ${pl.p.y.toFixed(3)} grounded ${pl.p.grounded}, lowest ${lowest.toFixed(3)}, falls ${s.progress.falls}, nails ${s.joints.graph.nailCount}, stays ${tens.join(', ')} N, util now ${util.toFixed(2)}`
        );
        {
            const e = tipOfId(pid, PLANK_HALF.x);
            say(`  plank tip at u ${e.u.toFixed(2)} t ${(e.t - T).toFixed(3)} y ${e.y.toFixed(3)}`);
        }
        say(
            `events: ${s.events
                .filter((e) => e.kind === 'break' || e.kind === 'rope')
                .map((e) => e.text)
                .join(' | ')}`
        );
    }
    void ACTION_ROPE;
    void PLAYER_ROPE;
    void nailAt;
    void standOn;
    void aim;
    void ease;
    void tipU;
}, 900_000);
