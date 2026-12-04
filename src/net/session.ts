/**
 * Online co-op over presence (design doc §6.2, Epic 3). One device hosts: it runs the only
 * simulation, owns physics, grabs and the level rules, and publishes snapshots. Guests run no
 * physics: they send their input and render the host's snapshots through the same interpolation
 * and voxel pipeline as everyone else. Commands stay plain sequenced data; the host validates every
 * number (sanitizeCommand) and lets guests request only safe actions.
 *
 * Input travels as absolute state with edge COUNTERS (jumps, grabs, throws, actions), so a
 * coalesced or dropped presence update never loses or repeats a press.
 *
 * Reconnect (#93): each guest carries a rejoin token (kept per browser tab). When a guest drops, the
 * host keeps their player in the world for REJOIN_GRACE_TICKS, letting go of whatever they held; a
 * guest who comes back with the same token, under the same or a new peer id, gets that player back.
 * Only a dropped player can be reclaimed, never one whose guest is still connected. Guests wait
 * HOST_GRACE_MS for a host that went quiet before they give up on the game.
 *
 * Lag (observability): guests echo the newest snapshot tick they applied (`ak`); the host's clock
 * now minus when it published that snapshot is the round trip (wall time: a host falling behind
 * real time runs fewer ticks than the clock), which the host shows and sends back to each guest.
 */

import { SIM_HZ } from '../sim/clock.ts';
import {
    ACTION_DROP,
    ACTION_NAIL,
    ACTION_NONE,
    ACTION_POUR,
    ACTION_RAGDOLL,
    ACTION_ROPE,
    ACTION_ROPE_ALT,
    neutralCommand
} from '../sim/commands.ts';
import type { PlayerCommand } from '../sim/commands.ts';
import { packHazardNet, readHazardNet } from '../sim/hazards.ts';
import type { HazardNet } from '../sim/hazards.ts';
import type { NailMark } from '../sim/joints/wire.ts';
import { MAX_PLAYERS } from '../sim/lab-entities.ts';
import type { LabSim } from '../sim/lab-sim.ts';
import { decodeWinchRope, encodeWinchRope } from '../sim/winch.ts';
import type { WinchRopeEnd } from '../sim/winch.ts';
import { wireLitres } from '../ui/water-hud.ts';

import { CHUNK, SnapshotDecoder, SnapshotEncoder, fromBase64Chunks, snapshotTick, toBase64Chunks } from './codec.ts';
import { NAIL_HEADER_BYTES, NAIL_RECORD_BYTES, NailSyncDecoder, NailSyncEncoder } from './nail-sync.ts';
import { ropeWires } from './rope-wire.ts';
import type { RopeMark } from './rope-wire.ts';
import type { NetChannel, NetPeer, NetTransport } from './transport.ts';
import { decodeVictory, encodeVictory } from './victory-wire.ts';
import type { VictoryNet } from './victory-wire.ts';

/** Bump whenever host and guest builds stop understanding each other (2: eight player slots; 5: the winch ropes as a list, #86; 6: the celebration's `vic` block, #105b; 7: player ropes in the nail section and the rope prompt in the HUD row, #176). */
export const NET_PROTOCOL = 7;
/** The host publishes a snapshot every this many ticks (20 Hz). */
export const SNAPSHOT_EVERY = 3;
/**
 * The host's presence state never exceeds this, in UTF-8 bytes of its JSON: the claude.ai room's
 * limit per participant (ADR 0010), 4 KiB. Whether the room counts characters or bytes isn't known,
 * so bytes, the larger count. The peer-to-peer transport takes 16 KiB, but one limit serves both.
 */
export const PRESENCE_LIMIT = 4096;
/** Kept free under the limit (a hud row or a lag value one digit longer than measured). */
const PRESENCE_MARGIN = 48;

const utf8 = new TextEncoder();
/** Length in UTF-8 bytes. */
export const utf8Bytes = (s: string) => utf8.encode(s).length;

/** Characters `n` bytes take as base64 chunks in a JSON array (brackets, quotes and commas included). */
export function base64Chars(n: number): number {
    const b64 = 4 * Math.ceil(n / 3);
    const chunks = Math.ceil(b64 / CHUNK);
    return 2 + b64 + 2 * chunks + Math.max(0, chunks - 1);
}

/**
 * Bytes of each update kept for nails some guest lacks, while there are any (40 records): a late
 * joiner gets its nails while the entities' own catch-up takes the rest.
 */
export const NAIL_RESERVE = 40 * NAIL_RECORD_BYTES;

/** The most snapshot bytes whose base64 chunks (as a JSON array) fit in `chars` characters. */
export function snapshotBudget(chars: number): number {
    // each chunk is CHUNK characters plus its quotes and comma; the array adds its brackets
    let b64 = Math.max(0, chars - 2);
    b64 -= 3 * Math.ceil(b64 / (CHUNK + 3));
    return Math.max(0, Math.floor(b64 / 4) * 3);
}
/** Guests render this many ticks behind the newest snapshot (150 ms) to ride out jitter. */
export const GUEST_DELAY_TICKS = 9;
/** A dropped guest's player stays in the world this long for them to come back (60 s). */
export const REJOIN_GRACE_TICKS = 60 * SIM_HZ;
/**
 * A newcomer whose token is still in use by a connected guest waits this long for that guest to
 * drop (a reloaded page can arrive before the host notices the old one went) before it gets a
 * place of its own (a duplicated tab carries the same token, and never takes a live player).
 */
