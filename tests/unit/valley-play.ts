/**
 * Valley set-up shared by tests that play its crossings: where a crossing's gaps are along the road,
 * and the bridge (two beams side by side over each gap) placed over them.
 */

import { expect } from 'vitest';

import { BEAM_HALF } from '../../src/assets/props.ts';
import {
    CREVASSE,
    DETOURS,
    DITCH,
    GORGE,
    ROUTE_YAW,
    WALL,
    culvertSeats,
    ditchU,
    roadT,
    routeT,
    routeToWorld,
    routeU,
    valleyHeight,
    valleyLevel
} from '../../src/levels/valley.ts';
import { ACTION_NAIL, neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import { EYE_HEIGHT } from '../../src/sim/lab-sim.ts';
import type { LabSim } from '../../src/sim/lab-sim.ts';
import { WEATHER } from '../../src/sim/weather.ts';
import { pose, quatFromYawPitchRoll } from '../../src/voxels/math.ts';

import { aim } from './bridge-helpers.ts';
import { ALONG_U, cantilever } from './crossing-helpers.ts';
import type { Player } from './play.ts';

/** Ground height at a route-frame point. */
export const hAt = (u: number, t: number): number => {
    const w = routeToWorld(u, t);
    return valleyHeight(w.x, w.z);
};

/**
 * The gaps along the road at a crossing: runs of ground well below its rims (the crevasse's bed is
 * at the fall line itself, so "below the fall line" would miss its edges).
 */
export function gapsAt(cu: number): [number, number][] {
    const t = roadT(cu);
    const rims = Math.min(hAt(cu - 6, t), hAt(cu + 6, t));
    const gaps: [number, number][] = [];
    let start = NaN;
    for (let u = cu - 6; u <= cu + 6; u += 0.02) {
        const low = hAt(u, t) < Math.min(rims, valleyLevel.rules!.fallY + 1) - 0.5;
        if (low && Number.isNaN(start)) start = u;
        if (!low && !Number.isNaN(start)) {
            gaps.push([start, u]);
            start = NaN;
        }
    }
    if (cu === GORGE.u) {
        const [a, b] = gaps.pop()!;
        gaps.push([a, GORGE.u - GORGE.pierHalfU], [GORGE.u + GORGE.pierHalfU, b]);
    }
    return gaps;
}

/**
 * The culvert's foot crossing (#54): on the road it is wider than a beam, so its beams go on the
 * old headwalls at the road's right-hand edge (DITCH.seat), along the line from the near seat to
 * the far one. `lane(u)` is that line's t at u, `gap` the ditch along it (its banks' edges), `top`
 * the higher seat's top.
 */
export const CULVERT = (() => {
    const near = culvertSeats().find((q) => q.bank === -1 && q.side === 1)!;
    const far = culvertSeats().find((q) => q.bank === 1 && q.side === 1)!;
    const slope = (far.t - near.t) / (far.u - near.u);
    const lane = (u: number) => near.t + (u - near.u) * slope;
    let c = DITCH.u;
    for (let i = 0; i < 8; i++) c = ditchU(lane(c));
    return {
        lane,
        slope,
        mid: c,
        gap: [c - DITCH.hw, c + DITCH.hw] as const,
        top: Math.max(near.top, far.top),
        /** The headwalls' inner faces (u) and tops. */
        seats: { near: c - DITCH.seat.reach, nearTop: near.top, far: c + DITCH.seat.reach, farTop: far.top }
    };
})();

/**
 * Two beams side by side over each gap of a crossing, along the road (the bridge, placed). The
 * crossings reworked by #54 are built their own way: the culvert's beams side by side on its
 * right-hand headwalls (CULVERT); the crevasse a nailed cantilever from each rim (3 nails each,
 * tips meeting; set up as foot-crossings.test builds it).
 */
export function bridge(s: LabSim, cu: number, names: string[]): void {
    if (cu === GORGE.u) {
        // the gorge (#54): a beam across the pier, loose, 1.0 m out over each span, and a cantilever
        // from each rim to meet it, nailed 3 each at its back end (as foot-crossings.test builds it)
        const t = 0;
        const gu = GORGE.u + 1.2 * Math.sin(0.06 * t);
        const out = GORGE.hw - GORGE.pierHalfU - (BEAM_HALF.x - GORGE.pierHalfU);
        const pb = s.entities.find((e) => e.name === names[0])!;
        const pc = routeToWorld(gu, t);
        s.physics.place(pb.id, pose(pc.x, WALL.low + 0.1 + BEAM_HALF.z + 0.02, pc.z, ALONG_U));
        const capTop = WALL.low + 0.12;
        expect(cantilever(s, names[1], gu - GORGE.hw, 1, out, t, capTop, 3, 0.55)).toBe(3);
        expect(cantilever(s, names[2], gu + GORGE.hw, -1, out, t, capTop, 3, 0.55)).toBe(3);
        for (let i = 0; i < 120; i++) s.step(neutralCommand(s.tick));
        return;
    }
    if (cu === CREVASSE.u) {
        const t = roadT(cu);
        const c = CREVASSE.u + 0.8 * Math.sin(0.07 * t);
        const top = hAt(c - CREVASSE.hw - 0.6, t);
        expect(cantilever(s, names[0], c - CREVASSE.hw, 1, CREVASSE.hw, t, top, 3)).toBe(3);
        expect(cantilever(s, names[1], c + CREVASSE.hw, -1, CREVASSE.hw, t, top, 3)).toBe(3);
        for (let i = 0; i < 120; i++) s.step(neutralCommand(s.tick));
        return;
    }
    if (cu === DITCH.u) {
        names.slice(0, 2).forEach((name, i) => {
            const dt = (i ? 0.11 : -0.11) * Math.hypot(1, CULVERT.slope);
            const w = routeToWorld(CULVERT.mid, CULVERT.lane(CULVERT.mid) + dt);
            const e = s.entities.find((x) => x.name === name)!;
            s.physics.place(e.id, {
                p: { x: w.x, y: CULVERT.top + 0.2, z: w.z },
                q: quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2 - Math.atan(CULVERT.slope), Math.PI / 2, 0)
            });
        });
        for (let i = 0; i < 120; i++) s.step(neutralCommand(s.tick));
        return;
    }
    const t = roadT(cu);
    let n = 0;
    for (const [a, b] of gapsAt(cu)) {
        const rim = Math.max(hAt(a - 0.3, t), hAt(b + 0.3, t));
        for (const dt of [-0.11, 0.11]) {
            const w = routeToWorld((a + b) / 2, t + dt);
            const name = names[n++];
            const e = s.entities.find((x) => x.name === name)!;
            s.physics.place(e.id, {
                p: { x: w.x, y: rim + 0.2, z: w.z },
                q: quatFromYawPitchRoll(ROUTE_YAW + Math.PI / 2, Math.PI / 2, 0)
            });
        }
    }
    for (let i = 0; i < 120; i++) s.step(neutralCommand(s.tick));
}

