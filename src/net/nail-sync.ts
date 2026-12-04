/**
 * The joint graph's nails on the wire, ack-listed (NET_PROTOCOL 4). Guests run no physics: nails are
 * display data (the nail heads, and the strain each shows). Until protocol 3 the host sent its whole
 * graph whenever it changed, and presence kept it in every update: 14.5 bytes a nail, all the time,
 * which capped a level at 64 nails. Now each nail is listed like an entity in protocol 3:
 *
 * - **Listed** until every guest of this version has acknowledged a snapshot that listed it in its
 *   current state (geometry and strain). A settled structure costs nothing per update.
 * - **Must-sends** go first, every update, until acknowledged: a nail gone (a break, a reset) as a
 *   tombstone, and a strain change of a nail some guest already has (3 bytes; a guest that lacks the
 *   nail ignores it, and gets the strain with the nail).
 * - **Records** (13 bytes) fill what is left: stalest first (never listed first), then nearest a
 *   player. A late joiner has acknowledged nothing, so it gets every nail, nearest structures first.
 *
 * Guests: a guest is known from its first update until it has gone `NAIL_STALE_TICKS` (20 s) without
 * acknowledging anything, present or not (a frozen tab, a page that left, a peer that never acks).
 * Then it is dropped: its acknowledgements are forgotten, and the session has it start again from
 * nothing (`takeDropped`; it resets on the host's word before it is listed for again). A guest away
 * for less keeps what it had, and is sent the tombstones it missed. Tombstones wait only for the
 * known guests, and never more than `NAIL_TOMBSTONES_MAX`: past that, the guests still lacking the
 * oldest are dropped. So what must be sent stays bounded whatever a guest does.
 *
 * Ids: the host numbers nails from 0 and reuses an id only after its tombstone has been
 * acknowledged by every known guest and forgotten (the lowest free id first). Live nails are at
 * most `NAIL.maxTotal` (160) and tombstones at most 256 after each update; a whole new graph (a
 * reset) numbers its nails before the old ones are tombstoned, so ids stay below 576: they cannot
 * run out.
 *
 * Entity references (a, b) are indices in the simulation's entity list: the same on every device
 * running the same build (the session's layout hash checks it), and never reordered in a session.
 *
 * Player ropes (Epic 11, #176; NAIL_SYNC_VERSION 3) are listed the same way in the same section, in
 * their own id space: records of 21 bytes (src/net/rope-wire.ts), strain changes and tombstones. A
 * rope whose ends or length change (a knot tied onto it) is another rope: its old record is
 * tombstoned. They share the nails' room in an update (the session's NAIL_RESERVE).
 *
 * Layout (little endian): u8 version, u16 records, then per record u16 id, u16 a, u16 b (0xffff
 * ground), i16 x3 head in a's frame (mm), u8 strain; u16 strain changes, each u16 id, u8 strain;
 * u16 gone, each u16 id; then the ropes: u16 records (21 bytes each, rope-wire.ts), u16 strain
 * changes (u16 id, u8 strain), u16 gone (u16 id).
 */

import type { JointGraph } from '../sim/joints/graph.ts';
import { GROUND } from '../sim/joints/graph.ts';
import type { NailMark } from '../sim/joints/wire.ts';

import { ropeEndOk, ropePoint } from './rope-wire.ts';
import type { RopeMark, RopeWire } from './rope-wire.ts';

export const NAIL_SYNC_VERSION = 3;
export const NAIL_RECORD_BYTES = 13;
export const NAIL_STRAIN_BYTES = 3;
export const NAIL_GONE_BYTES = 2;
/** The version and the six counts (the nails' three, the ropes' three). */
export const NAIL_HEADER_BYTES = 13;
export const ROPE_RECORD_BYTES = 21;
export const ROPE_STRAIN_BYTES = 3;
export const ROPE_GONE_BYTES = 2;
const B_GROUND = 0xffff;
const MAX_ID = 0xfffe;
const MM = 0.001;
/**
 * A guest that acknowledges nothing for this long (ticks, 20 s) is dropped and starts again: a round
 * trip, not a one-way delay, so long, in line with the session's other windows (the host waits 20 s
 * for a lost guest's page, the local transport 10 s). Memory is bounded by NAIL_TOMBSTONES_MAX
 * meanwhile, whatever a guest does.
 */
