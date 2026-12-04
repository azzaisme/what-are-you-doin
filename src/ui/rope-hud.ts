/**
 * The rope's part of the context prompt (Epic 11, #176): what a tap or a hold of the rope control
 * (X, D-pad left and the Rope button by default; remappable) would do, and how much rope is out.
 * From the sim's rope previews, packed in one number for the HUD (src/sim/rope-tool.ts packRopeHud),
 * as guests get it.
 */

import { ROPE_AIM_TEXT, unpackRopeHud } from '../sim/rope-tool.ts';
import type { RopeAimKind } from '../sim/rope-tool.ts';

const REFUSED = new Set<RopeAimKind>(['limit', 'too-far', 'same-piece', 'knots', 'not-player-rope', 'too-short']);

/**
 * '' when the rope has nothing to say, else e.g. "X to tie a rope", "Rope out 6.2 m · X to tie it
 * tight · hold X: slack · Q to let go", "hold X to cut". `key` names the rope control, `drop` the
 * drop control (shown only while the hands are free: holding a piece, Drop drops that).
 */
export function ropeHint(code: number, key: string, drop: string, handsFree = true): string {
    const h = unpackRopeHud(code);
    const parts: string[] = [];
    if (h.out >= 0) {
        parts.push(`Rope out ${h.out.toFixed(1)} m`);
        if (h.tap === 'tie') parts.push(`${key} to tie it tight · hold ${key}: slack`);
        else if (REFUSED.has(h.tap)) parts.push(`can’t tie: ${ROPE_AIM_TEXT[h.tap]}`);
        if (handsFree) parts.push(`${drop} to let go`);
        return parts.join(' · ');
    }
    if (h.tap === 'tie-first') parts.push(`${key} to tie a rope`);
    else if (REFUSED.has(h.tap)) parts.push(`no rope: ${ROPE_AIM_TEXT[h.tap]}`);
    if (h.hold === 'cut') parts.push(`hold ${key} to cut`);
    return parts.join(' · ');
}

/** Joins a prompt and the rope hint. */
export function withRope(prompt: string, code: number, key: string, drop: string, handsFree = true): string {
    const r = ropeHint(code, key, drop, handsFree);
    if (!r) return prompt;
    return prompt ? `${prompt} · ${r}` : r;
}

/**
 * The touch Rope button's label: "Tie" while carrying a rope; "Cut" when the hold would cut and a tap
 * would do nothing (aimed at a player rope it can't knot: the knot caps, out of rope); else "Rope".
 */
export function ropeButtonLabel(code: number): string {
    const h = unpackRopeHud(code);
    if (h.out >= 0) return 'Tie';
    return h.hold === 'cut' && h.tap !== 'tie-first' ? 'Cut' : 'Rope';
}
