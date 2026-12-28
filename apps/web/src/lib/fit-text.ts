import type { CSSProperties } from 'react';
import type { Mask } from '@tune/shared';
import { MASK_CELL_EM, TITLE_CELL_EM, WORD_GAP_EM } from '../config';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function graphemeCount(word: string): number {
  return Array.from(segmenter.segment(word)).length;
}

/**
 * Widths in em, for FitText.module.css. `--fit-em` is the longest word, which must fit on one line.
 * `--fit-total` is the whole title, which must fit on a few lines.
 */
function fitStyle(words: number[], cellEm: number): CSSProperties {
  const cells = words.reduce((sum, n) => sum + n, 0);
  return {
    '--fit-em': (Math.max(1, ...words) * cellEm).toFixed(2),
    '--fit-total': (Math.max(1, cells) * cellEm + Math.max(0, words.length - 1) * WORD_GAP_EM).toFixed(2),
  } as CSSProperties;
}

export function fitTitle(text: string): CSSProperties {
  return fitStyle(text.split(/\s+/).map(graphemeCount), TITLE_CELL_EM);
}

export function fitMask(mask: Mask): CSSProperties {
  return fitStyle(
    mask.map((word) => word.length),
    MASK_CELL_EM,
  );
}
