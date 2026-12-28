import {
  HINT_LETTER_FRACTIONS,
  HINT_MAX_REVEALED_FRACTION,
  HINT_MIN_TITLE_LETTERS,
  HINT_STAGE_FRACTIONS,
} from './constants';
import type { HintPlan, Mask } from './types';

type Unit = { char: string; hideable: boolean };

const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

function graphemes(text: string): string[] {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

/** Split a title into words of written characters (grapheme clusters). Punctuation is its own unit, always shown. */
export function splitTitle(title: string): Unit[][] {
  const words: Unit[][] = [];
  let current: Unit[] = [];
  for (const g of graphemes(title)) {
    if (/^\s+$/u.test(g)) {
      if (current.length > 0) words.push(current);
      current = [];
    } else {
      current.push({ char: g, hideable: LETTER_OR_NUMBER.test(g) });
    }
  }
  if (current.length > 0) words.push(current);
  return words;
}

/** Decade label such as "2010s". */
export function decadeLabel(year: number): string {
  return `${Math.floor(year / 10) * 10}s`;
}

/** 0 before 50% of time used, 1 from 50%, 2 from 75%. */
export function hintStageAt(elapsedMs: number, totalMs: number): 0 | 1 | 2 {
  if (totalMs <= 0) return 0;
  const used = elapsedMs / totalMs;
  const [first, second] = HINT_STAGE_FRACTIONS;
  if (used >= second) return 2;
  if (used >= first) return 1;
  return 0;
}

function hideableCount(title: string): number {
  return splitTitle(title).reduce((n, w) => n + w.filter((u) => u.hideable).length, 0);
}

/** Decide the reveal order once per round. `random` returns [0, 1).
 *  `order` is a shuffle of 0..n-1, where n counts the hideable characters of the title in reading order. */
export function createHintPlan(title: string, random: () => number): HintPlan {
  const order = Array.from({ length: hideableCount(title) }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [order[i], order[j]] = [order[j] as number, order[i] as number];
  }
  return { order };
}

/** Mask at a moment in the round. null when hints are off. Never reveals more than half of the letters,
 *  and a letter once shown stays shown at later stages. Titles with 3 letters or fewer get no letter hints. */
export function maskAt(
  title: string,
  plan: HintPlan,
  elapsedMs: number,
  totalMs: number,
  hintsOn: boolean,
): Mask | null {
  if (!hintsOn) return null;
  const words = splitTitle(title);
  const total = hideableCount(title);
  const stage = hintStageAt(elapsedMs, totalMs);
  let reveal = 0;
  if (stage > 0 && total >= HINT_MIN_TITLE_LETTERS) {
    const wanted = Math.round(total * (HINT_LETTER_FRACTIONS[stage - 1] ?? 0));
    reveal = Math.min(wanted, Math.floor(total * HINT_MAX_REVEALED_FRACTION));
  }
  const shown = new Set(plan.order.slice(0, reveal));
  let index = 0;
  return words.map((word) =>
    word.map((u) => {
      if (!u.hideable) return u.char;
      const i = index++;
      return shown.has(i) ? u.char : null;
    }),
  );
}

/** Text version for screen readers, e.g. "3 words: 3, 4 and 2 letters". */
export function describeMask(mask: Mask): string {
  const counts = mask.map((w) => w.filter((c) => c === null || LETTER_OR_NUMBER.test(c)).length);
  const unit = counts.length === 1 ? 'word' : 'words';
  if (counts.length === 1) return `1 word: ${counts[0]} ${counts[0] === 1 ? 'letter' : 'letters'}`;
  if (counts.length === 0) return '0 words';
  const head = counts.slice(0, -1).join(', ');
  return `${counts.length} ${unit}: ${head} and ${counts[counts.length - 1]} letters`;
}