/**
 * Walks up the road by input without stopping, steering at a point 2 m ahead on `lane` (the road's
 * middle line unless given), until past `to`. Returns the ticks taken, or -1 if it never got there.
 * On the mountain road's ice (#86) a beaver can't stop and wait without sliding back, so a walk over
 * it is one walk, not a stop at every metre.
 */
export function walkUpRoad(
    pl: Player,
    to: number,
    lane: (u: number) => number = roadT,
    cmd: Partial<PlayerCommand> = {},
    max = 60 * 120
): number {
    for (let n = 0; n < max; n++) {
        const u = routeU(pl.p.x, pl.p.z);
        if (u >= to) return n;
        const a = routeToWorld(u + 2, lane(u + 2));
        pl.yaw = Math.atan2(-(a.x - pl.p.x), -(a.z - pl.p.z));
        pl.step({ moveZ: 1, ...cmd });
    }
    return -1;
}

/** A body's long (x) axis in the route frame: { u, t } components (unit, horizontal). */
export function axisUT(s: LabSim, id: number): { u: number; t: number } {
    const q = s.physics.bodies.get(id)!.body.rotation();
    const x = 1 - 2 * (q.y * q.y + q.z * q.z);
    const z = 2 * (q.x * q.z - q.w * q.y);
    const u = (x - z) * Math.SQRT1_2;
    const t = (x + z) * Math.SQRT1_2;
    const n = Math.hypot(u, t) || 1;
    return { u: u / n, t: t / n };
}

/** Where a world point is in the route frame. */
export const ut = (p: { x: number; z: number }) => ({ u: routeU(p.x, p.z), t: routeT(p.x, p.z) });

/** The view yaw that looks along the route frame direction (du, dt). */
export const yawUT = (du: number, dt: number): number => {
    const w0 = routeToWorld(0, 0);
    const w1 = routeToWorld(du, dt);
    return Math.atan2(-(w1.x - w0.x), -(w1.z - w0.z));
};

/** Eases the view to (yaw, pitch) over `k` ticks, the short way round, as a mouse would. */
export function ease(pl: Player, yaw: number, pitch: number, k: number): void {
    const y0 = yaw + Math.atan2(Math.sin(pl.yaw - yaw), Math.cos(pl.yaw - yaw));
    const p0 = pl.pitch;
    for (let i = 1; i <= k; i++) {
        pl.yaw = y0 + ((yaw - y0) * i) / k;
        pl.pitch = p0 + ((pitch - p0) * i) / k;
        pl.step();
    }
}

/** The view's pitch while carrying a beam: high enough that its far end clears the ground rising to a rim. */
const CARRY_VIEW_PITCH = -0.1;

/** Where a beam laid by `layBeam` ended (route frame), and how far its axis is off the road's (|t| of the unit axis). */
export interface LaidBeam {
    name: string;
    u: number;
    t: number;
    y: number;
    skew: number;
    line: string;
}

/** How `layBeam` ends. */
export interface LayOptions {
    /** Where the beam's middle goes (u); the gap's middle unless given. */
    mid?: number;
    /** The view's pitch it is lowered at (-0.7 unless given; steeper rests a beam held out over a gap on the rim). */
    lower?: number;
    /** Keep hold of it at the end (to nail it), rather than let it down. */
    keep?: boolean;
    /** The view's pitch it is carried at, once taken again (over a span already built: 0.25 unless given). */
    carryPitch?: number;
}

/**
 * Lays one beam across a gap of a crossing by input: walks to the beam's end nearer the road,
 * takes it by that end, turns up the road (+u) with it pointing ahead, walks the lane `t` until its
 * middle is over the gap's middle (stepping up to the rim if lowering it drew it in), squares
 * it with the road, and lets it down onto both rims. Returns a line describing where it ended.
 */
