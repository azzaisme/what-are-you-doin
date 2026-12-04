/**
 * Valley set-up shared by tests that play its crossings: where a crossing's gaps are along the road,
 * and the bridge (two beams side by side over each gap) placed over them.
 */

import {
    GORGE,
    ROUTE_YAW,
    roadT,
    routeT,
    routeToWorld,
    routeU,
    valleyHeight,
    valleyLevel
} from '../../src/levels/valley.ts';
import { neutralCommand } from '../../src/sim/commands.ts';
import type { PlayerCommand } from '../../src/sim/commands.ts';
import type { LabSim } from '../../src/sim/lab-sim.ts';
import { WEATHER } from '../../src/sim/weather.ts';
import { quatFromYawPitchRoll } from '../../src/voxels/math.ts';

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

/** Two beams side by side over each gap of a crossing, along the road (the bridge, placed). */
export function bridge(s: LabSim, cu: number, names: string[]): void {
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
    approach = gap[0] - 3.5
): LaidBeam {
    const s = pl.s;
    const e = s.entities.find((x) => x.name === name)!;
    const held = () => s.physics.heldIdOf(pl.slot) === e.id;
    // in the rain, wet timber slips out of one pair of hands (#88): alone, wait it out
    const raining = () => !!s.hazards.weather?.busy && s.hazards.weather.kind === WEATHER.rain;
    const waitOutRain = () => {
        for (let i = 0; i < 60 * 240 && raining(); i++) pl.step();
    };
    const mid = (gap[0] + gap[1]) / 2;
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
        ease(pl, pl.yaw, approach < gap[0] - 3.5 ? 0.25 : CARRY_VIEW_PITCH, 40);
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
    ease(pl, pl.yaw, -0.7, 40);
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
    pl.step({ grab: true });
    pl.step({}, 120);
    const f = at();
    const a = axisUT(s, e.id);
    const line = `${name}: u ${f.u.toFixed(2)} (gap ${gap[0].toFixed(2)}-${gap[1].toFixed(2)}), t ${f.t.toFixed(2)} (lane ${t.toFixed(2)}, ${aligned}), y ${e.pose.p.y.toFixed(2)}, axis t ${a.t.toFixed(2)}, ${tries + 1} tries`;
    return { name, u: f.u, t: f.t, y: e.pose.p.y, skew: Math.abs(a.t), line };
}
