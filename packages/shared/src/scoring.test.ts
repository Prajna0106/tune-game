import { describe, expect, it } from 'vitest';
import { rankPlayers, scoreDj, scoreGuess } from './scoring';

const T = 30_000;
describe('scoreGuess', () => {
  it.each([
    [30_000, true, 1, 550],
    [24_000, true, 3, 500],
    [15_000, false, 1, 250],
    [3_000, false, 1, 100],
    [15_000, false, 8, 350],
  ])('time left %i first %s streak %i = %i', (timeLeftMs, isFirst, correctInARow, expected) => {
    expect(scoreGuess({ timeLeftMs, totalTimeMs: T, isFirst, correctInARow })).toBe(expected);
  });
  it('never goes below 100 base, even at 0 left', () => {
    expect(scoreGuess({ timeLeftMs: 0, totalTimeMs: T, isFirst: false, correctInARow: 1 })).toBe(100);
  });
});

describe('scoreDj', () => {
  it('400, 200, 0 gives 100', () => expect(scoreDj([400, 200, 0])).toBe(100));
  it('no other players gives 0', () => expect(scoreDj([])).toBe(0));
  it('rounds', () => expect(scoreDj([101, 0])).toBe(25));
});

describe('rankPlayers', () => {
  it('ties share rank (1,1,3) and order is stable', () => {
    const r = rankPlayers([
      { id: 'a', score: 100 },
      { id: 'b', score: 300 },
      { id: 'c', score: 300 },
    ]);
    expect(r.map((p) => [p.id, p.rank])).toEqual([
      ['b', 1],
      ['c', 1],
      ['a', 3],
    ]);
  });
  it('empty list', () => expect(rankPlayers([])).toEqual([]));
});
