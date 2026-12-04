/**
 * A button that does one thing when tapped and another when held (the rope, #176): a tap is sent
 * when it is let go before ROPE_HOLD_MS, a hold once when it has been down that long. The sim gets
 * plain edge actions (ACTION_ROPE, ACTION_ROPE_ALT), so commands stay stateless.
 *
 * Timed by its events and by the frame, not by the moment it is polled: the game takes a command
 * for each catch-up step of a long frame, one after another, while a release waits in the event
 * queue, so a poll's clock would read a quick tap as a hold (#181's audit: a knot became a cut).
 * Press and release are stamped with their events' own times (event.timeStamp: exact, where the
 * document timeline still holds the last frame's time while events are handled), and a hold is
 * judged against the frame's time (frameNow), the same clock, which stands still through a frame's
 * steps.
 */

import { ACTION_NONE, ACTION_ROPE, ACTION_ROPE_ALT } from '../sim/commands.ts';

/** How long the rope button is held for its other use (slack, or cut), in ms. */
export const ROPE_HOLD_MS = 500;

/**
 * The time of the frame being run (ms, the clock events' timeStamps use): the same for every step
 * taken in it. performance.now() where there is no document timeline (tests).
 */
export function frameNow(): number {
    const t = typeof document !== 'undefined' ? document.timeline?.currentTime : null;
    return typeof t === 'number' ? t : performance.now();
}

export class HoldButton {
    /** When it went down (ms), or -1 while up. */
    private since = -1;
    /** When it was let go (ms), if a release came before the poll that sees it, else -1. */
    private upAt = -1;
    private fired = false;
    private pressed = false;

    /** It went down (`at`: its event's timeStamp; now, without one). A press between polls still counts. */
    press(at: number = performance.now()): void {
        this.pressed = true;
        if (this.since < 0) {
            this.since = at;
            this.upAt = -1;
            this.fired = false;
        }
    }

    /** It was let go (`at`: its event's timeStamp; now, without one). */
    release(at: number = performance.now()): void {
        if (this.since >= 0 || this.pressed) this.upAt = at;
    }

    /**
     * Polled each tick or frame with whether the button is down and the frame's time (ms): returns
     * ACTION_ROPE (a tap, on release), ACTION_ROPE_ALT (a hold, once), or ACTION_NONE.
     */
    update(down: boolean, now: number): number {
        if (this.pressed && this.since < 0) this.since = now;
        this.pressed = false;
        if (this.since < 0) {
            if (!down) return ACTION_NONE;
            this.since = now;
            this.fired = false;
        }
        if (down && this.upAt < 0) {
            if (!this.fired && now - this.since >= ROPE_HOLD_MS) {
                this.fired = true;
                return ACTION_ROPE_ALT;
            }
            return ACTION_NONE;
        }
        // let go: a tap if it was let go before a hold's time (by the release's own time, when known)
        const held = (this.upAt >= 0 ? this.upAt : now) - this.since >= ROPE_HOLD_MS;
        const fired = this.fired;
        this.since = this.upAt = -1;
        this.fired = false;
        if (fired) return ACTION_NONE;
        return held ? ACTION_ROPE_ALT : ACTION_ROPE;
    }

    /** How far through a hold it is (0..1; 0 when up), for a prompt to show. */
    progress(now: number): number {
        return this.since < 0 || this.fired ? 0 : Math.min(1, Math.max(0, now - this.since) / ROPE_HOLD_MS);
    }

    reset(): void {
        this.since = this.upAt = -1;
        this.fired = false;
        this.pressed = false;
    }
}