export function layBeam(
    pl: Player,
    name: string,
    gap: [number, number],
    t: number,
    trace?: (line: string) => void,
    approach = gap[0] - 3.5,
    opts: LayOptions = {}
): LaidBeam {
    const s = pl.s;
    const e = s.entities.find((x) => x.name === name)!;
    const held = () => s.physics.heldIdOf(pl.slot) === e.id;
    const lower = opts.lower ?? -0.7;
    // in the rain, wet timber slips out of one pair of hands (#88): alone, wait it out
    const raining = () => !!s.hazards.weather?.busy && s.hazards.weather.kind === WEATHER.rain;
    const waitOutRain = () => {
        for (let i = 0; i < 60 * 240 && raining(); i++) pl.step();
    };
    const mid = opts.mid ?? (gap[0] + gap[1]) / 2;
    const at = () => ut(e.pose.p);
    /** Turns until the beam points straight up the road. */
    const square = () => {
        for (let n = 0; n < 6 && Math.abs(axisUT(s, e.id).t) > 0.02; n++) {
            // the beam's axis, the way it points out from the player
            const a = axisUT(s, e.id);
            const me = ut(pl.p);
            const sg = a.u * (at().u - me.u) + a.t * (at().t - me.t) < 0 ? -1 : 1;
            const d = yawUT(1, 0) - yawUT(a.u * sg, a.t * sg);
            ease(pl, pl.yaw + Math.atan2(Math.sin(d), Math.cos(d)), pl.pitch, 30);
            pl.step({}, 10);
        }
    };
    let tries = 0;
    for (; tries < 4; tries++) {
        waitOutRain();
        const c = ut(e.pose.p);
        const ax = axisUT(s, e.id);
        const k = Math.abs(c.t + ax.t - roadT(c.u + ax.u)) < Math.abs(c.t - ax.t - roadT(c.u - ax.u)) ? 1 : -1;
        const end = (d: number) => routeToWorld(c.u + k * ax.u * d, c.t + k * ax.t * d);
        const stand = end(2.4);
        pl.walkTo(stand.x, stand.z, 0.1, 3000, 0.6);
        trace?.(`${name}: at the end, player ${JSON.stringify(ut(pl.p))}, beam ${JSON.stringify(c)}`);
        const g = end(1.35);
        pl.lookAt(g.x, e.pose.p.y + 0.07, g.z, 30);
        pl.step({}, 5);
        pl.step({ grab: true });
        if (!held()) continue;
        const rel = () => {
            const me = ut(pl.p);
            return `beam at du ${(at().u - me.u).toFixed(2)} dt ${(at().t - me.t).toFixed(2)}`;
        };
        trace?.(`${name}: picked up, ${rel()}`);
        ease(pl, pl.yaw, CARRY_VIEW_PITCH, 40);
        trace?.(`${name}: lifted, ${rel()}`);
        ease(pl, yawUT(1, 0), CARRY_VIEW_PITCH, 120);
        trace?.(`${name}: turned, ${rel()}`);
        square();
        trace?.(`${name}: squared, ${rel()}`);
        // up the lane until the beam's middle is over the gap's middle, or the player at the rim
        // facing along the road (turning slowly: a beam held by its end lags a quick turn), and
        // sidestepping onto the lane rather than turning towards it
        for (let i = 0; i < 60 * 60 && held() && routeU(pl.p.x, pl.p.z) < approach; i++) {
            const me = ut(pl.p);
            // turn to keep the beam itself along the road (it may be held askew of the view)
            // (the road's direction on the way; straight across, +u, for the last 6 m)
            const road = me.u > gap[0] - 6 ? 0 : Math.atan2(roadT(me.u + 2) - roadT(me.u), 2);
            const a = axisUT(s, e.id);
            const sg = a.u * (at().u - me.u) + a.t * (at().t - me.t) < 0 ? -1 : 1;
            const skew = Math.atan2(a.t * sg, a.u * sg) - road;
            const dy = yawUT(Math.cos(road), Math.sin(road)) - yawUT(Math.cos(road + skew), Math.sin(road + skew));
            pl.yaw += Math.max(-0.01, Math.min(0.01, Math.atan2(Math.sin(dy), Math.cos(dy))));
            const off = t - at().t;
            pl.step({
                moveZ: Math.abs(skew) > 0.3 ? 0 : 0.6,
                moveX: Math.max(-0.4, Math.min(0.4, off * 1.5))
            });
            if (i % 60 === 0)
                trace?.(`${name}:   walking, ${rel()}, raining ${raining()}, player ${JSON.stringify(me)}`);
        }
        // on solid ground short of the crossing (`approach`): set it down and take it again from
        // behind by its near end, so it points straight ahead (carried by an end round the road's
        // bends, it twists in the hands); onto the lane there, then straight on slowly
        if (!held()) {
            trace?.(`${name}: slipped out at u ${at().u.toFixed(2)} (raining ${raining()})`);
            continue;
        }
        ease(pl, pl.yaw, -0.7, 30);
        pl.step({ grab: true });
        pl.step({}, 60);
        const c2 = at();
        const a2 = axisUT(s, e.id);
        const f2 = a2.u < 0 ? -1 : 1;
        const behind = (d: number) => routeToWorld(c2.u - f2 * a2.u * d, c2.t - f2 * a2.t * d);
        const st2 = behind(2.4);
        pl.walkTo(st2.x, st2.z, 0.1, 900, 0.4);
        const g2 = behind(1.35);
        pl.lookAt(g2.x, e.pose.p.y + 0.07, g2.z, 30);
        pl.step({}, 5);
        pl.step({ grab: true });
        if (!held()) {
            trace?.(`${name}: not taken again at u ${at().u.toFixed(2)}`);
            continue;
        }
        // (over a span already built, held high: low, its far end butts into the laid beams)
        ease(pl, pl.yaw, approach < gap[0] - 3.5 ? (opts.carryPitch ?? 0.25) : CARRY_VIEW_PITCH, 40);
        pl.step({}, 30);
        square();
        for (let i = 0; i < 240 && held() && Math.abs(at().t - t) > 0.03; i++)
            pl.step({ moveX: Math.max(-0.25, Math.min(0.25, (t - at().t) * 1.5)) });
        trace?.(`${name}: settled, ${rel()}, held ${held()}, y ${e.pose.p.y.toFixed(2)}`);
        let last = routeU(pl.p.x, pl.p.z);
        for (let i = 0; i < 60 * 30 && held() && at().u < mid && routeU(pl.p.x, pl.p.z) < gap[0] - 0.35; i++) {
            // stopped against a step (a laid beam's end): on with a hop
            const stuck = i % 30 === 29 && routeU(pl.p.x, pl.p.z) - last < 0.05;
            if (i % 30 === 29) last = routeU(pl.p.x, pl.p.z);
            pl.step({
                moveZ: stuck ? 0.8 : 0.3,
                jump: stuck && pl.p.grounded,
                moveX: Math.max(-0.15, Math.min(0.15, (t - at().t) * 1.0))
            });
            if (i % 30 === 0)
                trace?.(`${name}:   on, ${rel()}, y ${e.pose.p.y.toFixed(2)}, player ${JSON.stringify(ut(pl.p))}`);
        }
        if (held()) break;
        trace?.(`${name}: slipped out at u ${at().u.toFixed(2)} (raining ${raining()})`);
    }
    trace?.(
        `${name}: carried, player ${JSON.stringify(ut(pl.p))}, beam ${JSON.stringify(at())}, raining ${raining()}, tick ${s.tick}`
    );
    if (!held())
        return { name, u: at().u, t: at().t, y: e.pose.p.y, skew: 0, line: `${name}: not carried (${tries} tries)` };
    pl.step({}, 20);
    // square it with the road, then line its middle up on the lane
    square();
    // lower it towards the rims (lowering the view brings the held end in), then put its middle
    // over the gap's middle and on the lane: the wheel to slide it out or in, sidesteps across
    ease(pl, pl.yaw, lower, 40);
    pl.step({}, 20);
    square();
    trace?.(
        `${name}: lowered, player ${JSON.stringify(ut(pl.p))}, beam ${JSON.stringify(at())} y ${e.pose.p.y.toFixed(2)}`
    );
    for (let i = 0; i < 600; i++) {
        const du = mid - at().u;
        const dt = t - at().t;
        if (Math.abs(du) < 0.04 && Math.abs(dt) < 0.03) break;
        // step towards it while there's ground to step on (the wheel only brings it nearer)
        const room = gap[0] - 0.2 - routeU(pl.p.x, pl.p.z);
        const stepIn = Math.abs(du) >= 0.04 && (du < 0 || room > 0);
        pl.step({
            moveZ: stepIn ? Math.max(-0.25, Math.min(0.25, du * 1.5)) : 0,
            reach: Math.abs(du) < 0.04 || stepIn ? 0 : Math.max(-0.05, Math.min(0.05, du * 0.5)),
            moveX: Math.abs(dt) < 0.03 ? 0 : Math.max(-0.3, Math.min(0.3, dt * 2))
        });
    }
    pl.step({}, 20);
    const aligned = `${(at().u - mid).toFixed(2)} along, ${(at().t - t).toFixed(2)} across and skew ${axisUT(s, e.id).t.toFixed(2)} before letting go`;
    if (opts.keep) {
        const f = at();
        const line = `${name}: held at u ${f.u.toFixed(2)}, t ${f.t.toFixed(2)} (${aligned}), y ${e.pose.p.y.toFixed(2)}, ${tries + 1} tries`;
        return { name, u: f.u, t: f.t, y: e.pose.p.y, skew: Math.abs(axisUT(s, e.id).t), line };
    }
    pl.step({ grab: true });
    pl.step({}, 120);
    const f = at();
    const a = axisUT(s, e.id);
    const line = `${name}: u ${f.u.toFixed(2)} (gap ${gap[0].toFixed(2)}-${gap[1].toFixed(2)}), t ${f.t.toFixed(2)} (lane ${t.toFixed(2)}, ${aligned}), y ${e.pose.p.y.toFixed(2)}, axis t ${a.t.toFixed(2)}, ${tries + 1} tries`;
    return { name, u: f.u, t: f.t, y: e.pose.p.y, skew: Math.abs(a.t), line };
}

