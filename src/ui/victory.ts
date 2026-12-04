/**
 * The stats card at the end of a run (#105b, "Big celebration"): the team's run (time, water, falls,
 * rescues, nails, stages) and a warm line for each player who played (co-op credits, in player
 * order: never ranked, no "best player"). Three ways on: keep exploring, play again (the host
 * restarts; a guest waits for the host), or choose another level.
 *
 * A dialog like the credits panel: focus on its first button, Tab (kept inside it) and the pad's d-pad move between
 * its buttons, A presses, B or Esc closes. The game below gets none of its input.
 */

import type { RunSummary } from '../sim/celebration.ts';
import { SIM_HZ } from '../sim/clock.ts';

export interface CardContent {
    title: string;
    team: { label: string; value: string }[];
    credits: string[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Game time as m:ss (or h:mm:ss). */
export function runTime(ticks: number): string {
    const s = Math.floor(ticks / SIM_HZ);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * What the card says, from the run's summary and each slot's name (P1-P8 where none is known).
 * `stages`: the level's journey stages (0 on a level without any: no Stages row).
 */
export function cardContent(summary: RunSummary, names: readonly (string | undefined)[], stages: number): CardContent {
    const nails = summary.credits.reduce((a, c) => a + c.nails, 0);
    const team = [
        { label: 'Time', value: runTime(summary.ticks) },
        { label: 'Water for the flower', value: `${summary.poured.toFixed(1)} L` },
        { label: 'Falls', value: String(summary.falls) },
        { label: 'Bucket rescues', value: String(summary.recoveries) },
        { label: 'Nails driven', value: String(nails) },
        ...(stages > 0 ? [{ label: 'Stages', value: `${Math.min(summary.stages, stages)} of ${stages}` }] : [])
    ];
    const credits: string[] = [];
    summary.credits.forEach((c, slot) => {
        if (!c.played) return;
        const who = names[slot]?.trim() || `P${slot + 1}`;
        const did: string[] = [];
        if (c.bucketM >= 1) did.push(`carried the bucket ${Math.round(c.bucketM)} m`);
        if (c.pieces > 0) did.push(`moved ${plural(c.pieces, 'piece', 'pieces')} of timber and more`);
        if (c.nails > 0) did.push(`drove ${plural(c.nails, 'nail', 'nails')}`);
        credits.push(`${who} ${did.length ? did.join(', ') : 'was there all the way'}.`);
    });
    const title =
        summary.poured > 0 ? `The flower drank ${summary.poured.toFixed(1)} L! The valley is yours.` : 'You made it!';
    return { title, team, credits };
}

export class VictoryCard {
    private el: HTMLDivElement | null = null;
    private buttons: HTMLButtonElement[] = [];
    private padPrev: boolean[] | null = null;
    private opener: Element | null = null;
    onPlayAgain: () => void = () => undefined;
    onChooseLevel: () => void = () => undefined;
    /** Closed by the player (Keep exploring, Esc, B): stays closed until reopened. */
    onClose: () => void = () => undefined;

    get open(): boolean {
        return !!this.el && !this.el.hidden;
    }

    /** Shows the card (focus on its first button). `canRestart`: this device hosts or plays alone. */
    show(content: CardContent, canRestart: boolean): void {
        this.opener = document.activeElement;
        this.el?.remove();
        const el = document.createElement('div');
        el.className = 'victory-backdrop';
        const box = document.createElement('div');
        box.className = 'victory';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-labelledby', 'victory-title');
        const h = document.createElement('h2');
        h.id = 'victory-title';
        h.textContent = content.title;
        const dl = document.createElement('dl');
        dl.className = 'victory-team';
        for (const t of content.team) {
            const pair = document.createElement('div');
            const dt = document.createElement('dt');
            dt.textContent = t.label;
            const dd = document.createElement('dd');
            dd.textContent = t.value;
            pair.append(dt, dd);
            dl.append(pair);
        }
        const h3 = document.createElement('h3');
        h3.textContent = 'Everyone helped';
        const ul = document.createElement('ul');
        ul.className = 'victory-credits';
        for (const c of content.credits) {
            const li = document.createElement('li');
            li.textContent = c;
            ul.append(li);
        }
        const row = document.createElement('div');
        row.className = 'victory-buttons';
        const button = (id: string, label: string, act: () => void, disabled = false) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.id = id;
            b.textContent = label;
            b.disabled = disabled;
            b.addEventListener('click', act);
            row.append(b);
            return b;
        };
        this.buttons = [
            button('keep', 'Keep exploring', () => this.close()),
            button(
                'again',
                canRestart ? 'Play again' : 'Play again: waiting for the host…',
                () => {
                    this.hide();
                    this.onPlayAgain();
                },
                !canRestart
            ),
            button('level', 'Choose level', () => {
                this.hide();
                this.onChooseLevel();
            })
        ];
        box.append(h, dl, h3, ul, row);
        el.append(box);
        // the game below gets none of it (its key-ups still reach it: a key held as the card opened
        // must let go there, or it sticks)
        for (const ev of ['pointerdown', 'mousedown', 'wheel', 'click', 'contextmenu', 'touchstart'] as const)
            el.addEventListener(ev, (e) => e.stopPropagation());
        // a click on the card or round it, not on a button, keeps the focus on the card's buttons
        el.addEventListener('mousedown', (e) => {
            if (!(e.target instanceof HTMLButtonElement) || e.target.disabled) e.preventDefault();
        });
        // and whatever else takes the focus off it while it is open (a press on the disabled Play again
        // gets no mousedown, and the focus goes to the page), it comes back to the card's last button
        let last: HTMLButtonElement | null = null;
        el.addEventListener('focusin', (e) => {
            if (e.target instanceof HTMLButtonElement) last = e.target;
        });
        el.addEventListener('focusout', () => {
            setTimeout(() => {
                if (this.el !== el || el.contains(document.activeElement)) return;
                (last && !last.disabled ? last : this.buttons.find((b) => !b.disabled))?.focus({ preventScroll: true });
            });
        });
        el.addEventListener('keydown', (e) => {
            e.stopPropagation();
            // a key held from before the card (the skip, or a jump) repeats into it: it presses nothing
            if (e.repeat) {
                e.preventDefault();
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                this.close();
            } else if (e.key === 'Tab') {
                // the focus stays in the dialog (aria-modal): Tab and Shift+Tab go round its buttons
                e.preventDefault();
                this.move(e.shiftKey ? -1 : 1);
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault();
                this.move(1);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                this.move(-1);
            }
        });
        document.body.append(el);
        this.el = el;
        this.padPrev = null;
        // (the card opens at its top: the title and the run first)
        this.buttons[0].focus({ preventScroll: true });
    }

    private move(d: number): void {
        const live = this.buttons.filter((b) => !b.disabled);
        const k = live.indexOf(document.activeElement as HTMLButtonElement);
        live[(k + d + live.length) % live.length]?.focus();
    }

    /** The pad, each frame while open: d-pad or stick moves, A presses, B closes. */
    pollPad(pad: Gamepad | null): void {
        if (!this.open || !pad) return;
        const now = pad.buttons.map((x) => x.pressed);
        const stick = pad.axes[0] ?? 0;
        now.push(stick > 0.6, stick < -0.6);
        const prev = this.padPrev;
        this.padPrev = now;
        // (held from before it opened: nothing until let go)
        if (!prev) return;
        const edge = (i: number) => now[i] && !prev[i];
        const n = pad.buttons.length;
        if (edge(15) || edge(13) || edge(n)) this.move(1);
        else if (edge(14) || edge(12) || edge(n + 1)) this.move(-1);
        else if (edge(0) && document.activeElement instanceof HTMLButtonElement) document.activeElement.click();
        else if (edge(1)) this.close();
    }

    /** Closed by the player: Keep exploring. */
    close(): void {
        this.hide();
        this.onClose();
    }

    hide(): void {
        if (!this.el) return;
        this.el.remove();
        this.el = null;
        if (this.opener instanceof HTMLElement && document.contains(this.opener)) this.opener.focus();
    }
}
