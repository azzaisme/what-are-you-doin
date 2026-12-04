/**
 * The stats card's words (#105b): the team's run, and a warm line for each player who played, in
 * player order. Never ranked: no "best", no "most", no order by score.
 */

import { describe, expect, it } from 'vitest';

import type { RunSummary } from '../../src/sim/celebration.ts';
import { cardContent, runTime } from '../../src/ui/victory.ts';

const credit = (bucketM: number, pieces: number, nails: number, played = true) => ({ bucketM, pieces, nails, played });

function run(credits: RunSummary['credits']): RunSummary {
    return { ticks: 60 * 845, poured: 7.6, carried: 0, falls: 0, recoveries: 2, stages: 7, credits };
}

describe('the stats card', () => {
    it('the team: time, water, falls, rescues, nails (everyone’s), stages', () => {
        const c = cardContent(run([credit(120, 4, 20), credit(0, 9, 11)]), [], 7);
        expect(c.title).toBe('The flower drank 7.6 L! The valley is yours.');
        expect(Object.fromEntries(c.team.map((t) => [t.label, t.value]))).toEqual({
            Time: '14:05',
            'Water for the flower': '7.6 L',
            Falls: '0',
            'Bucket rescues': '2',
            'Nails driven': '31',
            Stages: '7 of 7'
        });
    });

    it('a line for each player who played, in player order, by name or P-number; never ranked', () => {
        const c = cardContent(
            run([credit(3, 0, 0), credit(0, 0, 0, false), credit(250, 14, 40), credit(0, 0, 0)]),
            ['Robin', undefined, '  '],
            7
        );
        expect(c.credits).toEqual([
            'Robin carried the bucket 3 m.',
            'P3 carried the bucket 250 m, moved 14 pieces of timber and more, drove 40 nails.',
            'P4 was there all the way.'
        ]);
        // (the one who did the most is third, as they play: no ordering by what they did)
        const all = [c.title, ...c.credits, ...c.team.map((t) => t.label)].join(' ').toLowerCase();
        for (const word of ['best', 'most', 'mvp', 'winner', 'top', 'least', 'worst']) expect(all).not.toContain(word);
    });

    it('singular and plural, and under a metre of bucket is not counted as carrying it', () => {
        const c = cardContent(run([credit(0.6, 1, 1)]), [], 7);
        expect(c.credits).toEqual(['P1 moved 1 piece of timber and more, drove 1 nail.']);
    });

    it('a level without water to pour (a goal reached): a plain title', () => {
        const c = cardContent({ ...run([credit(0, 0, 0)]), poured: 0, stages: 1 }, [], 1);
        expect(c.title).toBe('You made it!');
        expect(c.team.find((t) => t.label === 'Stages')!.value).toBe('1 of 1');
    });

    it('a level without journey stages (the yard): no Stages row, rather than "0 of 1"', () => {
        const c = cardContent({ ...run([credit(0, 0, 0)]), stages: 0 }, [], 0);
        expect(c.team.map((t) => t.label)).not.toContain('Stages');
    });

    it('game time as m:ss, and h:mm:ss past an hour', () => {
        expect(runTime(0)).toBe('0:00');
        expect(runTime(60 * 65)).toBe('1:05');
        expect(runTime(60 * 3725)).toBe('1:02:05');
    });
});
