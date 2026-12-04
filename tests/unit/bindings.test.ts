import { describe, expect, it, vi } from 'vitest';

import {
    ACTIONS,
    BINDINGS_STORAGE_KEY,
    PAD_ACTIONS,
    PAD_BUTTONS,
    actionForKey,
    bindKey,
    bindPad,
    bindableKey,
    defaultBindings,
    keyLabel,
    keysText,
    loadBindings,
    padLabel,
    sanitizeBindings,
    saveBindings
} from '../../src/input/bindings.ts';
import { PadPlayer } from '../../src/input/gamepad.ts';
import { HoldButton, ROPE_HOLD_MS } from '../../src/input/hold-button.ts';
import { ACTION_DROP, ACTION_NONE, ACTION_POUR, ACTION_ROPE, ACTION_ROPE_ALT } from '../../src/sim/commands.ts';

function memory() {
    const data = new Map<string, string>();
    return {
        data,
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k)
    };
}

function pad(pressed: number[] = []): Gamepad {
    const buttons = Array.from({ length: 17 }, (_, i) => ({
        pressed: pressed.includes(i),
        touched: pressed.includes(i),
        value: pressed.includes(i) ? 1 : 0
    }));
    return {
        axes: [0, 0, 0, 0],
        buttons,
        connected: true,
        index: 0,
        id: 'test',
        mapping: 'standard'
    } as unknown as Gamepad;
}

