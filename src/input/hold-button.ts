/**
 * A button that does one thing when tapped and another when held (the rope, #176): a tap is sent
 * when it is let go before ROPE_HOLD_MS, a hold once when it has been down that long. The sim gets
 * plain edge actions (ACTION_ROPE, ACTION_ROPE_ALT), so commands stay stateless.
 */

import { ACTION_NONE, ACTION_ROPE, ACTION_ROPE_ALT } from '../sim/commands.ts';

/** How long the rope button is held for its other use (slack, or cut), in ms. */
export const ROPE_HOLD_MS = 500;

export class HoldButton {
    private since = -1;
    private fired = false;
    private pressed = false;

    /** A press seen between polls (so a tap quicker than a poll still counts). */
    press(): void {
        this.pressed = true;
    }

    /**
     * Polled each tick or frame with whether the button is down and the time (ms): returns
     * ACTION_ROPE (a tap, on release), ACTION_ROPE_ALT (a hold, once), or ACTION_NONE.
     */
    update(down: boolean, now: number): number {
        const isDown = down || this.pressed;
        this.pressed = false;
        if (isDown) {
            if (this.since < 0) {
                this.since = now;
                this.fired = false;
            }
            if (!this.fired && now - this.since >= ROPE_HOLD_MS) {
                this.fired = true;
                return ACTION_ROPE_ALT;
            }
            // a press and release inside one poll: down now, but not held
            if (!down) {
                const tap = !this.fired;
                this.since = -1;
                return tap ? ACTION_ROPE : ACTION_NONE;
            }
            return ACTION_NONE;
        }
        if (this.since < 0) return ACTION_NONE;
        const tap = !this.fired;
        this.since = -1;
        return tap ? ACTION_ROPE : ACTION_NONE;
    }

    /** How far through a hold it is (0..1; 0 when up), for a prompt to show. */
    progress(now: number): number {
        return this.since < 0 || this.fired ? 0 : Math.min(1, (now - this.since) / ROPE_HOLD_MS);
    }

    reset(): void {
        this.since = -1;
        this.fired = false;
        this.pressed = false;
    }
}
