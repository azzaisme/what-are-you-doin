/**
 * The celebration when a journey's goal is reached (#105b, "Big celebration"): what plays, and when,
 * as a pure function of game time since the goal (ticks of the host's simulation), so every device
 * (split-screen views, the host and its guests) plays the same moment. The run's stats and each
 * player's share of the work (co-op credits) are counted here too.
 *
 * Nothing here feeds back into play: the timeline only drives drawing and sound, the beavers' cheer
 * is animation (arms and a hop of the drawn body, no physics), and the counters are display data.
 */

import { SIM_HZ } from './clock.ts';

export const CELEBRATION = {
    /** The beavers start to cheer (s after the goal). */
    cheerS: 0.5,
    /** ...and stop: play goes on as before. */
    cheerEndS: 10,
    /** Each local view leaves first person for a slow orbit of the goal, for this long. */
    orbitS: 1,
    orbitForS: 6,
    /** The orbit's speed (degrees a second). */
    orbitDegPerS: 8,
    /** A shower of leaves and petals from round the goal, between these times. */
    showerFromS: 1,
    showerToS: 5,
    /** Particles: the burst from the flower at the goal, and the shower (together at most 200). */
    burst: 60,
    shower: 140,
    /** The stats card shows. */
    cardS: 3,
    /** A skip (any key, click or pad button) works from this long after the goal. */
    skipAfterS: 1,
    /** How high a beaver hops (m) and how fast (hops a second). */
    hop: 0.18,
    hopHz: 1.6
} as const;

export interface CelebrationPhase {
    /** Seconds since the goal (negative: not yet). */
    s: number;
    /** 0..1: the flower's bloom (eases in over the first second). */
    bloom: number;
    /** The orbit shot is on, and how far round it has gone (radians). */
    orbit: boolean;
    orbitYaw: number;
    /** Particles to have shown by now: the burst at the goal, then the shower (0 with reduced motion). */
    particles: number;
    /** The stats card is up. */
    card: boolean;
    /** A skip is taken now. */
    skippable: boolean;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * The celebration `ticks` after the goal. `skipped`: the player skipped to the card (the camera
 * and the effects end there). `reducedMotion`: no orbit and no particles (a still wide shot).
 */
export function celebrationAt(ticks: number, skipped = false, reducedMotion = false): CelebrationPhase {
    const C = CELEBRATION;
    const s = ticks / SIM_HZ;
    const on = s >= 0 && !skipped;
    const orbit = on && !reducedMotion && s >= C.orbitS && s < C.orbitS + C.orbitForS;
    const shower = clamp01((s - C.showerFromS) / (C.showerToS - C.showerFromS));
    return {
        s,
        bloom: s < 0 ? 0 : clamp01(s),
        orbit,
        orbitYaw: orbit ? ((s - C.orbitS) * C.orbitDegPerS * Math.PI) / 180 : 0,
        particles: on && !reducedMotion ? C.burst + Math.floor(C.shower * shower) : 0,
        card: s >= 0 && (skipped || s >= C.cardS),
        skippable: s >= C.skipAfterS
    };
}

/**
 * A beaver's cheer `ticks` after the goal: how far the arms go up (0..1 of overhead) and the hop's height (m). Each slot
 * hops a little out of step with the others (a crowd, not a drill); 0 outside the cheer.
 */
export function cheerAt(ticks: number, slot: number): { raise: number; hop: number } {
    const C = CELEBRATION;
    const s = ticks / SIM_HZ;
    if (s < C.cheerS || s >= C.cheerEndS) return { raise: 0, hop: 0 };
    // in over a quarter second, out over the last half
    const env = Math.min(clamp01((s - C.cheerS) / 0.25), clamp01((C.cheerEndS - s) / 0.5));
    const phase = (s - C.cheerS) * C.hopHz + slot * 0.27;
    const hop = Math.abs(Math.sin(phase * Math.PI)) * C.hop * env;
    return { raise: env, hop };
}

/** One player's share of the work in a run (co-op credits; never ranked). */
export interface SlotCredit {
    /** Metres this player walked holding the bucket (a shared carry counts for each). */
    bucketM: number;
    /** Pieces taken in hand (timber, crates: anything but the bucket). */
    pieces: number;
    /** Nails driven. */
    nails: number;
    /** Played at all this run (only these get a line on the card). */
    played: boolean;
}

/** The run as it stood when the goal was reached (what the stats card shows). */
export interface RunSummary {
    /** Game time from the start of the run to the goal (ticks). */
    ticks: number;
    /** Litres the goal had (the flower's), and in the bucket at that moment. */
    poured: number;
    carried: number;
    falls: number;
    recoveries: number;
    stages: number;
    credits: SlotCredit[];
}

/** Counts each player's share of the work through a run; copied into a summary at the goal (the card's). */
export class RunStats {
    readonly credits: SlotCredit[];
    summary: RunSummary | null = null;
    private readonly last: ({ x: number; z: number } | null)[];

    constructor(slots: number) {
        this.credits = Array.from({ length: slots }, () => ({ bucketM: 0, pieces: 0, nails: 0, played: false }));
        this.last = this.credits.map(() => null);
    }

    reset(): void {
        for (const c of this.credits) Object.assign(c, { bucketM: 0, pieces: 0, nails: 0, played: false });
        this.summary = null;
        this.last.fill(null);
    }

    /**
     * Where player `slot` is this tick and whether they hold the bucket (after the physics step):
     * the ground they cover holding it is theirs (its sway in the hand is not carrying).
     */
    carrying(slot: number, x: number, z: number, holding: boolean): void {
        const last = this.last[slot];
        this.last[slot] = holding ? { x, z } : null;
        if (!holding || !last) return;
        const d = Math.hypot(x - last.x, z - last.z);
        // (a jump back to a stage start is a recovery, not a carry)
        if (d < 1) this.credits[slot].bucketM += d;
    }

    piece(slot: number): void {
        this.credits[slot].pieces++;
    }

    nails(slot: number, n: number): void {
        if (n > 0) this.credits[slot].nails += n;
    }

    playing(slot: number): void {
        this.credits[slot].played = true;
    }

    /** Freezes the run at the goal (once). */
    finish(s: Omit<RunSummary, 'credits'>): void {
        if (this.summary) return;
        this.summary = { ...s, credits: this.credits.map((c) => ({ ...c })) };
    }
}