export const NAIL_STALE_TICKS = 1200;
/**
 * Snapshots whose listings are remembered, to match acknowledgements against: as many as
 * NAIL_STALE_TICKS holds (one every 3 ticks), so an ack that arrives within that round trip still
 * counts. (Fewer, and past their span no ack would match: nails would be listed again and again.)
 */
export const NAIL_LISTED_KEPT = NAIL_STALE_TICKS / 3;
/** Tombstones kept at most: past this, the guests still lacking the oldest are dropped. */
export const NAIL_TOMBSTONES_MAX = 256;

const clampI16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
const level = (s: number) => Math.max(0, Math.min(2, Math.round(s)));

interface Base {
    id: number;
    /** Bumped each time the id is given to another nail: acknowledgements of the old one don't count. */
    gen: number;
    strain: number;
    strainVer: number;
    lastListed: number;
    /** Guests that have this nail (geometry); guests that have its current strain. */
    has: Set<string>;
    strainHas: Set<string>;
    /** The entity index nearness is measured from (-1: none, nearest of all). */
    near: number;
}

interface Entry extends Base {
    a: number;
    b: number;
    /** The head in a's frame, in mm (as sent). */
    x: number;
    y: number;
    z: number;
}

interface RopeEntry extends Base {
    w: RopeWire;
}

interface Gone {
    id: number;
    gen: number;
    has: Set<string>;
}

interface Ref {
    id: number;
    gen: number;
    strainVer: number;
}

interface Listing {
    records: Ref[];
    strains: Ref[];
    gone: { id: number; gen: number }[];
    ropes: Ref[];
    ropeStrains: Ref[];
    ropeGone: { id: number; gen: number }[];
}

/** One id space of listed things (the nails, the ropes): live entries by key and id, and tombstones. */
class Table<E extends Base> {
    readonly byKey = new Map<string, E>();
    readonly byId = new Map<number, E>();
    readonly gone = new Map<number, Gone>();
    private readonly gens = new Map<number, number>();
    /** Free ids below `nextId`, lowest first when taken. */
    free: number[] = [];
    nextId = 0;

    takeId(): number {
        if (this.free.length) {
            this.free.sort((p, q) => q - p);
            return this.free.pop()!;
        }
        // (cannot happen: ids stay below the live entries plus NAIL_TOMBSTONES_MAX)
        if (this.nextId > MAX_ID) throw new Error('nail ids exhausted');
        return this.nextId++;
    }

    /** A new entry under `key` (its id and generation filled in). */
    add(key: string, make: (id: number, gen: number) => E): E {
        const id = this.takeId();
        const gen = (this.gens.get(id) ?? 0) + 1;
        this.gens.set(id, gen);
        const e = make(id, gen);
        this.byKey.set(key, e);
        this.byId.set(id, e);
        return e;
    }

    /** Entries whose key is not in `seen` become tombstones. */
    retire(seen: Set<string>): void {
        for (const [key, e] of this.byKey) {
            if (seen.has(key)) continue;
            this.byKey.delete(key);
            this.byId.delete(e.id);
            this.gone.set(e.id, { id: e.id, gen: e.gen, has: new Set() });
        }
    }

    forget(guest: string): void {
        for (const e of this.byId.values()) {
            e.has.delete(guest);
            e.strainHas.delete(guest);
        }
        for (const g of this.gone.values()) g.has.delete(guest);
    }