export const TOKEN_WAIT_TICKS = 10 * SIM_HZ;
/**
 * Round trips up to this long are measured (longer reads as unknown). Generous: a guest page busy
 * building its world (a phone, or software GL) can take seconds to apply and echo a snapshot.
 */
export const LAG_WINDOW_MS = 30_000;
/** A guest waits this long for a host that went quiet before leaving the game. */
export const HOST_GRACE_MS = 20_000;

/**
 * The world's entity layout (ids in snapshot order) as a short hash. Snapshots index entities by
 * position, so a host and guest whose builds list different entities would garble each other even
 * on the same protocol: the guest compares the host's layout with its own and refuses a mismatch.
 */
export function layoutHash(entities: readonly { id: number }[]): string {
    let h = 0x811c9dc5;
    for (const e of entities) {
        h ^= e.id & 0xffff;
        h = Math.imul(h, 0x01000193) >>> 0;
        h ^= e.id >>> 16;
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `${entities.length}-${h.toString(36)}`;
}

/** A rejoin token: a short random string, unique per browser tab. */
export function makeToken(): string {
    let s = '';
    for (let i = 0; i < 16; i++) s += Math.floor(Math.random() * 36).toString(36);
    return s;
}

const readToken = (v: unknown) => (typeof v === 'string' && /^[a-z0-9]{8,32}$/.test(v) ? v : null);

/** A game advertised in the lobby. */
export interface GameAd {
    code: string;
    level: string;
    host: string;
    players: number;
    max: number;
    v: number;
}

/** What a guest sends: absolute input plus edge counters. */
export interface GuestInput {
    mx: number;
    mz: number;
    sp: boolean;
    y: number;
    p: number;
    j: number;
    g: number;
    t: number;
    a: number;
    an: number;
}

export interface HudSlot {
    held: number;
    target: number;
    shared: boolean;
    /** In the ute's driver's seat. */
    driving: boolean;
    /** The ute seat this player sits in (0 driver, 1 passenger), or -1. */
    seat: number;
    /** The hammer: nailCode (0 no timber in view, 1 a nail would hold, 2+ why not). */
    nail: number;
    /** Where the nail would go (world), or null. */
    nailAt: { x: number; y: number; z: number } | null;
    /**
     * The rope (#176): what a tap or a hold would do and how much rope is out, packed
     * (src/sim/rope-tool.ts packRopeHud; 0 nothing to say). Optional from a caller: 0.
     */
    rope?: number;
}

export interface NetEvent {
    n: number;
    kind: string;
    text: string;
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function makeCode(): string {
    const a = 'abcdefghjkmnpqrstuvwxyz23456789';
    let s = '';
    for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
}

/** A game in the lobby, as listed: full, and whether this build can join it (same protocol). */
export type ListedGame = GameAd & { full: boolean; compatible: boolean };

export function listGames(lobby: NetChannel): ListedGame[] {
    const out: ListedGame[] = [];
    for (const p of lobby.peers()) {
        if (p.isMe) continue;
        const g = p.state.game as Partial<GameAd> | undefined;
        if (!g || typeof g.code !== 'string' || !/^[a-z0-9]{4}$/.test(g.code)) continue;
        const ad: GameAd = {
            code: g.code,
            level: String(g.level ?? ''),
            host: p.id,
            players: num(g.players),
            max: num(g.max),
            v: num(g.v)
        };
        out.push({ ...ad, full: ad.players >= ad.max, compatible: ad.v === NET_PROTOCOL });
    }
    return out;
}

// ------------------------------------------------------------------------------------- host

export class HostSession {
    readonly code: string;
    private readonly sim: LabSim;
    private readonly ch: NetChannel;
    private readonly lobby: NetChannel;
    /** guest peer id -> player slot */
    readonly slots = new Map<string, number>();
    private readonly seen = new Map<string, GuestInput>();
    /** Players whose guest dropped, kept for a rejoin: slot -> token, when, released yet. */
    private readonly dropped = new Map<number, { token: string; tick: number; released: boolean }>();
    /** guest peer id -> rejoin token */
    private readonly tokens = new Map<string, string>();
    /** newcomer peer id -> tick it first showed a token a connected guest holds */
    private readonly waiting = new Map<string, number>();
    /** guest peer id -> newest snapshot tick that guest applied */
    private readonly acks = new Map<string, number>();
    /** snapshot tick -> when it was published (this.now() ms), for the last LAG_WINDOW_MS */
    private readonly sentAt = new Map<number, number>();
    private readonly now: () => number;
    private readonly unsub: () => void;
    private readonly levelId: string;
    private lastEventCount = 0;
    private recent: NetEvent[] = [];
    /** Bytes of the last snapshot (for the debug panel). */
    lastSnapshotBytes = 0;
    /** Bytes of the last nail section sent (0: none). */
    lastNailBytes = 0;
    /** Lists what moved lately and refreshes the rest in turn, within the room's size limit. */
    private encoder = new SnapshotEncoder();
    /** The nails, ack-listed like the entities (NET_PROTOCOL 4). */
    nailSync = new NailSyncEncoder();
    /** Whether the last update carried a nail section (an empty one then clears the field). */
    /** The rope system last listed, and its epoch (a new one, after a reset: every rope is another). */
    private ropeSystem: unknown = null;
    private ropeEpoch = 0;
    private nailsSent = false;
    /**
     * guest peer id -> its nail generation: bumped when the host drops what it knew of that guest's
     * nails (the guest went quiet, or asked); the guest resets on it and confirms (`nrs`), and is
     * listed for again only then
     */
    private readonly nailGen = new Map<string, number>();
    /** guest peer id -> the reset requests it has made (`nrq`: its host went missing and came back) */
    private readonly nailRequests = new Map<string, number>();
    /** guest peer id -> its page's nail nonce (`ns`): another page under the same id starts again */
    private readonly nailPages = new Map<string, number>();
    /** The generations last published (`ng`), as JSON. */
    private nailGenSent = '';
    /**
     * Restarts of the level while hosting: the tick starts again from 0, so every guest starts its
     * snapshots and nails again, and acknowledgements of an older run don't count.
     */
    private run = 0;
    private lastPublished = -1;
    /** `sim.resets` at the last update: a restart, even one too soon after another for the tick to show. */
    private lastResets = -1;
    /** How long a dropped guest's player is kept (tests shorten it). */
    rejoinGraceTicks = REJOIN_GRACE_TICKS;
    /** The winch's rope as last sent (Epic 5, #52). */
    private sentRope = '';
    /** Slots that got a new guest, slots freed, slots whose guest dropped (held for a rejoin), slots rejoined. */
    onGuestsChanged: (joined: number[], left: number[], dropped: number[], back: number[]) => void = () => undefined;

    private constructor(
        sim: LabSim,
        ch: NetChannel,
        lobby: NetChannel,
        code: string,
        levelId: string,
        now: () => number
    ) {
        this.sim = sim;
        this.now = now;
        this.ch = ch;
        this.lobby = lobby;
        this.code = code;
        this.levelId = levelId;
        this.unsub = ch.onChange(() => this.reconcile());
        this.advertise();
    }

    static async start(
        transport: NetTransport,
        sim: LabSim,
        levelId: string,
        code = makeCode(),
        now: () => number = () => performance.now()
    ): Promise<HostSession> {
        const ch = await transport.join(`ue-${code}`);
        ch.setState({ role: 'host', v: NET_PROTOCOL, layout: layoutHash(sim.entities), level: levelId, slots: {} });
        return new HostSession(sim, ch, transport.lobby, code, levelId, now);
    }

    private advertise(): void {
        const ad: GameAd = {
            code: this.code,
            level: this.levelId,
            host: this.ch.me,
            players: this.sim.playerCount,
            max: MAX_PLAYERS,
            v: NET_PROTOCOL
        };
        this.lobby.setState({ game: ad });
    }

    /**
     * Assigns slots to new guests (their own player back when they rejoin), holds the players of
     * guests who dropped, and frees the ones held past the grace period.
     */
    private reconcile(): void {
        const guests = this.ch.peers().filter((p) => !p.isMe && p.state.role === 'guest' && p.state.v === NET_PROTOCOL);
        const ids = new Set(guests.map((g) => g.id));
        const joined: number[] = [];
        const left: number[] = [];
        const dropped: number[] = [];
        const back: number[] = [];
        for (const g of guests) {
            const ak = g.state.ak;
            // a guest whose host went missing and came back asks to be sent every nail again
            const nrq = typeof g.state.nrq === 'number' ? g.state.nrq : 0;
            const ns = typeof g.state.ns === 'number' ? g.state.ns : 0;
            const page = this.nailPages.get(g.id);
            if (page !== undefined && page !== ns) {
                // another page under this id: nothing it has is known
                this.nailRequests.set(g.id, nrq);
                this.resetNails(g.id);
            } else if ((this.nailRequests.get(g.id) ?? 0) !== nrq) {
                this.nailRequests.set(g.id, nrq);
                this.resetNails(g.id);
            }
            this.nailPages.set(g.id, ns);
            // (an acknowledgement of a snapshot from before a restart does not count)
            const run = typeof g.state.akr === 'number' ? g.state.akr : 0;
            if (run === this.run && typeof ak === 'number' && Number.isInteger(ak) && ak >= 0) {
                if (this.acks.get(g.id) !== ak) {
                    this.encoder.ack(g.id, ak);
                    this.nailSync.ack(g.id, ak);
                }
                this.acks.set(g.id, ak);
            }
        }
        for (const [id, slot] of this.slots) {
            if (ids.has(id)) continue;
            this.slots.delete(id);
            this.seen.delete(id);
            this.acks.delete(id);
            const token = this.tokens.get(id);
            this.tokens.delete(id);
            if (token) {
                this.dropped.set(slot, { token, tick: this.sim.tick, released: false });
                dropped.push(slot);
            } else {
                this.sim.setSlotActive(slot, false);
                left.push(slot);
            }
        }
        for (const id of this.waiting.keys()) if (!ids.has(id)) this.waiting.delete(id);
        const inUse = new Set(this.tokens.values());
        for (const g of guests) {
            if (this.slots.has(g.id)) continue;
            const token = readToken(g.state.rj);
            if (token && inUse.has(token)) {
                const since = this.waiting.get(g.id) ?? this.sim.tick;
                this.waiting.set(g.id, since);
                if (this.sim.tick - since < TOKEN_WAIT_TICKS) continue;
            }
            this.waiting.delete(g.id);
            let slot = -1;
            for (const [s, d] of this.dropped) {
                if (token && d.token === token) slot = s;
            }
            if (slot >= 0) {
                this.dropped.delete(slot);
                back.push(slot);
            } else {
                slot = this.sim.freeSlot();
                if (slot < 0) continue; // full: they stay watching
                this.sim.setSlotActive(slot, true);
                joined.push(slot);
            }
            this.slots.set(g.id, slot);
            // a second holder of a token (a duplicated tab) plays without one: it can't rejoin by it
            if (token && !inUse.has(token)) this.tokens.set(g.id, token);
            this.seen.set(g.id, readInput(g.state.in) ?? emptyInput());
        }
        this.expire(left);
        this.changed(joined, left, dropped, back);
    }

    /** Frees held players whose guest did not come back in time. */
    private expire(left: number[]): void {
        for (const [slot, d] of this.dropped) {
            if (this.sim.tick - d.tick < this.rejoinGraceTicks) continue;
            this.dropped.delete(slot);
            this.sim.setSlotActive(slot, false);
            left.push(slot);
        }
    }

    private changed(joined: number[], left: number[], dropped: number[], back: number[]): void {
        if (!joined.length && !left.length && !dropped.length && !back.length) return;
        this.ch.setState({ slots: Object.fromEntries(this.slots) });
        this.advertise();
        this.onGuestsChanged(joined, left, dropped, back);
    }

    /**
     * The host's page went to the background (or came back). A hidden page draws no frames, so the
     * world waits for it: guests are told why it stopped, rather than seeing it freeze.
     */
    setAway(away: boolean): void {
        this.ch.setState({ away: away || null });
    }

    /** Slots held for a guest who dropped. */
    droppedSlots(): number[] {
        return [...this.dropped.keys()];
    }

    /** Round trip to the guest playing a slot, ms (null when unknown). */
    lagMs(slot: number): number | null {
        for (const [id, s] of this.slots) {
            if (s !== slot) continue;
            const ak = this.acks.get(id);
            // an echo of a snapshot never sent (or sent over LAG_WINDOW_MS ago) is nonsense, or a stalled guest
            const at = ak === undefined ? undefined : this.sentAt.get(ak);
            return at === undefined ? null : Math.round(this.now() - at);
        }
        return null;
    }

    /** Slots driven by remote guests. */
    remoteSlots(): Set<number> {
        return new Set(this.slots.values());
    }

    /** The next command for a remote slot, from that guest's latest input; undefined if not remote. */
    commandFor(slot: number): PlayerCommand | undefined {
        const d = this.dropped.get(slot);
        if (d) {
            if (d.released) return undefined;
            // a dropped player lets go of what they held (a partner may be carrying it with them) and
            // gets out of the ute (grab does that; drop would send the ute back to its safe spot)
            d.released = true;
            const p = this.sim.players[slot];
            const seated = this.sim.seatOf(slot) >= 0;
            return { ...neutralCommand(0, p.yaw, p.pitch), grab: seated, action: seated ? ACTION_NONE : ACTION_DROP };
        }
        for (const [id, s] of this.slots) {
            if (s !== slot) continue;
            const peer = this.ch.peers().find((p) => p.id === id);
            const input = peer ? readInput(peer.state.in) : null;
            if (!input) return undefined;
            const prev = this.seen.get(id) ?? input;
            this.seen.set(id, input);
            // counters: an increase is one press since the last command (any number collapses to one)
            const cmd: PlayerCommand = {
                ...neutralCommand(0, input.y, input.p),
                moveX: input.mx,
                moveZ: input.mz,
                sprint: input.sp,
                jump: input.j > prev.j,
                grab: input.g > prev.g,
                throw: input.t > prev.t,
                // guests may only drop, pour, nail, tie rope or launch the dummy (no scene resets or
                // drop tests)
                action:
                    input.an > prev.an &&
                    (input.a === ACTION_DROP ||
                        input.a === ACTION_RAGDOLL ||
                        input.a === ACTION_POUR ||
                        input.a === ACTION_NAIL ||
                        input.a === ACTION_ROPE ||
                        input.a === ACTION_ROPE_ALT)
                        ? input.a
                        : ACTION_NONE
            };
            return cmd;
        }
        return undefined;
    }

    /** Forgets what a guest has of the nails: it resets on the host's word, then gets them all again. */
    private resetNails(guest: string): void {
        this.nailSync.forget(guest);
        this.nailGen.set(guest, (this.nailGen.get(guest) ?? 0) + 1);
    }

    /** Call after every simulation step: publishes a snapshot every SNAPSHOT_EVERY ticks. */
    afterStep(hud: (slot: number) => HudSlot): void {
        const sim = this.sim;
        while (this.lastEventCount < sim.events.length) {
            const e = sim.events[this.lastEventCount++];
            this.recent = [...this.recent, { n: this.lastEventCount, kind: e.kind, text: e.text.slice(0, 120) }].slice(
                -3
            );
        }
        if (sim.events.length < this.lastEventCount) this.lastEventCount = sim.events.length; // reset
        // held places expire and waiting newcomers time out without any network event
        if (this.dropped.size || this.waiting.size) this.reconcile();
        if (sim.tick % SNAPSHOT_EVERY !== 0) return;
        // the level restarted (the tick went back): everything is sent again, as a new run
        if (sim.tick < this.lastPublished || (this.lastResets >= 0 && sim.resets !== this.lastResets)) {
            this.run++;
            this.encoder = new SnapshotEncoder();
            this.nailSync = new NailSyncEncoder();
            this.acks.clear();
        }
        this.lastPublished = sim.tick;
        this.lastResets = sim.resets;
        const now = this.now();
        this.sentAt.set(sim.tick, now);
        for (const [t, at] of this.sentAt) if (now - at > LAG_WINDOW_MS || t > sim.tick) this.sentAt.delete(t);
        const huds: number[][] = [];
        const cm = (v: number) => Math.round(v * 100);
        for (let s = 0; s < sim.players.length; s++) {
            const h = hud(s);
            const row = [h.held, h.target, h.shared ? 1 : 0, h.seat + 1, h.nail, h.rope ?? 0];
            if (h.nailAt) row.push(cm(h.nailAt.x), cm(h.nailAt.y), cm(h.nailAt.z));
            huds.push(row);
        }
        const extra: Record<string, unknown> = {};
        if (this.run > 0) extra.run = this.run;
        // the nail generations of the guests here (none until one is reset)
        const peers = this.ch.peers();
        const gens: Record<string, number> = {};
        for (const p of peers) {
            const gen = this.nailGen.get(p.id);
            if (!p.isMe && gen) gens[p.id] = gen;
        }
        const gensKey = JSON.stringify(gens);
        if (gensKey !== this.nailGenSent) {
            extra.ng = gensKey === '{}' ? null : gens;
            this.nailGenSent = gensKey;
        }
        // the winches' ropes (one per winch, in the level's order: #86), only when one changes
        if (sim.winches.length > 0) {
            const index = new Map(sim.entities.map((e, i) => [e.id, i]));
            const ropes = sim.winches.map((w) => encodeWinchRope(w.view(), (id) => index.get(id) ?? -1));
            const key = JSON.stringify(ropes);
            if (key !== this.sentRope) {
                this.sentRope = key;
                // (all wound on their drums: the field goes, rather than costing every update a list)
                extra.wr = ropes.every((r) => r.length === 0) ? null : ropes;
            }
        }
        const rest = {
            ...extra,
            hud: huds,
            goal: sim.progress.goalReached,
            step: sim.progress.step,
            // the celebration (#105b): the goal's tick and the run's summary, from the goal on
            vic: encodeVictory(sim.progress.goalTick, sim.stats.summary),
            // the bucket's water (Epic 7): litres in it and litres the flower has had
            wat: [wireLitres(sim.water.volume), wireLitres(sim.water.poured)],
            ev: this.recent,
            hz: packHazardNet(sim.hazards.net()),
            seed: sim.hazards.seed,
            lag: Array.from({ length: sim.players.length }, (_, s) => this.lagMs(s) ?? -1)
        };
        // the snapshot and the nails get what the rest of the state leaves of the room's limit (with
        // the fields the channel adds: role, version, layout, level, slots)
        const mine = this.ch.peers().find((x) => x.isMe)?.state ?? {};
        const used = utf8Bytes(JSON.stringify({ ...mine, ...rest, s: [], nl: [] }));
        const chars = PRESENCE_LIMIT - PRESENCE_MARGIN - used;
        const players = sim.players;
        // every guest of this version: playing, watching a full game, or waiting to rejoin
        const guestPeers = peers.filter((p) => !p.isMe && p.state.role === 'guest' && p.state.v === NET_PROTOCOL);
        const guests = guestPeers.map((p) => p.id);
        // nails are listed for a guest once it has confirmed its latest reset (none: generation 0)
        const confirmed = (p: NetPeer) =>
            (typeof p.state.nrs === 'number' ? p.state.nrs : 0) === (this.nailGen.get(p.id) ?? 0);
        const nailGuests = guestPeers.filter(confirmed).map((p) => p.id);
        // guests told to reset that haven't said they have: gone nails wait for them too (they may
        // apply what others are sent in the meantime)
        const resetting = guestPeers.filter((p) => !confirmed(p)).map((p) => p.id);
        const nearest = (i: number) => {
            const p = sim.entities[i].pose.p;
            let d = Infinity;
            for (const pl of players) d = Math.min(d, Math.hypot(p.x - pl.x, p.z - pl.z));
            return d;
        };
        // the nails: must-sends (gone, strain changes) always, and a share for records some guest lacks
        const index = new Map(sim.entities.map((e, i) => [e.id, i]));
        this.nailSync.sync(
            sim.joints.graph,
            (id) => index.get(id) ?? -1,
            (c) => sim.joints.strainLevel(c)
        );
        // the players' ropes (#176), listed with the nails, sharing their reserve
        if (sim.ropes !== this.ropeSystem) {
            this.ropeSystem = sim.ropes;
            this.ropeEpoch++;
        }
        if (sim.ropes && sim.ropeTool)
            this.nailSync.syncRopes(ropeWires(sim.ropes, sim.ropeTool, (id) => index.get(id) ?? -1, this.ropeEpoch));
        const nailShare =
            this.nailSync.mustBytes(nailGuests) + Math.min(this.nailSync.pendingRecordBytes(nailGuests), NAIL_RESERVE);
        const bytes = this.encoder.encode(
            sim.tick,
            sim.entities,
            guests,
            snapshotBudget(chars - base64Chars(nailShare)),
            nearest
        );
        // the nails take what the entities left
        const nails = this.nailSync.encode(
            sim.tick,
            nailGuests,
            snapshotBudget(chars - base64Chars(bytes.length)),
            nearest,
            resetting
        );
        // guests that went quiet too long start again (the next update tells them)
        for (const g of this.nailSync.takeDropped()) this.nailGen.set(g, (this.nailGen.get(g) ?? 0) + 1);
        const nailsEmpty = nails.length === NAIL_HEADER_BYTES;
        if (!nailsEmpty) extra.nl = toBase64Chunks(nails);
        else if (this.nailsSent) extra.nl = null; // (presence keeps a field until it is cleared)
        this.nailsSent = !nailsEmpty;
        this.lastNailBytes = nailsEmpty ? 0 : nails.length;
        this.lastSnapshotBytes = bytes.length;
        this.ch.setState({ ...rest, ...extra, s: toBase64Chunks(bytes) });
    }

    get guestCount(): number {
        return this.slots.size;
    }

    stop(): void {
        this.unsub();
        for (const slot of this.slots.values()) this.sim.setSlotActive(slot, false);
        for (const slot of this.dropped.keys()) this.sim.setSlotActive(slot, false);
        this.slots.clear();
        this.dropped.clear();
        this.lobby.setState({ game: null });
        // tell guests the game is over (so they leave now, not after waiting for a reconnect), then go
        this.ch.setState({ end: true });
        const ch = this.ch;
        setTimeout(() => ch.leave(), 300);
    }
}

function emptyInput(): GuestInput {
    return { mx: 0, mz: 0, sp: false, y: 0, p: 0, j: 0, g: 0, t: 0, a: 0, an: 0 };
}

/** Validates a guest's input object (untrusted). */
export function readInput(v: unknown): GuestInput | null {
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    return {
        mx: num(o.mx),
        mz: num(o.mz),
        sp: o.sp === true,
        y: num(o.y),
        p: num(o.p),
        j: num(o.j),
        g: num(o.g),
        t: num(o.t),
        a: num(o.a),
        an: num(o.an)
    };
}

// ------------------------------------------------------------------------------------- guest

export interface GuestOptions {
    /** Clock in ms (tests use a fake one). */
    now?: () => number;
    /** Rejoin token: the same token gets this guest's player back after a drop. */
    token?: string;
}

export class GuestSession {
    readonly code: string;
    readonly hostId: string;
    private readonly sim: LabSim;
    private readonly ch: NetChannel;
    private decoder: SnapshotDecoder;
    private readonly unsub: () => void;
    private lastChunks = '';
    private input: GuestInput = emptyInput();
    /** Host tick minus local clock (in ticks), smoothed. */
    private offset: number | null = null;
    private newestTick = -1;
    /** This guest's player slot (-1 until the host assigns one, e.g. while the game is full). */
    slot = -1;
    hud: HudSlot[] = [];
    /** The host's nails (display only). */
    /** The host's nails this guest has (display data: nail heads not yet arrived are not drawn). */
    private readonly nailDecoder = new NailSyncDecoder();
    private lastNails = '';
    /** Times this guest has asked to be sent every nail again (`nrq`: its host went missing). */
    private nailRequests = 0;
    /** The host's nail generation for this guest that it has reset to (`ng`, confirmed as `nrs`). */
    private nailGen = 0;
    /** The host's run (a level restart starts a new one): snapshots and nails start again. */
    private run = 0;

    get nails(): NailMark[] {
        return this.nailDecoder.marks();
    }

    /** The host's player ropes this guest has (#176; display data). */
    get ropes(): RopeMark[] {
        return this.nailDecoder.ropes();
    }

    /** Bumped whenever the ropes this guest has change. */
    get ropeVersion(): number {
        return this.nailDecoder.ropeVersion;
    }
    /** The host's winch rope (display only; null: on the drum). */
    /** The host's winch ropes (display only), one per winch of the level, in its order; null: on the drum. */
    winchRopes: (WinchRopeEnd | null)[] = [];
    goal = false;
    /** The host's goal tick and run summary (#105b: the celebration and its stats card), from the goal. */
    victory: VictoryNet | null = null;
    /** The host's tutorial step. */
    step = 0;
    /** The host's bucket water (litres) and what the flower has had. */
    water = { volume: 0, poured: 0 };
    events: NetEvent[] = [];
    /** The host's hazards (water height, flood and gust phases) and the game's hazard seed. */
    hazard: HazardNet;
    hazardSeed = 0;
    /** Snapshots applied (for the debug panel). */
    received = 0;
    /** Round trip to the host as the host measured it, ms (null until known). */
    lagMs: number | null = null;
    /** When the host went missing (this.now() time), or null while it is here. */
    private lostAt: number | null = null;
    /** The host ended the game. */
    private ended = false;
    /** The host runs a build with another entity layout (see layoutHash): the game can't be played. */
    incompatible = false;
    /** The host's page is in the background: the world waits for it. */
    hostAway = false;
    private readonly layout: string;
    private readonly now: () => number;

    private constructor(sim: LabSim, ch: NetChannel, code: string, hostId: string, opts: GuestOptions) {
        this.sim = sim;
        this.ch = ch;
        this.code = code;
        this.hostId = hostId;
        this.now = opts.now ?? (() => performance.now());
        this.decoder = new SnapshotDecoder(sim.entities.length);
        this.hazard = readHazardNet(null, sim.level.water.y);
        this.layout = layoutHash(sim.entities);
        sim.ring.clear();
        this.unsub = ch.onChange(() => this.receive());
        const token = opts.token && readToken(opts.token);
        // (a page of its own: a new page under an old id is sent every nail, whatever the old one had)
        ch.setState({
            role: 'guest',
            v: NET_PROTOCOL,
            in: this.input,
            ns: Math.floor(Math.random() * 0x7fffffff),
            ...(token ? { rj: token } : {})
        });
        this.receive();
    }

    static async join(
        transport: NetTransport,
        sim: LabSim,
        ad: GameAd,
        opts: GuestOptions = {}
    ): Promise<GuestSession> {
        const ch = await transport.join(`ue-${ad.code}`);
        return new GuestSession(sim, ch, ad.code, ad.host, opts);
    }

    /** The host has been missing (after having been here) for a moment: waiting for it to come back. */
    get reconnecting(): boolean {
        return this.lostAt !== null;
    }

    /** The host has been missing for longer than HOST_GRACE_MS: the game is over for this guest. */
    get hostGone(): boolean {
        return this.ended || (this.lostAt !== null && this.now() - this.lostAt > HOST_GRACE_MS);
    }

    private host(): NetPeer | undefined {
        return this.ch.peers().find((p) => p.id === this.hostId && p.state.role === 'host');
    }

    private receive(): void {
        const h = this.host();
        if (!h) {
            // the host may not have answered yet; only a host that was here and left is missing
            if (this.newestTick >= 0 && this.lostAt === null) this.lostAt = this.now();
            return;
        }
        if (this.lostAt !== null) {
            // back after the host went missing: it may have dropped what it knew of this guest's
            // nails, so ask for them all again (it answers with a new generation, below). (lostAt
            // is cleared first: setting state can call back into receive.)
            this.lostAt = null;
            this.nailRequests++;
            this.ch.setState({ nrq: this.nailRequests });
            return this.receive();
        }
        const st = h.state;
        if (st.end === true) this.ended = true;
        this.hostAway = st.away === true;
        // another build's world (its snapshots would land on the wrong entities) or another protocol
        // version (they would not decode): apply none, and the game says so
        if (st.layout !== this.layout || (st.v !== undefined && st.v !== NET_PROTOCOL)) {
            this.incompatible = true;
            return;
        }
        // the host restarted the level: its ticks start again, so do this guest's snapshots and nails
        const run = num(st.run);
        if (run !== this.run) {
            this.run = run;
            this.decoder = new SnapshotDecoder(this.sim.entities.length);
            this.sim.ring.clear();
            this.newestTick = -1;
            this.offset = null;
            this.lastChunks = '';
            this.nailDecoder.reset();
            this.lastNails = '';
        }
        // the host dropped what it knew of this guest's nails: start again from nothing, and say so
        // (only a newer generation: the host lists the guests it sees now, so a missing one is no news.
        // Generations only go up for as long as this host does: a host's page that reloads is a new
        // peer id, so a new host to this guest, never the same one counting from 0 again)
        const gens = st.ng && typeof st.ng === 'object' ? (st.ng as Record<string, unknown>) : {};
        const gen = num(gens[this.ch.me]);
        if (gen > this.nailGen) {
            this.nailGen = gen;
            this.nailDecoder.reset();
            this.lastNails = '';
            this.ch.setState({ nrs: gen });
        }
        const slots = st.slots && typeof st.slots === 'object' ? (st.slots as Record<string, unknown>) : {};
        const mine = slots[this.ch.me];
        this.slot = typeof mine === 'number' && mine >= 1 && mine < this.sim.players.length ? mine : -1;
        this.goal = st.goal === true;
        this.step = num(st.step);
        this.victory = this.goal ? decodeVictory(st.vic, this.sim.players.length) : null;
        if (Array.isArray(st.wat)) {
            const w = st.wat as unknown[];
            this.water = {
                volume: Math.max(0, Math.min(100, num(w[0]))),
                poured: Math.max(0, Math.min(1e4, num(w[1])))
            };
        }
        this.hazard = readHazardNet(st.hz, this.sim.level.water.y);
        this.hazardSeed = num(st.seed) >>> 0;
        const lag = Array.isArray(st.lag) && this.slot >= 0 ? num((st.lag as unknown[])[this.slot], -1) : -1;
        this.lagMs = lag >= 0 ? lag : null;
        if (Array.isArray(st.hud)) {
            this.hud = (st.hud as unknown[]).map((x) => {
                const a = Array.isArray(x) ? x : [];
                const seat = num(a[3], 0) - 1;
                const at = a.length >= 9 ? { x: num(a[6]) / 100, y: num(a[7]) / 100, z: num(a[8]) / 100 } : null;
                return {
                    held: num(a[0], -1),
                    target: num(a[1], -1),
                    shared: a[2] === 1,
                    driving: seat === 0,
                    seat: seat === 0 || seat === 1 ? seat : -1,
                    nail: Math.max(0, Math.trunc(num(a[4]))),
                    nailAt: at,
                    rope: Math.max(0, Math.trunc(num(a[5])))
                };
            });
        }
        // the nails listed in this update (each section applied once)
        const nl = Array.isArray(st.nl) ? (st.nl as unknown[]).filter((c): c is string => typeof c === 'string') : null;
        const nlKey = nl ? nl.join('') : '';
        if (nl && nlKey !== this.lastNails) {
            this.lastNails = nlKey;
            try {
                this.nailDecoder.apply(fromBase64Chunks(nl), this.sim.entities.length);
            } catch {
                // malformed: keep the nails it has
            }
        }
        // (presence holds the host's whole state: no rope field is no rope out)
        const winches = this.sim.level.winches?.length ?? 0;
        this.winchRopes = Array.from({ length: winches }, (_, k) =>
            Array.isArray(st.wr) ? decodeWinchRope(st.wr[k], this.sim.entities.length, MAX_PLAYERS) : null
        );
        if (Array.isArray(st.ev)) {
            this.events = (st.ev as unknown[])
                .map((e) => e as Partial<NetEvent>)
                .filter((e) => typeof e.n === 'number' && typeof e.text === 'string')
                .map((e) => ({ n: e.n!, kind: String(e.kind ?? 'info'), text: String(e.text).slice(0, 160) }));
        }
        const chunks = Array.isArray(st.s) ? (st.s as unknown[]).filter((c): c is string => typeof c === 'string') : [];
        const key = chunks.join('');
        if (!chunks.length || key === this.lastChunks) return;
        this.lastChunks = key;
        let bytes: Uint8Array;
        try {
            bytes = fromBase64Chunks(chunks);
        } catch {
            return;
        }
        const tick = snapshotTick(bytes);
        if (!this.decoder.apply(bytes, this.sim.ring)) return;
        this.received++;
        this.newestTick = tick;
        this.ch.setState({ ak: tick, akr: this.run });
        // clock: the host's tick now is about (tick) at this arrival time
        const est = tick - (this.now() / 1000) * SIM_HZ;
        if (this.offset === null || est - this.offset > 6 || this.offset - est > 30) this.offset = est;
        else this.offset += (est - this.offset) * 0.08;
    }

    /** Simulation time to render (seconds), behind the newest snapshot by the interpolation delay. */
    renderTime(): number {
        if (this.offset === null || this.newestTick < 0) return 0;
        const hostNow = (this.now() / 1000) * SIM_HZ + this.offset;
        const t = Math.min(hostNow - GUEST_DELAY_TICKS, this.newestTick);
        return Math.max(0, t) / SIM_HZ;
    }

    /**
     * Game time since the host's goal at the moment this guest draws (ticks; null before the goal):
     * the celebration's clock, so it plays with what this guest sees (#105b).
     */
    celebrationTicks(): number | null {
        return this.victory ? this.renderTime() * SIM_HZ - this.victory.goalTick : null;
    }

    /** Publishes this guest's input: absolute state, with presses counted. */
    sendInput(cmd: PlayerCommand): void {
        const i = this.input;
        const next: GuestInput = {
            mx: Math.round(cmd.moveX * 100) / 100,
            mz: Math.round(cmd.moveZ * 100) / 100,
            sp: cmd.sprint,
            y: Math.round(cmd.yaw * 1000) / 1000,
            p: Math.round(cmd.pitch * 1000) / 1000,
            j: i.j + (cmd.jump ? 1 : 0),
            g: i.g + (cmd.grab ? 1 : 0),
            t: i.t + (cmd.throw ? 1 : 0),
            a: cmd.action ? cmd.action : i.a,
            an: i.an + (cmd.action ? 1 : 0)
        };
        const changed = Object.keys(next).some((k) => next[k as keyof GuestInput] !== i[k as keyof GuestInput]);
        this.input = next;
        if (changed) this.ch.setState({ in: next });
    }

    leave(): void {
        this.unsub();
        this.ch.leave();
    }
}