describe('remappable controls', () => {
    it('defaults: every key and button does one thing, and the menu keys are not bindable', () => {
        const b = defaultBindings();
        const keys = ACTIONS.flatMap((a) => b.keys[a]).filter(Boolean);
        expect(new Set(keys).size).toBe(keys.length);
        const buttons = PAD_ACTIONS.flatMap((a) => b.pad[a]).filter((i) => i >= 0);
        expect(new Set(buttons).size).toBe(buttons.length);
        expect(actionForKey(b, 'KeyW')).toBe('forward');
        expect(actionForKey(b, 'Mouse0')).toBe('grab');
        expect(actionForKey(b, 'KeyE')).toBe('grab');
        expect(actionForKey(b, 'KeyZ')).toBeNull();
        for (const k of ['Escape', 'F3', 'Tab']) expect(bindableKey(k)).toBe(false);
        expect(bindableKey('KeyZ')).toBe(true);
        expect(buttons).not.toContain(PAD_BUTTONS.MENU);
    });

    it('binding a key takes it off the action that had it, and says which', () => {
        const b = defaultBindings();
        expect(bindKey(b, 'jump', 1, 'KeyW')).toBe('forward');
        expect(b.keys.jump).toEqual(['Space', 'KeyW']);
        expect(b.keys.forward).toEqual(['', 'ArrowUp']);
        expect(actionForKey(b, 'KeyW')).toBe('jump');
        // moving a key between an action's own slots is no conflict
        expect(bindKey(b, 'jump', 0, 'KeyW')).toBeNull();
        expect(b.keys.jump).toEqual(['KeyW', '']);
        // clearing, and refusing what can't be bound
        expect(bindKey(b, 'jump', 0, '')).toBeNull();
        expect(b.keys.jump).toEqual(['', '']);
        expect(bindKey(b, 'jump', 0, 'Escape')).toBeNull();
        expect(b.keys.jump).toEqual(['', '']);
        // pad buttons the same way; Start stays the menu's
        const p = defaultBindings();
        expect(bindPad(p, 'jump', 0, PAD_BUTTONS.B)).toBe('drop');
        expect(p.pad.drop).toEqual([-1, -1]);
        expect(bindPad(p, 'jump', 1, PAD_BUTTONS.MENU)).toBeNull();
        expect(p.pad.jump).toEqual([PAD_BUTTONS.B, -1]);
    });

    it('nailing (Epic 5) is bound like the rest: F and LB; binding grab to F takes it off nail and names it', async () => {
        const { controlNames } = await import('../../src/ui/prompts.ts');
        const { hammerHint } = await import('../../src/ui/hammer-hud.ts');
        const b = defaultBindings();
        expect(b.keys.nail).toEqual(['KeyF', '']);
        expect(b.pad.nail).toEqual([PAD_BUTTONS.LB, -1]);
        expect(actionForKey(b, 'KeyF')).toBe('nail');
        const names = controlNames(b);
        expect(hammerHint(1, names.keyVerb('nail'))).toBe('F to nail');
        expect(hammerHint(1, names.padVerb('nail'))).toBe('LB to nail');
        // grab onto F: nail loses it, and the change names nail
        expect(bindKey(b, 'grab', 1, 'KeyF')).toBe('nail');
        expect(b.keys.nail).toEqual(['', '']);
        expect(actionForKey(b, 'KeyF')).toBe('grab');
        expect(names.keyVerb('nail')).toBe('Unbound');
        // nail onto N: the prompt follows
        expect(bindKey(b, 'nail', 0, 'KeyN')).toBeNull();
        expect(hammerHint(1, names.keyVerb('nail'))).toBe('N to nail');
        // the pad the same way
        expect(bindPad(b, 'grab', 1, PAD_BUTTONS.LB)).toBe('nail');
        expect(b.pad.nail).toEqual([-1, -1]);
    });

    it('the rope (#176) is bound like the rest: X, D-pad left, its prompt names them; taken by another action it says so', async () => {
        const { controlNames } = await import('../../src/ui/prompts.ts');
        const { ropeButtonLabel, ropeHint } = await import('../../src/ui/rope-hud.ts');
        const { packRopeHud } = await import('../../src/sim/rope-tool.ts');
        const b = defaultBindings();
        expect(b.keys.rope).toEqual(['KeyX', '']);
        expect(b.pad.rope).toEqual([PAD_BUTTONS.LEFT, -1]);
        expect(actionForKey(b, 'KeyX')).toBe('rope');
        // no default key or pad button is on two actions
        const keys = ACTIONS.flatMap((a) => b.keys[a]).filter(Boolean);
        expect(new Set(keys).size).toBe(keys.length);
        const pads = PAD_ACTIONS.flatMap((a) => b.pad[a]).filter((x) => x >= 0);
        expect(new Set(pads).size).toBe(pads.length);
        const names = controlNames(b);
        const first = packRopeHud({ tap: 'tie-first', hold: 'cut', out: -1 });
        expect(ropeHint(first, names.keyVerb('rope'), names.keyVerb('drop'))).toBe('X to tie a rope · hold X to cut');
        expect(ropeHint(first, names.padVerb('rope'), names.padVerb('drop'))).toBe(
            'D-pad ← to tie a rope · hold D-pad ← to cut'
        );
        const out = packRopeHud({ tap: 'tie', hold: 'tie', out: 6.24 });
        expect(ropeHint(out, names.padVerb('rope'), names.padVerb('drop'))).toBe(
            'Rope out 6.2 m · D-pad ← to tie it tight · hold D-pad ←: slack · B to let go'
        );
        // the touch button's label: what a tap does, or Cut when only the hold does anything (#181)
        expect(ropeButtonLabel(first)).toBe('Rope');
        expect(ropeButtonLabel(out)).toBe('Tie');
        expect(ropeButtonLabel(packRopeHud({ tap: 'knots', hold: 'cut', out: -1 }))).toBe('Cut');
        expect(ropeButtonLabel(packRopeHud({ tap: 'limit', hold: 'cut', out: -1 }))).toBe('Cut');
        expect(ropeButtonLabel(packRopeHud({ tap: 'none', hold: 'none', out: -1 }))).toBe('Rope');
        // rope onto Z: the prompt follows
        expect(bindKey(b, 'rope', 0, 'KeyZ')).toBeNull();
        expect(ropeHint(first, names.keyVerb('rope'), names.keyVerb('drop'))).toBe('Z to tie a rope · hold Z to cut');
    });

    it('bindings saved before the rope keep X and D-pad left where the player put them; the rope gives way', () => {
        const s = memory();
        s.setItem(
            BINDINGS_STORAGE_KEY,
            JSON.stringify({ keys: { plank: ['KeyX', ''] }, pad: { reachFar: [PAD_BUTTONS.LEFT, -1] } })
        );
        const b = loadBindings(s);
        expect(b.keys.plank).toEqual(['KeyX', '']);
        expect(b.keys.rope).toEqual(['', '']);
        expect(b.pad.reachFar).toEqual([PAD_BUTTONS.LEFT, -1]);
        expect(b.pad.rope).toEqual([-1, -1]);
        expect(actionForKey(b, 'KeyX')).toBe('plank');
    });

    it('the rope button: a tap is sent on release, a hold once at 0.5 s (and no tap after it); on the pad as well', () => {
        const h = new HoldButton();
        expect(h.update(true, 0)).toBe(ACTION_NONE);
        expect(h.progress(ROPE_HOLD_MS / 2)).toBeCloseTo(0.5, 9);
        expect(h.update(false, 100)).toBe(ACTION_ROPE);
        expect(h.update(false, 120)).toBe(ACTION_NONE);
        // held: one hold at the limit, nothing more while held, nothing on release
        expect(h.update(true, 1000)).toBe(ACTION_NONE);
        expect(h.update(true, 1000 + ROPE_HOLD_MS - 1)).toBe(ACTION_NONE);
        expect(h.update(true, 1000 + ROPE_HOLD_MS)).toBe(ACTION_ROPE_ALT);
        expect(h.update(true, 3000)).toBe(ACTION_NONE);
        expect(h.update(false, 3100)).toBe(ACTION_NONE);
        // pressed and let go between two polls: still a tap
        h.press(3990);
        expect(h.update(false, 4000)).toBe(ACTION_ROPE);
        // the pad: D-pad left tapped, then held
        let now = 10_000;
        const spy = vi.spyOn(performance, 'now').mockImplementation(() => now);
        try {
            const p = new PadPlayer(0);
            p.poll(pad([PAD_BUTTONS.LEFT]), 0.016, true);
            expect(p.command().action).toBe(ACTION_NONE);
            now += 150;
            p.poll(pad([]), 0.016, true);
            expect(p.command().action).toBe(ACTION_ROPE);
            p.poll(pad([PAD_BUTTONS.LEFT]), 0.016, true);
            now += ROPE_HOLD_MS + 10;
            p.poll(pad([PAD_BUTTONS.LEFT]), 0.016, true);
            expect(p.command().action).toBe(ACTION_ROPE_ALT);
            now += 100;
            p.poll(pad([]), 0.016, true);
            expect(p.command().action).toBe(ACTION_NONE);
        } finally {
            spy.mockRestore();
        }
    });

    it('a tap stays a tap through a long frame: timed by its events and the frame, not by the polls (#181)', () => {
        // (a 700 ms frame from 1010: the key went down at 1000 and was let go during the frame,
        // but the release waits in the event queue while the frame's catch-up steps each take a
        // command; their frame time is the frame's, 1010, however long the steps take, and the
        // release is stamped with it too when it is handled)
        const h = new HoldButton();
        h.press(1000);
        for (let k = 0; k < 42; k++) expect(h.update(true, 1010), `catch-up step ${k}`).toBe(ACTION_NONE);
        // the frame after: the release has been handled (stamped with the long frame's time)
        h.release(1010);
        expect(h.update(false, 1710)).toBe(ACTION_ROPE);
        // a real hold across frames is still a hold: let go in the frame at 1650 after going down
        // at 1000, with no poll in between that saw it held long enough
        h.press(1000);
        expect(h.update(true, 1010)).toBe(ACTION_NONE);
        h.release(1650);
        expect(h.update(false, 1660)).toBe(ACTION_ROPE_ALT);
        // held on, polled each frame: the hold comes once its frame time reaches 0.5 s
        h.press(2000);
        expect(h.update(true, 2010)).toBe(ACTION_NONE);
        expect(h.update(true, 2499)).toBe(ACTION_NONE);
        expect(h.update(true, 2500)).toBe(ACTION_ROPE_ALT);
        h.release(2600);
        expect(h.update(false, 2610)).toBe(ACTION_NONE);
    });

    it('saves only what differs, loads back exactly, and survives junk and duplicates', () => {
        const s = memory();
        const b = defaultBindings();
        saveBindings(s, b);
        expect(s.data.has(BINDINGS_STORAGE_KEY)).toBe(false);
        bindKey(b, 'jump', 0, 'KeyH');
        bindPad(b, 'throw', 0, PAD_BUTTONS.VIEW);
        saveBindings(s, b);
        expect(JSON.parse(s.data.get(BINDINGS_STORAGE_KEY)!)).toEqual({
            keys: { jump: ['KeyH', ''] },
            pad: { throw: [PAD_BUTTONS.VIEW, -1] }
        });
        expect(loadBindings(s)).toEqual(b);
        // back to defaults: nothing stored
        saveBindings(s, defaultBindings());
        expect(s.data.has(BINDINGS_STORAGE_KEY)).toBe(false);
        // junk
        s.setItem(BINDINGS_STORAGE_KEY, '{oops');
        expect(loadBindings(s)).toEqual(defaultBindings());
        expect(loadBindings(null)).toEqual(defaultBindings());
        const odd = sanitizeBindings({
            keys: { jump: ['KeyW', 42], nonsense: ['KeyX', ''], grab: 'KeyE', drop: ['Escape', '<script>'] },
            pad: { jump: [PAD_BUTTONS.MENU, 99], throw: [1.5, PAD_BUTTONS.A] },
            __proto__: { keys: { forward: ['KeyZ', ''] } }
        });
        // a key used twice keeps its first use (forward comes first)
        expect(odd.keys.forward).toEqual(['KeyW', 'ArrowUp']);
        expect(odd.keys.jump).toEqual(['', '']);
        expect(odd.keys.grab).toEqual(defaultBindings().keys.grab);
        expect(odd.keys.drop).toEqual(['', '']);
        expect(odd.pad.jump).toEqual([-1, -1]);
        expect(odd.pad.throw).toEqual([-1, PAD_BUTTONS.A]);
        expect(Object.keys(odd.keys)).toEqual([...ACTIONS]);
    });

    it('names keys and buttons for people', () => {
        expect(keyLabel('KeyW')).toBe('W');
        expect(keyLabel('Digit3')).toBe('3');
        expect(keyLabel('Mouse0')).toBe('Left click');
        expect(keyLabel('ArrowUp')).toBe('↑');
        expect(keyLabel('')).toBe('—');
        expect(padLabel(PAD_BUTTONS.RT)).toBe('RT');
        expect(padLabel(-1)).toBe('—');
        const b = defaultBindings();
        expect(keysText(b, 'sprint')).toBe('Shift');
        expect(keysText(b, 'grab')).toBe('Left click / E');
        bindKey(b, 'throw', 0, '');
        expect(keysText(b, 'throw')).toBe('unbound');
    });

    it('a remapped pad button does the action; its old button no longer does', () => {
        const p = new PadPlayer(0);
        bindPad(p.bindings, 'drop', 0, PAD_BUTTONS.A); // A drops now (it jumped)
        p.poll(pad([PAD_BUTTONS.A]), 0.016, true);
        let c = p.command();
        expect(c.action).toBe(ACTION_DROP);
        expect(c.jump).toBe(false);
        p.poll(pad([]), 0.016, true);
        // B did drop: unbound now, it does nothing
        p.poll(pad([PAD_BUTTONS.B]), 0.016, true);
        c = p.command();
        expect(c.action).toBe(ACTION_NONE);
        // two buttons on one action: either one presses it, holding both is one press
        bindPad(p.bindings, 'jump', 0, PAD_BUTTONS.X);
        bindPad(p.bindings, 'jump', 1, PAD_BUTTONS.Y);
        p.poll(pad([]), 0.016, true);
        p.poll(pad([PAD_BUTTONS.X]), 0.016, true);
        expect(p.command().jump).toBe(true);
        p.poll(pad([PAD_BUTTONS.X, PAD_BUTTONS.Y]), 0.016, true);
        expect(p.command().jump).toBe(false);
    });

    it('pour (Epic 7) is remappable: R and Y by default; binding R or Y to something else takes it off pour', () => {
        const b = defaultBindings();
        expect(actionForKey(b, 'KeyR')).toBe('pour');
        expect(b.pad.pour).toEqual([PAD_BUTTONS.Y, -1]);
        expect(b.pad.plank).toEqual([PAD_BUTTONS.RIGHT, -1]);
        // R to ragdoll: it says pour lost it, and R no longer pours
        expect(bindKey(b, 'ragdoll', 1, 'KeyR')).toBe('pour');
        expect(actionForKey(b, 'KeyR')).toBe('ragdoll');
        expect(b.keys.pour).toEqual(['', '']);
        // on a pad: Y to jump stops Y pouring; pour moved to LB pours from there
        const p = new PadPlayer(0);
        expect(bindPad(p.bindings, 'jump', 1, PAD_BUTTONS.Y)).toBe('pour');
        p.poll(pad([PAD_BUTTONS.Y]), 0.016, true);
        let c = p.command();
        expect(c.action).toBe(ACTION_NONE);
        expect(c.jump).toBe(true);
        bindPad(p.bindings, 'pour', 0, PAD_BUTTONS.LB);
        p.poll(pad([]), 0.016, true);
        p.poll(pad([PAD_BUTTONS.LB]), 0.016, true);
        c = p.command();
        expect(c.action).toBe(ACTION_POUR);
    });
});
