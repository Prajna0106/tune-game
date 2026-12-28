import {
  DJ_SCORE_SHARE,
  SCORE_BASE_MAX,
  SCORE_BASE_MIN,
  SCORE_FIRST_BONUS,
  SCORE_STREAK_CAP,
  SCORE_STREAK_STEP,
} from './constants';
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
export function scoreGuess(input: GuessScoreInput): number {
  const { timeLeftMs, totalTimeMs, isFirst, correctInARow } = input;
  const share = totalTimeMs > 0 ? Math.min(1, Math.max(0, timeLeftMs / totalTimeMs)) : 0;
  const base = Math.max(SCORE_BASE_MIN, Math.round(SCORE_BASE_MAX * share));
  const first = isFirst ? SCORE_FIRST_BONUS : 0;
  const streak = SCORE_STREAK_STEP * Math.min(SCORE_STREAK_CAP, Math.max(0, correctInARow - 1));
  return base + first + streak;
}

/** DJ earns half the average of all other connected players' points this song (misses count 0). Rounded. */
export function scoreDj(otherPlayersPoints: number[]): number {
  if (otherPlayersPoints.length === 0) return 0;
  const sum = otherPlayersPoints.reduce((a, b) => a + b, 0);
  return Math.round((sum / otherPlayersPoints.length) * DJ_SCORE_SHARE);
}

/** Rank by score descending; ties share the same rank (1, 1, 3). Stable by input order. */
export function rankPlayers<T extends { id: string; score: number }>(
  players: T[],
): (T & { rank: number })[] {
  const sorted = players
    .map((p, index) => ({ p, index }))
    .sort((a, b) => b.p.score - a.p.score || a.index - b.index);
  const out: (T & { rank: number })[] = [];
  sorted.forEach(({ p }, i) => {
    const prev = out[i - 1];
    const rank = prev && prev.score === p.score ? prev.rank : i + 1;
    out.push({ ...p, rank });
  });
  return out;
}

export type { RankedPlayer };
