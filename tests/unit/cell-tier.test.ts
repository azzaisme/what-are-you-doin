import { describe, expect, it } from 'vitest';

import type { VoxelAsset } from '../../src/assets/asset.ts';
import { assetTier, tierCellCm } from '../../src/assets/cell-tier.ts';
import { createLabEntities } from '../../src/sim/lab-entities.ts';
import { GRID_SIZE, clampLatticeCm } from '../../src/voxels/grid.ts';
import { copyPose } from '../../src/voxels/math.ts';
import { box, solid } from '../../src/voxels/volumes.ts';
import { STATE_STRIDE } from '../../src/workers/protocol.ts';
import { VoxelService } from '../../src/workers/voxel-service.ts';

const entities = createLabEntities().entities;
const byName = (n: string) => entities.find((e) => e.name === n)!;

/** A one-box asset of these full sides (m), for the size rule itself. */
function boxAsset(x: number, y: number, z: number): VoxelAsset {
    return {
        schema: 1,
        name: `box-${x}x${y}x${z}`,
        parts: [{ name: 'box', volume: box(x / 2, y / 2, z / 2, solid(1)), priority: 1, refColor: 0 }],
        animChannels: 0,
        evaluate(root, _anim, out) {
            copyPose(root, out[0]);
        }
    };
}

describe('per-item cell sizes', () => {
    it('small things are fine, big things coarse, the rest on the base grid', () => {
        expect(assetTier(byName('bucket').asset)).toBe('fine');
        expect(assetTier(byName('dummy-head').asset)).toBe('fine');
        expect(assetTier(byName('ute').asset)).toBe('coarse');
        for (const n of ['beaver', 'plank', 'log', 'cube', 'sphere', 'beam-0', 'dummy-body'])
            expect(assetTier(byName(n).asset), n).toBe('base');
    });

    it('the size rule at each threshold: just under and just over (#108)', () => {
        const tier = (x: number, y: number, z: number) => assetTier(boxAsset(x, y, z));
        // fine: longest side at most 0.6 m ...
        expect(tier(0.2, 0.2, 0.58)).toBe('fine');
        expect(tier(0.2, 0.2, 0.62)).toBe('base');
        // ... and at most 80,000 1 cm cells in its box
        expect(tier(0.4, 0.4, 0.49)).toBe('fine'); // 78,400
        expect(tier(0.4, 0.4, 0.51)).toBe('base'); // 81,600
        // coarse: longest side at least 3 m ...
        expect(tier(1.2, 1.2, 2.95)).toBe('base');
        expect(tier(1.2, 1.2, 3.05)).toBe('coarse');
        // ... and shortest side at least 1 m
        expect(tier(0.95, 1.2, 4)).toBe('base');
        expect(tier(1.05, 1.2, 4)).toBe('coarse');
    });

    it('every asset in the game, by name: its lattice (#108: retune only with a measurement)', () => {
        // Retuned 2026-11-26 against every asset the game has (#108). No threshold moved:
        // - dummy-body is the only asset near a boundary: its box holds 85,680 1 cm cells against the
        //   80,000 budget, so it stays on the base lattice and the ragdoll's head and limbs give way
        //   to it at the joints (#107);
        // - the long plank (3.8 m), the beams (3.2 m) and the windsock (0.99 m) are base: longer than
        //   the fine limit (0.6 m) and too thin to be coarse (shortest side under 1 m);
        // - the axe, the sawmill, the stand markers, the road barrier, the closure sign and the goose
        //   pin their tier (cellTier) on purpose; your first-person limbs pin fine;
        // - the dolly (0.54 x 0.60 x 0.64 m) is base: its longest side is over the fine limit;
        // - the falling crown (3 x 3 x 4.5 m) is coarse, like the ute;
        // - the River Lab's 0.4 m stress cubes are fine (64,000 cells), its 0.5 m crate base.
        const want: Record<string, string> = {
            beaver: 'base',
            bucket: 'fine',
            ute: 'coarse',
            plank: 'base',
            log: 'base',
            cube: 'base',
            sphere: 'base',
            'stress-plank': 'base',
            'stress-cube': 'fine',
            'stress-log': 'base',
            'dummy-body': 'base',
            'dummy-head': 'fine',
            'dummy-armL': 'fine',
            'dummy-armR': 'fine',
            'dummy-legL': 'fine',
            'dummy-legR': 'fine',
            'dummy-tail': 'fine',
            'extra-plank': 'base',
            'held-plank': 'base',
            'long-plank': 'base',
            skid: 'base',
            beam: 'base',
            windsock: 'base',
            'stand-marker': 'base',
            crown: 'coarse',
            'short-log': 'base',
            axe: 'base',
            sawmill: 'base',
            barrier: 'base',
            'closure-sign': 'base',
            goose: 'base',
            dolly: 'base',
            'beaver-first-person': 'fine'
        };
        const seen = new Set<string>();
        for (const e of entities) {
            if (e.asset.parts.length === 0) continue;
            // stress bodies cycle plank, 0.4 m cube, log; the rest are named by kind
            const kind = e.name.startsWith('stress-')
                ? `stress-${['plank', 'cube', 'log'][(e.id - 100) % 3]}`
                : e.asset.name.replace(/-\d+$/, '');
            expect(want[kind], `${e.name} (${e.asset.name}) has no expected tier: add it here`).toBeDefined();
            expect(assetTier(e.asset), e.name).toBe(want[kind]);
            seen.add(kind);
        }
        expect([...seen].sort()).toEqual(Object.keys(want).sort());
    });

    it('lattice sizes: fine 1 cm, coarse twice the base up to 20 cm, far lattices up to 80 cm', () => {
        expect(tierCellCm('fine', 5)).toBe(1);
        expect(tierCellCm('base', 5)).toBe(5);
        expect(tierCellCm('coarse', 5)).toBe(10);
        expect(tierCellCm('coarse', 10)).toBe(20);
        expect(clampLatticeCm(1)).toBe(1);
        expect(clampLatticeCm(0.2)).toBe(1);
        expect(clampLatticeCm(40)).toBe(40);
        expect(clampLatticeCm(200)).toBe(80);
    });

    it('a lattice service draws only its own objects, and nothing beyond its reach', () => {
        const drawable = entities.filter((e) => e.asset.parts.length > 0);
        const bucket = byName('bucket');
        const svc = new VoxelService(new Set([bucket.id]));
        svc.build(1, 'yard', undefined, false);
        const states = new Float64Array(drawable.length * STATE_STRIDE);
        drawable.forEach((e, n) => {
            const o = n * STATE_STRIDE;
            states[o] = 1;
            states[o + 1] = n * 3; // spread out, all visible
            states[o + 7] = 1;
        });
        const r = svc.frame(1, 0, 'coverage50', false, states);
        expect(r.stats.objects).toBe(1);
        expect(r.stats.particles).toBe(0);
        expect(svc.world.dynamicCellCount()).toBeGreaterThan(0);
        // every vertex on this service's lattice
        expect(svc.verifyGrid().misaligned).toBe(0);
        // moved far beyond the lattice's chunk range: cleared, not a crash
        const n = drawable.indexOf(bucket);
        states[n * STATE_STRIDE + 1] = 1e6 * GRID_SIZE;
        const r2 = svc.frame(2, 0.05, 'coverage50', false, states);
        expect(r2.stats.objects).toBe(0);
        expect(svc.world.dynamicCellCount()).toBe(0);
    }, 60_000);
});