    ack(
        guest: string,
        records: readonly Ref[],
        strains: readonly Ref[],
        gone: readonly { id: number; gen: number }[]
    ): void {
        for (const r of records) {
            const e = this.byId.get(r.id);
            if (!e || e.gen !== r.gen) continue;
            e.has.add(guest);
            if (r.strainVer === e.strainVer) e.strainHas.add(guest);
        }
        for (const r of strains) {
            const e = this.byId.get(r.id);
            if (e && e.gen === r.gen && r.strainVer === e.strainVer) e.strainHas.add(guest);
        }
        for (const r of gone) {
            const g = this.gone.get(r.id);
            if (g && g.gen === r.gen) g.has.add(guest);
        }
    }
}

/** What one snapshot's nail section holds (counts), for tests and stats. */
export interface NailSectionStats {
    records: number;
    strains: number;
    gone: number;
    /** Nails some guest still lacks (or lacks the strain of), left for a later snapshot. */
    deferred: number;
    /** The ropes' records, strain changes and tombstones in it, and ropes left for later. */
    ropes: number;
    ropeStrains: number;
    ropeGone: number;
    ropeDeferred: number;
}

/** The host's side. */
export class NailSyncEncoder {
    private readonly nails = new Table<Entry>();
    private readonly ropeTable = new Table<RopeEntry>();
    private readonly listedAt = new Map<number, Listing>();
    private graph: JointGraph | null = null;
    private graphVersion = -1;
    private epoch = 0;
    private strainOfKey = new Map<string, number>();
    last: NailSectionStats = {
        records: 0,
        strains: 0,
        gone: 0,
        deferred: 0,
        ropes: 0,
        ropeStrains: 0,
        ropeGone: 0,
        ropeDeferred: 0
    };
    /** Guests known (present, or away for less than NAIL_STALE_TICKS) -> their last ack's tick. */
    private readonly known = new Map<string, number>();
    /** Guests told to reset that haven't confirmed -> since when (tick). */
    private readonly resetting = new Map<string, number>();
    /** Guests whose hold ran out while still unconfirmed: none again until they confirm (or leave). */
    private readonly holdSpent = new Set<string>();
    private dropped: string[] = [];

    /** The nail ids in use (live and tombstoned): what a guest could hold. */
    get idsInUse(): number {
        return this.nails.byId.size + this.nails.gone.size;
    }

    get highestId(): number {
        return this.nails.nextId - 1;
    }

    /** The rope ids in use (live and tombstoned), and the highest given. */
    get ropeIdsInUse(): number {
        return this.ropeTable.byId.size + this.ropeTable.gone.size;
    }

    get highestRopeId(): number {
        return this.ropeTable.nextId - 1;
    }

    /**
     * Brings the table up to the graph: new nails get ids, nails gone become tombstones, strain
     * changes bump the nail's strain version. `indexOf` maps entity ids to entity indices.
     */
    sync(graph: JointGraph, indexOf: (id: number) => number, strainOf: (connectionId: number) => number): void {
        if (graph !== this.graph) {
            // another graph (a reset): every nail is another nail
            this.graph = graph;
            this.graphVersion = -1;
            this.epoch++;
        }
        const seen = new Set<string>();
        const topology = graph.version !== this.graphVersion;
        this.graphVersion = graph.version;
        if (topology) {
            this.strainOfKey.clear();
            for (const c of graph.connections()) {
                const a = indexOf(c.a);
                if (a < 0) continue;
                const b = c.b === GROUND ? -1 : indexOf(c.b);
                const s = level(strainOf(c.id));
                c.nails.forEach((n, k) => {
                    const key = `${this.epoch}:${c.id}:${k}`;
                    seen.add(key);
                    this.strainOfKey.set(key, c.id);
                    if (this.nails.byKey.has(key)) return;
                    this.nails.add(key, (id, gen) => ({
                        id,
                        gen,
                        a,
                        b,
                        x: clampI16(n.x / MM),
                        y: clampI16(n.y / MM),
                        z: clampI16(n.z / MM),
                        strain: s,
                        strainVer: 0,
                        lastListed: -Infinity,
                        has: new Set(),
                        strainHas: new Set(),
                        near: a
                    }));
                });
            }
            this.nails.retire(seen);
        }
        // strain, every update (it changes without the topology)
        for (const [key, e] of this.nails.byKey) {
            const s = level(strainOf(this.strainOfKey.get(key)!));
            if (s !== e.strain) {
                e.strain = s;
                e.strainVer++;
                e.strainHas.clear();
            }
        }
    }