/**
 * By input: hammer blows at points on a piece's top (route frame u, t; the height read from the
 * piece as it lies), the view eased onto each in turn, until `want` nails have gone in. Returns how
 * many went in, and each blow's refusal.
 */
export function nailAt(
    pl: Player,
    id: number,
    points: readonly (readonly [number, number])[],
    want: number
): { nails: number; refusals: string[] } {
    const s = pl.s;
    const body = s.physics.bodies.get(id)!.body;
    const start = s.joints.graph.nailCount;
    const refusals: string[] = [];
    for (const [u, t] of points) {
        if (s.joints.graph.nailCount - start >= want) break;
        const w = routeToWorld(u, t);
        const q = s.players[pl.slot];
        // (a beam lies near level: its top over (u, t) is its centre's height plus its half depth)
        const l = aim(
            { x: q.x, y: q.y + EYE_HEIGHT, z: q.z },
            { x: w.x, y: body.translation().y + BEAM_HALF.z, z: w.z }
        );
        ease(pl, l.yaw, l.pitch, 12);
        pl.step({}, 6);
        const p = s.players[pl.slot];
        const pv = s.joints.preview({ x: p.x, y: p.y + EYE_HEIGHT, z: p.z }, pl.yaw, pl.pitch, pl.slot);
        const me = ut(p);
        refusals.push(
            `${pv.refusal} (at ${u.toFixed(2)}, ${t.toFixed(2)} from ${me.u.toFixed(2)}, ${me.t.toFixed(2)} pitch ${pl.pitch.toFixed(2)}, into ${pv.a} -> ${pv.b})`
        );
        pl.step({ action: ACTION_NAIL });
    }
    return { nails: s.joints.graph.nailCount - start, refusals };
}

/** By input: walks the line `t` to u, facing up the road (backing where it is behind), looking down at `pitch`. */
export function standOn(pl: Player, u: number, t: number, pitch: number, dir = 1): void {
    ease(pl, yawUT(dir, 0), pitch, 20);
    for (let i = 0; i < 360 && Math.abs(ut(pl.p).u - u) > 0.04; i++)
        pl.step({
            moveZ: Math.max(-0.3, Math.min(0.3, dir * (u - ut(pl.p).u) * 1.5)),
            moveX: Math.max(-0.2, Math.min(0.2, dir * (t - ut(pl.p).t) * 1.5))
        });
    pl.step({}, 20);
}

/**
 * By input: nails a cantilever laid along the road (its back end on the rim, reaching +u) to the rock
 * with 4 nails half a metre apart, `first` already in (the blow that let go of it). From behind its
 * back end, looking steeply down, by that end; then from on it, looking back down, 0.5-0.6 m in from
 * that end. (One connection takes 4 nails and holds a turn by their spread, breaking.ts: 3 close
 * together tear out of the stone under a beaver carrying a beam or the bucket at the tip.)
 */
export function nailCantilever(
    pl: Player,
    name: string,
    t: number,
    first: number,
    /** The way it reaches out over the gap: +1 up the road (from the near rim), -1 down it (the far). */
    dir = 1
): { nails: number; refusals: string[] } {
    const e = pl.s.entities.find((x) => x.name === name)!;
    const back = ut(e.pose.p).u - dir * BEAM_HALF.x;
    const at = (k: number) => back + dir * k;
    const pts = (ks: number[]) =>
        ks.flatMap(
            (k) =>
                [
                    [at(k), t + 0.05],
                    [at(k), t - 0.05]
                ] as [number, number][]
        );
    standOn(pl, at(-0.3), t, -1.2, dir);
    const a = nailAt(pl, e.id, pts([0.06, 0.12]), Math.max(0, 2 - first));
    standOn(pl, at(0.85), t, -1.2, dir);
    const b = nailAt(pl, e.id, pts([0.6, 0.54, 0.48]), 4 - first - a.nails);
    return { nails: a.nails + b.nails, refusals: [...a.refusals, ...b.refusals] };
}

