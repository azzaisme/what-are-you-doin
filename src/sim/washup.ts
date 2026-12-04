/**
 * Washing up timber a hazard took into the water (the creek's flood, Epic 8; the gorge's surge,
 * Epic 9 #88): what came to rest down in it is left at the bank's spots, in order, so a hazard costs
 * time, never the run. A nailed group goes together, shifted as it lies: `place()` unfastens what it
 * moves (recovery's way), which would quietly undo the players' nails.
 */

import type { PhysicsWorld } from './physics/world.ts';

/** The pieces nailed together with an id (itself first), and whether any is nailed to the ground. */
export type NailedGroup = (id: number) => { ids: number[]; anchored: boolean };

/**
 * Washes up the pieces among `ids` (in id order) that are down (`isDown` of each piece's height),
 * each lot (a piece alone, or a nailed group: all of it down, none held, none anchored) at the next
 * spot (one layer up for each lap of the spots). Returns the lots moved, in order.
 */
export function washUpLots(
    pw: PhysicsWorld,
    ids: Iterable<number>,
    spots: readonly { x: number; y: number; z: number }[],
    isDown: (y: number) => boolean,
    group?: NailedGroup
): number[][] {
    const lots: number[][] = [];
    const done = new Set<number>();
    for (const id of [...ids].sort((x, y) => x - y)) {
        if (done.has(id)) continue;
        const g = group?.(id) ?? { ids: [id], anchored: false };
        for (const m of g.ids) done.add(m);
        const bodies = g.ids.map((m) => pw.bodies.get(m)).filter((b) => b !== undefined);
        if (g.anchored || bodies.length === 0 || bodies.some((b) => pw.holders(b.id) > 0)) continue;
        if (!bodies.every((b) => isDown(b.body.translation().y))) continue;
        const spot = spots[lots.length % spots.length];
        const layer = Math.floor(lots.length / spots.length);
        if (bodies.length === 1) {
            // a piece alone: lying as it was first laid out
            pw.place(bodies[0].id, {
                p: { x: spot.x, y: spot.y + 0.25 * layer, z: spot.z },
                q: { ...bodies[0].spawn.q }
            });
        } else {
            // a nailed group: shifted as it lies, its lowest point on the spot
            const lead = bodies[0].body.translation();
            const low = Math.min(...bodies.map((b) => b.body.translation().y));
            const dx = spot.x - lead.x;
            const dy = spot.y + 0.25 * layer - low;
            const dz = spot.z - lead.z;
            for (const b of bodies) {
                const p = b.body.translation();
                b.body.setTranslation({ x: p.x + dx, y: p.y + dy, z: p.z + dz }, true);
                b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
                b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            }
        }
        lots.push(bodies.map((b) => b.id));
    }
    return lots;
}
