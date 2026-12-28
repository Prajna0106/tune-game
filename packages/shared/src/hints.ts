import type { HintPlan, Mask } from './types';

/** Split a title into words of written characters (grapheme clusters). Punctuation is its own unit, always shown. */
export function splitTitle(_title: string): { char: string; hideable: boolean }[][] {
  throw new Error('not implemented');
}

/** Decade label such as "2010s". */
export function decadeLabel(_year: number): string {
  throw new Error('not implemented');
}

/** 0 before 50% of time used, 1 from 50%, 2 from 75%. */
export function hintStageAt(_elapsedMs: number, _totalMs: number): 0 | 1 | 2 {
  throw new Error('not implemented');
}

/** Decide the reveal order once per round. `random` returns [0, 1). */
export function createHintPlan(_title: string, _random: () => number): HintPlan {
  throw new Error('not implemented');
}

/** Mask at a moment in the round. null when hints are off. Never reveals more than half of the letters,
 *  and a letter once shown stays shown at later stages. Titles with 3 letters or fewer get no letter hints. */
export function maskAt(
  _title: string,
  _plan: HintPlan,
  _elapsedMs: number,
  _totalMs: number,
  _hintsOn: boolean,
): Mask | null {
  throw new Error('not implemented');
}

/** Text version for screen readers, e.g. "3 words: 3, 4 and 2 letters". */
export function describeMask(_mask: Mask): string {
  throw new Error('not implemented');
}