    /**
     * Brings the ropes up to the host's (src/net/rope-wire.ts ropeWires): new ropes get ids, ropes
     * gone (or changed) become tombstones, strain changes bump the rope's strain version.
     */
    syncRopes(list: readonly RopeWire[]): void {
        const seen = new Set<string>();
        for (const w of list) {
            seen.add(w.key);
            const e = this.ropeTable.byKey.get(w.key);
            if (e) {
                if (e.strain !== w.strain) {
                    e.strain = w.strain;
                    e.w = w;
                    e.strainVer++;
                    e.strainHas.clear();
                }
                continue;
            }
            this.ropeTable.add(w.key, (id, gen) => ({
                id,
                gen,
                w,
                strain: w.strain,
                strainVer: 0,
                lastListed: -Infinity,
                has: new Set(),
                strainHas: new Set(),
                near: w.a < 0x8000 ? w.a : w.b < 0x8000 ? w.b : -1
            }));
        }
        this.ropeTable.retire(seen);
    }

    /** Live ropes listed (for tests and stats). */
    get ropeCount(): number {
        return this.ropeTable.byId.size;
    }

    /**
     * A guest's nails are to be sent again from nothing: it reset them (a rejoin), or it left the
     * game. Its acknowledgements are forgotten.
     */
    forget(guest: string): void {
        this.known.delete(guest);
        this.nails.forget(guest);
        this.ropeTable.forget(guest);
    }

    /** Drops a guest: it is forgotten, and the session has it start again (see takeDropped). */
    private drop(guest: string): void {
        this.forget(guest);
        this.dropped.push(guest);
    }

    /** The guests dropped since the last call: each must reset its nails before it is listed for again. */
    takeDropped(): string[] {
        const d = this.dropped;
        this.dropped = [];
        return d;
    }

    /** Nail tombstones kept (some known guest still lacks them). */
    get tombstones(): number {
        return this.nails.gone.size;
    }

    /** Rope tombstones kept. */
    get ropeTombstones(): number {
        return this.ropeTable.gone.size;
    }

    /** A guest has the snapshot of `tick`: everything that snapshot's nail section listed. */
    ack(guest: string, tick: number): void {
        const at = this.known.get(guest);
        if (at === undefined) return; // (dropped: it starts again first)
        this.known.set(guest, Math.max(at, tick));
        const l = this.listedAt.get(tick);
        if (!l) return;
        this.nails.ack(guest, l.records, l.strains, l.gone);
        this.ropeTable.ack(guest, l.ropes, l.ropeStrains, l.ropeGone);
    }

    /** Bytes the must-sends take now (header included): for the guests given and those still known. */
    mustBytes(guests: readonly string[]): number {
        const all = [...new Set([...guests, ...this.known.keys()])];
        let n = NAIL_HEADER_BYTES;
        let r = 0;
        for (const t of [this.nails, this.ropeTable] as Table<Base>[]) {
            const goneBytes = t === this.nails ? NAIL_GONE_BYTES : ROPE_GONE_BYTES;
            const strainBytes = t === this.nails ? NAIL_STRAIN_BYTES : ROPE_STRAIN_BYTES;
            let m = 0;
            for (const g of t.gone.values())
                if (this.resetting.size > 0 || all.some((x) => !g.has.has(x))) m += goneBytes;
            for (const e of t.byId.values()) if (strainOwed(e, all)) m += strainBytes;
            if (t === this.nails) n += m;
            else r += m;
        }
        return (
            Math.min(n, NAIL_HEADER_BYTES + NAIL_TOMBSTONES_MAX * NAIL_GONE_BYTES + 160 * NAIL_STRAIN_BYTES) +
            Math.min(r, NAIL_TOMBSTONES_MAX * ROPE_GONE_BYTES + 64 * ROPE_STRAIN_BYTES)
        );
    }

