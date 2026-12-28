import type { RankedPlayer } from './types';

export type GuessScoreInput = {
  timeLeftMs: number;
  totalTimeMs: number;
  /** First correct guess of this song in the room */
  isFirst: boolean;
  /** Includes this song */
  correctInARow: number;
};

/** base = max(100, round(500 * timeLeft / total)); + 50 if first; + 25 * min(4, correctInARow - 1). */
export function scoreGuess(_input: GuessScoreInput): number {
  throw new Error('not implemented');
}

/** DJ earns half the average of all other connected players' points this song (misses count 0). Rounded. */
export function scoreDj(_otherPlayersPoints: number[]): number {
  throw new Error('not implemented');
}

/** Rank by score descending; ties share the same rank (1, 1, 3). Stable by input order. */
export function rankPlayers<T extends { id: string; score: number }>(
  _players: T[],
): (T & { rank: number })[] {
  throw new Error('not implemented');
}

export type { RankedPlayer };