/** The crevasse's edges (u) and road line (t) where its bridge goes. */
export const CREVASSE_AT = (() => {
    const t = roadT(CREVASSE.u);
    const c = CREVASSE.u + 0.8 * Math.sin(0.07 * t);
    return { t, near: c - CREVASSE.hw, far: c + CREVASSE.hw };
})();

/**
 * The crevasse's old single-cantilever build, by input, alone from the near side. Not the design (D2 is
 * crevasseTwoCantilevers): kept for Epic 5's crevasse-step row, which reports it, as its anchor or its
 * lap tears under a beaver with the bucket (#183):
 * 1. `near` (a beam) held out by its back end until its tip reaches the middle, lowered until its
 *    back end rests on the rim, and nailed there while held (the blow nails it and lets go of it),
 *    then two nails more behind the first;
 * 2. `far` carried out along it and let down from its tip onto the far rim, loose;
 * 3. if `farNails`, that many nails through the far beam's near end into the near beam's tip
 *    (the gorge's lever: beam to beam).
 * Then back off it to the rim. Returns the line the beams lie on, and what was built.
 */
export function crevasseByInput(
    pl: Player,
    farNails: number,
    trace?: (line: string) => void,
    near = 'beam-9',
    far = 'beam-10'
): { t: number; lines: string[]; nearNails: number; farNails: number; refusals: string[] } {
    const s = pl.s;
    const C = CREVASSE_AT;
    const lines: string[] = [];
    const id = (name: string) => s.entities.find((x) => x.name === name)!.id;
    // 1 the near cantilever
    const b9 = layBeam(pl, near, [C.near, C.far], C.t, trace, C.near - 3.5, {
        mid: C.near + CREVASSE.hw - BEAM_HALF.x,
        lower: -1.48,
        keep: true
    });
    lines.push(b9.line);
    trace?.(b9.line);
    const before = s.joints.graph.nailCount;
    // (the crosshair is on the beam where it is held, by its end: the first blow goes in there and
    // lets go of it; the beam's back end rests on the rim, its middle 0.6 m out, and one nail holds it)
    pl.step({ action: ACTION_NAIL });
    const first = s.joints.graph.nailCount - before;
    pl.step({}, 10);
    const behind = C.near - 0.75;
    const rest = nailAt(
        pl,
        id(near),
        [
            [behind - 0.09, b9.t + 0.05],
            [behind - 0.09, b9.t - 0.05],
            [behind - 0.18, b9.t + 0.05],
            [behind - 0.18, b9.t - 0.05],
            [behind + 0.09, b9.t + 0.05],
            [behind + 0.09, b9.t - 0.05]
        ],
        3 - first
    );
    const nearNails = first + rest.nails;
    {
        const bb = s.physics.bodies.get(id(near))!.body;
        const p = bb.translation();
        const q = bb.rotation();
        // (the beam's long axis' rise per metre along it, times its half length)
        const rise = 2 * (q.x * q.y + q.w * q.z) * BEAM_HALF.x;
        lines.push(
            `${near}: nailed, its back end's top at ${(p.y - rise + BEAM_HALF.z).toFixed(3)}, its tip's at ${(p.y + rise + BEAM_HALF.z).toFixed(3)} (the rim behind ${hAt(C.near - 1.3, C.t).toFixed(3)})`
        );
        trace?.(lines[lines.length - 1]);
    }
    const refusals = [first ? 'none' : 'first blow refused', ...rest.refusals];
    trace?.(`${near}: ${nearNails} nails (${refusals.join(' ')})`);
    // back to the rim, to fetch the far beam
    pl.step({}, 30);
    const tip = ut(s.entities.find((x) => x.name === near)!.pose.p).u + BEAM_HALF.x;
    // 2 the far beam, from the near beam's tip onto the far rim
    const b10 = layBeam(pl, far, [tip, C.far], b9.t, trace, C.near - 4.5);
    lines.push(b10.line);
    trace?.(b10.line);
    // 3 its near end nailed into the near beam's tip
    let fn = 0;
    if (farNails > 0) {
        // stood on the near beam 0.35 m short of where the beams overlap, looking down onto it
        const o = (tip + b10.u - BEAM_HALF.x) / 2;
        ease(pl, yawUT(1, 0), -0.5, 20);
        for (let i = 0; i < 240 && Math.abs(ut(pl.p).u - (o - 0.35)) > 0.04; i++)
            pl.step({
                moveZ: Math.max(-0.3, Math.min(0.3, (o - 0.35 - ut(pl.p).u) * 1.5)),
                moveX: Math.max(-0.2, Math.min(0.2, (b9.t - ut(pl.p).t) * 1.5))
            });
        pl.step({}, 20);
        const r = nailAt(
            pl,
            id(far),
            // (on the far beam's own line: it may lie a few cm off the near one's)
            [
                [o, b10.t + 0.04],
                [o, b10.t - 0.04],
                [o - 0.09, b10.t + 0.04],
                [o - 0.09, b10.t - 0.04],
                [o + 0.09, b10.t + 0.04],
                [o + 0.09, b10.t - 0.04]
            ],
            farNails
        );
        fn = r.nails;
        refusals.push(...r.refusals);
        trace?.(`${far}: ${fn} nails into ${near}'s tip (${r.refusals.join(' ')})`);
    }
    // back off it onto the rim, facing on
    const yaw = yawUT(1, 0);
    for (let i = 0; i < 60 * 20 && ut(pl.p).u > C.near - 1.5; i++) {
        pl.yaw = yaw;
        pl.step({ moveZ: -0.35, moveX: Math.max(-0.2, Math.min(0.2, (b9.t - ut(pl.p).t) * 1.5)) });
    }
    // (the line the near beam lies on now it is nailed: it settles a little from where it was held)
    return { t: ut(s.entities.find((x) => x.name === near)!.pose.p).t, lines, nearNails, farNails: fn, refusals };
}

/** The gorge's edges and pier (u) where the road (t) crosses it. */
export const GORGE_AT = (() => {
    const t = roadT(GORGE.u);
    const gu = GORGE.u + 1.2 * Math.sin(0.06 * t);
    return { t, gu, near: gu - GORGE.hw, far: gu + GORGE.hw };
})();