    /**
     * Bytes of the records some guest still lacks (what the reserve for nails, and ropes, would be
     * spent on).
     */
    pendingRecordBytes(guests: readonly string[]): number {
        let n = 0;
        for (const e of this.nails.byId.values()) if (guests.some((x) => !e.has.has(x))) n += NAIL_RECORD_BYTES;
        for (const e of this.ropeTable.byId.values()) if (guests.some((x) => !e.has.has(x))) n += ROPE_RECORD_BYTES;
        return n;
    }

    /**
     * The nail section of the snapshot of `tick`, at most `budget` bytes (the header always fits).
     * Must-sends first (tombstones, then strain changes, nearest first), then records stalest first
     * and nearest first. `near(a)` is the distance from entity index `a` to the nearest player.
     */
    encode(
        tick: number,
        guests: readonly string[],
        budget: number,
        near: (a: number) => number = () => 0,
        resetting: readonly string[] = []
    ): Uint8Array {
        // guests told to reset that haven't confirmed: gone nails are kept, and listed, for them
        // (they may apply records meant for others before they confirm), for NAIL_STALE_TICKS at
        // most. Then the guest is dropped (a new generation: it must reset and confirm again), and
        // nothing more is held for it until it has confirmed or left.
        for (const g of this.holdSpent) if (!resetting.includes(g)) this.holdSpent.delete(g);
        for (const g of resetting) if (!this.resetting.has(g) && !this.holdSpent.has(g)) this.resetting.set(g, tick);
        for (const [g, since] of this.resetting) {
            if (!resetting.includes(g)) this.resetting.delete(g);
            else if (tick - since > NAIL_STALE_TICKS) {
                this.resetting.delete(g);
                this.holdSpent.add(g);
                this.drop(g);
            }
        }
        const holdGone = this.resetting.size > 0;
        // guests: known from their first update; dropped once they have acknowledged nothing for
        // NAIL_STALE_TICKS, here or not
        for (const g of guests) if (!this.known.has(g)) this.known.set(g, tick);
        for (const [g, at] of this.known) if (tick - at > NAIL_STALE_TICKS) this.drop(g);
        // too many tombstones: whoever still lacks the oldest is dropped
        for (const t of [this.nails, this.ropeTable] as Table<Base>[])
            while (t.gone.size > NAIL_TOMBSTONES_MAX) {
                const oldest = t.gone.values().next().value!;
                for (const g of [...this.known.keys()]) if (!oldest.has.has(g)) this.drop(g);
                t.gone.delete(oldest.id);
                t.free.push(oldest.id);
            }
        const all = [...this.known.keys()];
        // tombstones every known guest has are forgotten, and their ids free
        for (const t of [this.nails, this.ropeTable] as Table<Base>[])
            for (const [id, g] of t.gone)
                if (!holdGone && all.every((x) => g.has.has(x))) {
                    t.gone.delete(id);
                    t.free.push(id);
                }
        let room = Math.max(0, budget - NAIL_HEADER_BYTES);
        // how near a player (a rope tied to no entity, ground to ground or knot to knot: as near as any)
        const nearOf = (e: Base) => (e.near >= 0 ? near(e.near) : 0);
        const owedGone = (t: Table<Base>, size: number): Gone[] => {
            const out: Gone[] = [];
            for (const g of t.gone.values())
                if ((holdGone || all.some((x) => !g.has.has(x))) && room >= size) {
                    out.push(g);
                    room -= size;
                }
            return out;
        };
        const owedStrains = <E extends Base>(t: Table<E>, size: number): { sent: E[]; wanted: number } => {
            const wanted = [...t.byId.values()].filter((e) => strainOwed(e, all));
            wanted.sort((p, q) => nearOf(p) - nearOf(q) || p.id - q.id);
            const sent: E[] = [];
            for (const e of wanted)
                if (room >= size) {
                    sent.push(e);
                    room -= size;
                }
            return { sent, wanted: wanted.length };
        };
        // must-sends: tombstones (nails, then ropes), then strain changes
        const gone = owedGone(this.nails, NAIL_GONE_BYTES);
        const ropeGone = owedGone(this.ropeTable, ROPE_GONE_BYTES);
        const strains = owedStrains(this.nails, NAIL_STRAIN_BYTES);
        const ropeStrains = owedStrains(this.ropeTable, ROPE_STRAIN_BYTES);
        // records, nails and ropes together: stalest first, then nearest a player
        type Pending = { kind: 'nail'; e: Entry } | { kind: 'rope'; e: RopeEntry };
        const wanted: Pending[] = [];
        for (const e of this.nails.byId.values())
            if (guests.some((x) => !e.has.has(x))) wanted.push({ kind: 'nail', e });
        for (const e of this.ropeTable.byId.values())
            if (guests.some((x) => !e.has.has(x))) wanted.push({ kind: 'rope', e });
        wanted.sort(
            (p, q) =>
                p.e.lastListed - q.e.lastListed ||
                nearOf(p.e) - nearOf(q.e) ||
                (p.kind === q.kind ? 0 : p.kind === 'nail' ? -1 : 1) ||
                p.e.id - q.e.id
        );
        const records: Entry[] = [];
        const ropes: RopeEntry[] = [];
        let nailsWanted = 0;
        for (const w of wanted) {
            if (w.kind === 'nail') nailsWanted++;
            const size = w.kind === 'nail' ? NAIL_RECORD_BYTES : ROPE_RECORD_BYTES;
            if (room < size) continue;
            if (w.kind === 'nail') records.push(w.e);
            else ropes.push(w.e);
            room -= size;
        }
        for (const e of records) e.lastListed = tick;
        for (const e of ropes) e.lastListed = tick;
        this.last = {
            records: records.length,
            strains: strains.sent.length,
            gone: gone.length,
            deferred: nailsWanted - records.length + strains.wanted - strains.sent.length,
            ropes: ropes.length,
            ropeStrains: ropeStrains.sent.length,
            ropeGone: ropeGone.length,
            ropeDeferred: wanted.length - nailsWanted - ropes.length + ropeStrains.wanted - ropeStrains.sent.length
        };
        const ref = (e: Base) => ({ id: e.id, gen: e.gen, strainVer: e.strainVer });
        this.listedAt.set(tick, {
            records: records.map(ref),
            strains: strains.sent.map(ref),
            gone: gone.map((g) => ({ id: g.id, gen: g.gen })),
            ropes: ropes.map(ref),
            ropeStrains: ropeStrains.sent.map(ref),
            ropeGone: ropeGone.map((g) => ({ id: g.id, gen: g.gen }))
        });
        for (const t of this.listedAt.keys()) {
            if (this.listedAt.size <= NAIL_LISTED_KEPT) break;
            this.listedAt.delete(t);
        }
        return writeSection(records, strains.sent, gone, ropes, ropeStrains.sent, ropeGone);
    }
}

