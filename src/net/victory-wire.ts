/**
 * The celebration's state on the wire (#105b): the host's goal tick, from which every guest runs the
 * same timeline, and the run's summary for the stats card (src/sim/celebration.ts). One small array
 * of integers in the host's state (`vic`), there from the goal until a restart.
 */

import type { RunSummary, SlotCredit } from '../sim/celebration.ts';

export interface VictoryNet {
    /** The host's tick when the goal was reached. */
    goalTick: number;
    summary: RunSummary;
}

/** Fields before the credits: goal tick, run ticks, poured and carried (cL), falls, recoveries, stages. */
const HEAD = 7;
/** Per credited player: slot, bucket metres (dm), pieces, nails. */
const PER = 4;
/**
 * The largest each field may be (the host clamps to these, a guest refuses more): ticks to 2^31
 * (over a year of play), litres to 1000 L, counts to 99,999, stages to 99, metres to 1000 km.
 */
export const VICTORY_LIMITS = {
    ticks: 2 ** 31 - 1,
    centilitres: 100_000,
    count: 99_999,
    stages: 99,
    decimetres: 9_999_999
} as const;
const L = VICTORY_LIMITS;
const HEAD_MAX = [L.ticks, L.ticks, L.centilitres, L.centilitres, L.count, L.count, L.stages];
const PER_MAX = (slots: number) => [slots - 1, L.decimetres, L.count, L.count];

const int = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(Number.isFinite(v) ? v : 0)));

/** The host's `vic` field: null (field cleared) until the goal. */
export function encodeVictory(goalTick: number, summary: RunSummary | null): number[] | null {
    if (!summary || goalTick < 0) return null;
    const head = [
        goalTick,
        summary.ticks,
        summary.poured * 100,
        summary.carried * 100,
        summary.falls,
        summary.recoveries,
        summary.stages
    ];
    const out = head.map((v, k) => int(v, HEAD_MAX[k]));
    summary.credits.forEach((c, slot) => {
        if (c.played) out.push(slot, int(c.bucketM * 10, L.decimetres), int(c.pieces, L.count), int(c.nails, L.count));
    });
    return out;
}

/** A guest reads `vic`: null when absent or malformed (nothing shown rather than nonsense). */
export function decodeVictory(v: unknown, slots: number): VictoryNet | null {
    if (!Array.isArray(v) || v.length < HEAD || (v.length - HEAD) % PER !== 0) return null;
    const per = PER_MAX(slots);
    const max = (k: number) => (k < HEAD ? HEAD_MAX[k] : per[(k - HEAD) % PER]);
    if (!v.every((x, k) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max(k))) return null;
    const n = v as number[];
    const credits: SlotCredit[] = Array.from({ length: slots }, () => ({
        bucketM: 0,
        pieces: 0,
        nails: 0,
        played: false
    }));
    for (let k = HEAD; k < n.length; k += PER) {
        const slot = n[k];
        if (credits[slot].played) return null;
        credits[slot] = { bucketM: n[k + 1] / 10, pieces: n[k + 2], nails: n[k + 3], played: true };
    }
    return {
        goalTick: n[0],
        summary: {
            ticks: n[1],
            poured: n[2] / 100,
            carried: n[3] / 100,
            falls: n[4],
            recoveries: n[5],
            stages: n[6],
            credits
        }
    };
}