/**
 * The gorge by input, alone from the near side: a chain of three beams, each nailed (Epic 5's lever,
 * #54, laid from the near rim):
 * 1. `near` held out 2.55 m over the near span by its back end, let down onto the rim at a steep
 *    view and nailed to the rock with 4 nails half a metre apart (the blow that lets go of it, one
 *    more by its back end, two by the edge from on it): it carries a beaver with a beam at its tip;
 * 2. `pier` carried out along it and let down across the pier with its near end 0.3 m onto the
 *    tip, nailed through that end into the tip (3), then to the pier from on it (4; the pier takes
 *    nails, the owner's ruling): out past the pier a beaver with a beam would turn it off the tip;
 * 3. `far` carried out over both and let down from 0.4 m onto the pier beam's far end onto the far
 *    rim, and nailed through its near end into the pier beam (beam to beam, 3).
 * Then back off it all to the near rim. Returns the line the beams lie on, and the nails.
 */
export function gorgeByInput(
    pl: Player,
    trace?: (line: string) => void,
    near = 'beam-6',
    pier = 'beam-5',
    far = 'beam-7'
): {
    t: number;
    lines: string[];
    nails: { near: number; pier: number; toPier: number; far: number };
    refusals: string[];
} {
    const s = pl.s;
    const G = GORGE_AT;
    const lines: string[] = [];
    const refusals: string[] = [];
    const id = (name: string) => s.entities.find((x) => x.name === name)!.id;
    const uOf = (name: string) => ut(s.entities.find((x) => x.name === name)!.pose.p).u;
    const log = (l: string) => {
        lines.push(l);
        trace?.(l);
    };
    const where = (what: string) => {
        const nb = s.entities.find((x) => x.name === near)!.pose.p;
        trace?.(
            `gorge ${what}: player u ${ut(pl.p).u.toFixed(2)} y ${pl.p.y.toFixed(2)}, falls ${s.progress.falls}, ${near} at u ${ut(nb).u.toFixed(2)} y ${nb.y.toFixed(2)}, ${pier} at u ${uOf(pier).toFixed(2)} y ${s.entities.find((x) => x.name === pier)!.pose.p.y.toFixed(2)}`
        );
    };
    // 1 the near cantilever, 2.55 m out (0.65 m of it on the rim)
    const b6 = layBeam(pl, near, [G.near, G.far], G.t, trace, G.near - 3.5, {
        mid: G.near + 2.55 - BEAM_HALF.x,
        lower: -1.48,
        keep: true
    });
    log(b6.line);
    const n0 = s.joints.graph.nailCount;
    pl.step({ action: ACTION_NAIL });
    const first = s.joints.graph.nailCount - n0;
    refusals.push(first ? 'none' : 'first blow refused');
    pl.step({}, 10);
    // (stood on its back end where it was held: off it onto the rim, and 4 nails in all, half a metre
    // apart: it carries a beaver with a beam out at its tip)
    const r6 = nailCantilever(pl, near, b6.t, first);
    refusals.push(...r6.refusals);
    const nearNails = first + r6.nails;
    const tip = uOf(near) + BEAM_HALF.x;
    log(
        `${near}: ${nearNails} nails, ${(G.near - (tip - 2 * BEAM_HALF.x)).toFixed(2)} m on the rim, its tip at u ${tip.toFixed(2)}`
    );
    where('near beam nailed');
    pl.step({}, 30);
    // 2 the pier beam, carried out along it and let down across the pier, its near end 0.3 m onto the
    // tip; nailed through that end into the tip (beam to beam), from the near beam
    const b5 = layBeam(pl, pier, [tip, G.far], b6.t, trace, G.near - 4.5, { mid: tip - 0.3 + BEAM_HALF.x });
    log(b5.line);
    where('pier beam let down');
    const o5 = (tip + uOf(pier) - BEAM_HALF.x) / 2;
    standOn(pl, o5 - 0.35, b6.t, -1.0);
    where('stood to nail the pier beam');
    const r5 = nailAt(
        pl,
        id(pier),
        [
            [o5, b5.t + 0.04],
            [o5, b5.t - 0.04],
            [o5 - 0.09, b5.t + 0.04],
            [o5 - 0.09, b5.t - 0.04],
            [o5 + 0.09, b5.t + 0.04],
            [o5 + 0.09, b5.t - 0.04]
        ],
        3
    );
    refusals.push(...r5.refusals);
    log(
        `${pier}: ${r5.nails} nails into ${near}'s tip (${r5.refusals.join(' ')}), its middle ${(uOf(pier) - G.gu).toFixed(2)} m from the pier's`
    );
    // and to the pier, from on it just short of the pier, looking steeply down (out past the pier a
    // beaver with a beam turns it about the pier, and its end lifts off the tip)
    standOn(pl, G.gu - 0.45, b5.t, -1.2);
    const rp = nailAt(
        pl,
        id(pier),
        [
            [G.gu - 0.07, b5.t + 0.05],
            [G.gu - 0.07, b5.t - 0.05],
            [G.gu + 0.07, b5.t + 0.05],
            [G.gu + 0.07, b5.t - 0.05],
            [G.gu, b5.t + 0.05],
            [G.gu, b5.t - 0.05]
        ],
        4
    );
    refusals.push(...rp.refusals);
    log(`${pier}: ${rp.nails} nails into the pier (${rp.refusals.join(' ')})`);
    where('pier beam nailed to the pier');
    // 3 the far beam, from 0.4 m onto the pier beam's far end onto the far rim
    const pend = uOf(pier) + BEAM_HALF.x;
    const b7 = layBeam(pl, far, [pend, G.far], b5.t, trace, G.near - 4.5, {
        mid: pend - 0.4 + BEAM_HALF.x,
        carryPitch: 0.1
    });
    log(b7.line);
    where('far beam laid');
    const o = (pend + uOf(far) - BEAM_HALF.x) / 2;
    standOn(pl, o - 0.35, b5.t, -1.0);
    const r7 = nailAt(
        pl,
        id(far),
        [
            [o, b7.t + 0.04],
            [o, b7.t - 0.04],
            [o - 0.09, b7.t + 0.04],
            [o - 0.09, b7.t - 0.04],
            [o + 0.09, b7.t + 0.04],
            [o + 0.09, b7.t - 0.04]
        ],
        3
    );
    refusals.push(...r7.refusals);
    log(
        `${far}: ${r7.nails} nails into ${pier} (${r7.refusals.join(' ')}), on the far rim ${(uOf(far) + BEAM_HALF.x - G.far).toFixed(2)} m`
    );
    // back off it all onto the near rim, facing on
    for (let i = 0; i < 60 * 30 && ut(pl.p).u > G.near - 1.5; i++) {
        pl.yaw = yawUT(1, 0);
        pl.step({ moveZ: -0.35, moveX: Math.max(-0.2, Math.min(0.2, (b6.t - ut(pl.p).t) * 1.5)) });
    }
    return {
        t: ut(s.entities.find((x) => x.name === near)!.pose.p).t,
        lines,
        nails: { near: nearNails, pier: r5.nails, toPier: rp.nails, far: r7.nails },
        refusals
    };
}