/** Whether some guest that has the nail lacks its current strain. */
function strainOwed(e: Base, guests: readonly string[]): boolean {
    return guests.some((x) => e.has.has(x) && !e.strainHas.has(x));
}

function writeSection(
    records: readonly Entry[],
    strains: readonly Entry[],
    gone: readonly Gone[],
    ropes: readonly RopeEntry[] = [],
    ropeStrains: readonly RopeEntry[] = [],
    ropeGone: readonly Gone[] = []
): Uint8Array {
    const size =
        NAIL_HEADER_BYTES +
        records.length * NAIL_RECORD_BYTES +
        strains.length * NAIL_STRAIN_BYTES +
        gone.length * NAIL_GONE_BYTES +
        ropes.length * ROPE_RECORD_BYTES +
        ropeStrains.length * ROPE_STRAIN_BYTES +
        ropeGone.length * ROPE_GONE_BYTES;
    const bytes = new Uint8Array(size);
    const dv = new DataView(bytes.buffer);
    dv.setUint8(0, NAIL_SYNC_VERSION);
    let o = 1;
    dv.setUint16(o, records.length, true);
    o += 2;
    for (const e of records) {
        dv.setUint16(o, e.id, true);
        dv.setUint16(o + 2, e.a, true);
        dv.setUint16(o + 4, e.b < 0 ? B_GROUND : e.b, true);
        dv.setInt16(o + 6, e.x, true);
        dv.setInt16(o + 8, e.y, true);
        dv.setInt16(o + 10, e.z, true);
        dv.setUint8(o + 12, e.strain);
        o += NAIL_RECORD_BYTES;
    }
    dv.setUint16(o, strains.length, true);
    o += 2;
    for (const e of strains) {
        dv.setUint16(o, e.id, true);
        dv.setUint8(o + 2, e.strain);
        o += NAIL_STRAIN_BYTES;
    }
    dv.setUint16(o, gone.length, true);
    o += 2;
    for (const g of gone) {
        dv.setUint16(o, g.id, true);
        o += NAIL_GONE_BYTES;
    }
    dv.setUint16(o, ropes.length, true);
    o += 2;
    for (const e of ropes) {
        const w = e.w;
        dv.setUint16(o, e.id, true);
        dv.setUint16(o + 2, w.a, true);
        dv.setUint16(o + 4, w.b, true);
        for (let k = 0; k < 3; k++) dv.setInt16(o + 6 + 2 * k, w.la[k], true);
        for (let k = 0; k < 3; k++) dv.setInt16(o + 12 + 2 * k, w.lb[k], true);
        dv.setUint16(o + 18, w.length, true);
        dv.setUint8(o + 20, e.strain);
        o += ROPE_RECORD_BYTES;
    }
    dv.setUint16(o, ropeStrains.length, true);
    o += 2;
    for (const e of ropeStrains) {
        dv.setUint16(o, e.id, true);
        dv.setUint8(o + 2, e.strain);
        o += ROPE_STRAIN_BYTES;
    }
    dv.setUint16(o, ropeGone.length, true);
    o += 2;
    for (const g of ropeGone) {
        dv.setUint16(o, g.id, true);
        o += ROPE_GONE_BYTES;
    }
    return bytes;
}

