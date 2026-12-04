import { describe, expect, it } from 'vitest';

import { benchText } from '../../src/debug/bench.ts';

describe('?bench tour (#109)', () => {
    it('prints one row a spot, with every measured column', () => {
        const text = benchText(
            [
                {
                    spot: 'start',
                    drawCalls: 1099,
                    frameMsAvg: 16.04,
                    frameMsP95: 19.1,
                    uploadMsAvg: 0.42,
                    uploadMsMax: 3.1,
                    triangles: 1314474,
                    nearTiles: 57,
                    settleS: 12.5
                }
            ],
            'The Valley, a GPU, 1280x720, low, 10 cm'
        );
        const lines = text.split('\n');
        expect(lines[0]).toBe('The Valley, a GPU, 1280x720, low, 10 cm');
        expect(lines[1]).toContain('draw calls');
        expect(lines[2]).toBe('start | 1099 | 16.0 | 19.1 | 0.4 | 3.1 | 1314474 | 57 | 12.5');
        expect(lines.length).toBe(3);
    });
});