/**
 * The crevasse as designed (#54 D2), by input, alone: a nailed cantilever from each rim, their tips
 * meeting in the middle (Epic 5's option 0). beam-9 off the near rim as crevasseByInput lays it, 4
 * nails spread; beam-10 carried round by the boulders (DETOURS.crevasse) to the far bank, set down,
 * taken again by its far end facing back over the gap, pushed out off the far rim to meet beam-9's
 * tip, and nailed there, 4 spread. Then back round by the boulders to the near side.
 */
export function crevasseTwoCantilevers(
    pl: Player,
    trace?: (line: string) => void
): {
    t: number;
    lines: string[];
    nails: { near: number; far: number };
    tips: { near: number; far: number };
    carryTicks: number;
    refusals: string[];
} {
    const s = pl.s;
    const C = CREVASSE_AT;
    const lines: string[] = [];
    const log = (l: string) => {
        lines.push(l);
        trace?.(l);
    };
    const ent = (n: string) => s.entities.find((x) => x.name === n)!;
    const mid = (C.near + C.far) / 2;
    const path = DETOURS.crevasse.t;
    // 1 beam-9, its tip at the middle
    const b9 = layBeam(pl, 'beam-9', [C.near, C.far], C.t, trace, C.near - 3.5, {
        mid: mid - BEAM_HALF.x,
        lower: -1.48,
        keep: true
    });
    log(b9.line);
    const n0 = s.joints.graph.nailCount;
    pl.step({ action: ACTION_NAIL });
    const first = s.joints.graph.nailCount - n0;
    pl.step({}, 10);
    const r9 = nailCantilever(pl, 'beam-9', b9.t, first, 1);
    const near = first + r9.nails;
    log(`beam-9: ${near} nails, its tip at u ${(ut(ent('beam-9').pose.p).u + BEAM_HALF.x).toFixed(2)}`);
    // 2 beam-10 carried round: taken by its end, along the boulders' line (t) over the crevasse
    const e = ent('beam-10');
    const held = () => s.physics.heldIdOf(pl.slot) === e.id;
    const square = (dir: number) => {
        for (let n = 0; n < 6 && Math.abs(axisUT(s, e.id).t) > 0.02; n++) {
            const a = axisUT(s, e.id);
            const me = ut(pl.p);
            const c = ut(e.pose.p);
            const sg = a.u * (c.u - me.u) + a.t * (c.t - me.t) < 0 ? -1 : 1;
            const d = yawUT(dir, 0) - yawUT(a.u * sg, a.t * sg);
            ease(pl, pl.yaw + Math.atan2(Math.sin(d), Math.cos(d)), pl.pitch, 30);
            pl.step({}, 10);
        }
    };
    /** Takes it by the end `pick` chooses (of its two ends, route frame), then turns to point it `dir` along the road. */
    const take = (pick: (a: { u: number; t: number }, b: { u: number; t: number }) => number, dir: number) => {
        const c = ut(e.pose.p);
        const ax = axisUT(s, e.id);
        const k = pick({ u: c.u + ax.u, t: c.t + ax.t }, { u: c.u - ax.u, t: c.t - ax.t });
        const end = (d: number) => routeToWorld(c.u + k * ax.u * d, c.t + k * ax.t * d);
        const st = end(2.4);
        pl.walkTo(st.x, st.z, 0.1, 3000, 0.6);
        const g = end(1.35);
        pl.lookAt(g.x, e.pose.p.y + 0.07, g.z, 30);
        pl.step({}, 5);
        pl.step({ grab: true });
        ease(pl, pl.yaw, CARRY_VIEW_PITCH, 40);
        ease(pl, yawUT(dir, 0), CARRY_VIEW_PITCH, 120);
        square(dir);
        return held();
    };
    // (the end nearer the boulders' line)
    const t0 = s.tick;
    expect(
        take((a, b) => (Math.abs(a.t - path) < Math.abs(b.t - path) ? 1 : -1), 1),
        'beam-10 taken'
    ).toBe(true);
    trace?.(`beam-10: taken at ${JSON.stringify(ut(pl.p))}, beam ${JSON.stringify(ut(e.pose.p))}`);
    const to = C.far + 1.3;
    for (let i = 0; i < 60 * 120 && held() && ut(pl.p).u < to; i++) {
        const me = ut(pl.p);
        // (turning slowly: a beam held by its end lags a quick turn)
        pl.yaw += Math.max(
            -0.01,
            Math.min(0.01, Math.atan2(Math.sin(yawUT(1, 0) - pl.yaw), Math.cos(yawUT(1, 0) - pl.yaw)))
        );
        pl.step({ moveZ: 0.6, moveX: Math.max(-0.4, Math.min(0.4, (path - me.t) * 1.5)) });
        if (i % 120 === 0)
            trace?.(`beam-10:   round, player ${JSON.stringify(me)} y ${pl.p.y.toFixed(2)}, held ${held()}`);
    }
    const over = held() && ut(pl.p).u >= to;
    log(
        `beam-10: carried round by the boulders: ${over ? 'over' : 'NOT over'}, player ${JSON.stringify(ut(pl.p))}, ${s.tick - t0} ticks, falls ${s.progress.falls}`
    );
    expect(over, 'beam-10 carried over by the boulders').toBe(true);
    // along the far bank to beam-9's line, still pointing away from the gap (sidestepping)
    for (let i = 0; i < 60 * 60 && held() && Math.abs(ut(pl.p).t - b9.t) > 0.05; i++) {
        const me = ut(pl.p);
        pl.yaw += Math.max(
            -0.01,
            Math.min(0.01, Math.atan2(Math.sin(yawUT(1, 0) - pl.yaw), Math.cos(yawUT(1, 0) - pl.yaw)))
        );
        pl.step({
            moveZ: Math.max(-0.2, Math.min(0.2, (to - me.u) * 1.5)),
            moveX: Math.max(-0.4, Math.min(0.4, (b9.t - me.t) * 1.5))
        });
    }
    log(
        `beam-10: along the far bank to the line: player ${JSON.stringify(ut(pl.p))}, held ${held()}, beam ${JSON.stringify(ut(e.pose.p))}`
    );
    expect(held(), 'beam-10 still held on the line').toBe(true);
    // set down there, then taken again by its far (+u) end, pointing back over the gap
    ease(pl, pl.yaw, -0.7, 30);
    pl.step({ grab: true });
    pl.step({}, 60);
    expect(
        take((a, b) => (a.u > b.u ? 1 : -1), -1),
        'beam-10 taken again by its far end'
    ).toBe(true);
    log(`beam-10: taken again, player ${JSON.stringify(ut(pl.p))}, beam ${JSON.stringify(ut(e.pose.p))}`);
    // pushed out off the far rim until its tip meets beam-9's, lowered onto the rim at a steep view;
    // let go of on the way (it can snag on the bank), it is taken again by its far end, 3 tries
    const want = mid + BEAM_HALF.x;
    const retake = (what: string) => {
        log(`beam-10: let go of ${what}, at ${JSON.stringify(ut(e.pose.p))}; taken again by its far end`);
        ease(pl, pl.yaw, CARRY_VIEW_PITCH, 20);
        return take((a, b) => (a.u > b.u ? 1 : -1), -1);
    };
    let tries = 0;
    for (; tries < 3; tries++) {
        if (!held() && !retake('before the push')) continue;
        square(-1);
        for (let i = 0; i < 60 * 30 && held() && ut(e.pose.p).u > want && ut(pl.p).u > C.far + 0.35; i++)
            pl.step({ moveZ: 0.3, moveX: Math.max(-0.15, Math.min(0.15, -(b9.t - ut(e.pose.p).t))) });
        if (!held()) {
            retake('pushing it out');
            continue;
        }
        ease(pl, pl.yaw, -1.48, 40);
        pl.step({}, 20);
        square(-1);
        for (let i = 0; i < 600 && held(); i++) {
            const du = ut(e.pose.p).u - want;
            const dt = b9.t - ut(e.pose.p).t;
            if (Math.abs(du) < 0.04 && Math.abs(dt) < 0.03) break;
            const room = ut(pl.p).u - (C.far + 0.2);
            const stepIn = Math.abs(du) >= 0.04 && (du < 0 || room > 0);
            pl.step({
                moveZ: stepIn ? Math.max(-0.25, Math.min(0.25, du * 1.5)) : 0,
                reach: Math.abs(du) < 0.04 || stepIn ? 0 : Math.max(-0.05, Math.min(0.05, du * 0.5)),
                moveX: Math.abs(dt) < 0.03 ? 0 : Math.max(-0.3, Math.min(0.3, -dt * 2))
            });
        }
        pl.step({}, 20);
        if (held()) break;
        retake('lowering it');
    }
    const tip9 = ut(ent('beam-9').pose.p).u + BEAM_HALF.x;
    log(
        `beam-10: held off the far rim at u ${ut(e.pose.p).u.toFixed(2)} (want ${want.toFixed(2)}), t ${ut(e.pose.p).t.toFixed(2)}, held ${held()}, ${tries + 1} tries`
    );
    // (fails here, at the cause, rather than nailing it where it lies)
    expect(held(), 'beam-10 held out off the far rim').toBe(true);
    expect(
        Math.abs(ut(e.pose.p).u - BEAM_HALF.x - tip9),
        `beam-10's tip at beam-9's (${tip9.toFixed(2)}) before it is nailed`
    ).toBeLessThan(0.1);
    const n1 = s.joints.graph.nailCount;
    pl.step({ action: ACTION_NAIL });
    const first10 = s.joints.graph.nailCount - n1;
    pl.step({}, 10);
    const r10 = nailCantilever(pl, 'beam-10', ut(e.pose.p).t, first10, -1);
    const far = first10 + r10.nails;
    const tip10 = ut(e.pose.p).u - BEAM_HALF.x;
    log(
        `beam-10: ${far} nails, its tip at u ${tip10.toFixed(2)} (beam-9's at ${tip9.toFixed(2)}: ${tip10 >= tip9 ? `${(tip10 - tip9).toFixed(2)} m apart` : `overlapping by ${(tip9 - tip10).toFixed(2)} m`})`
    );
    const carryTicks = s.tick - t0;
    // back round by the boulders to the near side
    const falls = s.progress.falls;
    const back = routeToWorld(C.far + 3, path);
    expect(pl.walkTo(back.x, back.z, 0.3, 3000, 0.6), 'back along the far bank to the boulders').toBe(true);
    for (let i = 0; i < 60 * 60 && ut(pl.p).u > C.near - 3; i++) {
        const me = ut(pl.p);
        pl.yaw = yawUT(-1, 0);
        pl.step({ moveZ: 0.6, moveX: Math.max(-0.4, Math.min(0.4, -(path - me.t) * 1.5)) });
    }
    expect(s.progress.falls, 'back over the boulders without a fall').toBe(falls);
    expect(ut(pl.p).u, 'back on the near side').toBeLessThan(C.near - 2.9);
    log(`back round: player ${JSON.stringify(ut(pl.p))}, falls ${s.progress.falls}`);
    return {
        t: ut(ent('beam-9').pose.p).t,
        lines,
        nails: { near, far },
        tips: { near: tip9, far: tip10 },
        carryTicks,
        refusals: [...r9.refusals, ...r10.refusals]
    };
}