/**
 * The guest's side: the nails it has, by id. Display data only: nothing in a guest's game depends on
 * having every nail (it runs no physics), so a nail not yet arrived is a nail head not yet drawn.
 */
export class NailSyncDecoder {
    private readonly byId = new Map<number, NailMark>();
    private cache: NailMark[] | null = [];
    private readonly ropeById = new Map<number, RopeMark>();
    private ropeCache: RopeMark[] | null = [];
    /** Bumped whenever the ropes change (for a renderer to rebuild). */
    ropeVersion = 0;

    /** Applies one nail section (untrusted); false (and nothing applied) if malformed. */
    apply(bytes: Uint8Array, entityCount: number): boolean {
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (bytes.length < NAIL_HEADER_BYTES || dv.getUint8(0) !== NAIL_SYNC_VERSION) return false;
        let o = 1;
        const nr = dv.getUint16(o, true);
        o += 2;
        if (o + nr * NAIL_RECORD_BYTES + 4 > bytes.length) return false;
        const recs: { id: number; m: NailMark }[] = [];
        for (let i = 0; i < nr; i++, o += NAIL_RECORD_BYTES) {
            const id = dv.getUint16(o, true);
            const a = dv.getUint16(o + 2, true);
            const rb = dv.getUint16(o + 4, true);
            const b = rb === B_GROUND ? -1 : rb;
            if (id > MAX_ID || a >= entityCount || b >= entityCount) continue;
            recs.push({
                id,
                m: {
                    a,
                    b,
                    x: dv.getInt16(o + 6, true) * MM,
                    y: dv.getInt16(o + 8, true) * MM,
                    z: dv.getInt16(o + 10, true) * MM,
                    strain: level(dv.getUint8(o + 12))
                }
            });
        }
        const ns = dv.getUint16(o, true);
        o += 2;
        if (o + ns * NAIL_STRAIN_BYTES + 2 > bytes.length) return false;
        const strains: [number, number][] = [];
        for (let i = 0; i < ns; i++, o += NAIL_STRAIN_BYTES) strains.push([dv.getUint16(o, true), dv.getUint8(o + 2)]);
        const ng = dv.getUint16(o, true);
        o += 2;
        if (o + ng * NAIL_GONE_BYTES + 2 > bytes.length) return false;
        const gone: number[] = [];
        for (let i = 0; i < ng; i++, o += NAIL_GONE_BYTES) gone.push(dv.getUint16(o, true));
        // the ropes (version 3)
        const nrr = dv.getUint16(o, true);
        o += 2;
        if (o + nrr * ROPE_RECORD_BYTES + 2 > bytes.length) return false;
        const ropes: { id: number; m: RopeMark }[] = [];
        const i16x3 = (at: number): [number, number, number] => [
            dv.getInt16(at, true),
            dv.getInt16(at + 2, true),
            dv.getInt16(at + 4, true)
        ];
        for (let i = 0; i < nrr; i++, o += ROPE_RECORD_BYTES) {
            const id = dv.getUint16(o, true);
            const a = dv.getUint16(o + 2, true);
            const b = dv.getUint16(o + 4, true);
            if (id > MAX_ID || !ropeEndOk(a, entityCount) || !ropeEndOk(b, entityCount)) continue;
            ropes.push({
                id,
                m: {
                    key: `${id}`,
                    a,
                    b,
                    la: ropePoint(a, i16x3(o + 6)),
                    lb: ropePoint(b, i16x3(o + 12)),
                    length: dv.getUint16(o + 18, true) * MM,
                    strain: level(dv.getUint8(o + 20))
                }
            });
        }
        const nrs = dv.getUint16(o, true);
        o += 2;
        if (o + nrs * ROPE_STRAIN_BYTES + 2 > bytes.length) return false;
        const ropeStrains: [number, number][] = [];
        for (let i = 0; i < nrs; i++, o += ROPE_STRAIN_BYTES)
            ropeStrains.push([dv.getUint16(o, true), dv.getUint8(o + 2)]);
        const nrg = dv.getUint16(o, true);
        o += 2;
        if (o + nrg * ROPE_GONE_BYTES > bytes.length) return false;
        const ropeGone: number[] = [];
        for (let i = 0; i < nrg; i++, o += ROPE_GONE_BYTES) ropeGone.push(dv.getUint16(o, true));
        if (nrr + nrs + nrg > 0) {
            for (const id of ropeGone) this.ropeById.delete(id);
            for (const r of ropes) this.ropeById.set(r.id, r.m);
            for (const [id, st] of ropeStrains) {
                const m = this.ropeById.get(id);
                if (m) m.strain = level(st);
            }
            this.ropeCache = null;
            this.ropeVersion++;
        }
        // (gone first: an id freed and given to a new nail never arrives in the same section)
        for (const id of gone) this.byId.delete(id);
        for (const r of recs) this.byId.set(r.id, r.m);
        for (const [id, s] of strains) {
            const m = this.byId.get(id);
            if (m) m.strain = level(s);
        }
        this.cache = null;
        return true;
    }

    /** Forgets every nail and rope (a rejoin: the host sends them all again). */
    reset(): void {
        this.byId.clear();
        this.cache = null;
        this.ropeById.clear();
        this.ropeCache = null;
        this.ropeVersion++;
    }

    /** The ropes, by id. */
    ropes(): RopeMark[] {
        if (!this.ropeCache)
            this.ropeCache = [...this.ropeById.entries()].sort((p, q) => p[0] - q[0]).map(([, m]) => m);
        return this.ropeCache;
    }

    get ropeCount(): number {
        return this.ropeById.size;
    }

    get size(): number {
        return this.byId.size;
    }

    /** The nails, by id. */
    marks(): NailMark[] {
        if (!this.cache) this.cache = [...this.byId.entries()].sort((p, q) => p[0] - q[0]).map(([, m]) => m);
        return this.cache;
    }

    has(id: number): boolean {
        return this.byId.has(id);
    }
}
