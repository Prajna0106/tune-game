import { describe, expect, it } from 'vitest';
import { votesNeeded } from './votes';

describe('votesNeeded', () => {
  it.each([
    [2, 2],
    [3, 2],
    [4, 3],
    [5, 3],
    [12, 7],
  ])('%i connected players need %i votes', (players, needed) => {
    expect(votesNeeded(players)).toBe(needed);
  });
});
