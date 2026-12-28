import { describe, expect, it } from 'vitest';
import { createHintPlan, decadeLabel, describeMask, hintStageAt, maskAt, splitTitle } from './hints';

const lcg = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const T = 30_000;
const shown = (m: (string | null)[][] | null) => (m ?? []).flat().filter((c) => c !== null && /\p{L}/u.test(c)).length;

describe('stages', () => {
  it('boundaries at 50% and 75%', () => {
    expect([0, 14_999, 15_000, 22_499, 22_500, 30_000].map((e) => hintStageAt(e, T))).toEqual([0, 0, 1, 1, 2, 2]);
  });
  it('decadeLabel', () => {
    expect(decadeLabel(2019)).toBe('2010s');
    expect(decadeLabel(1990)).toBe('1990s');
  });
});

describe('splitTitle', () => {
  it('splits words and keeps punctuation unhideable', () => {
    const w = splitTitle("Don't Stop");
    expect(w).toHaveLength(2);
    expect(w[0]?.find((u) => u.char === "'")?.hideable).toBe(false);
  });
  it('Hindi is split by whole written characters', () => {
    const w = splitTitle('तुम ही हो');
    expect(w.map((x) => x.map((u) => u.char))).toEqual([['तु', 'म'], ['ही'], ['हो']]);
  });
});

describe('maskAt', () => {
  const title = 'Bohemian Rhapsody';
  const plan = createHintPlan(title, lcg(1));
  it('null when hints off', () => expect(maskAt(title, plan, 0, T, false)).toBeNull());
  it('all hidden at stage 0, punctuation and word shape visible', () => {
    const m = maskAt("Don't Stop", createHintPlan("Don't Stop", lcg(2)), 0, T, true);
    expect(m).toEqual([[null, null, null, "'", null], [null, null, null, null]]);
  });
  it('reveals about 20% then 40%, never above half, and never un-reveals', () => {
    const total = 16;
    const a = maskAt(title, plan, 15_000, T, true);
    const b = maskAt(title, plan, 22_500, T, true);
    expect(shown(a)).toBe(Math.round(total * 0.2));
    expect(shown(b)).toBe(Math.round(total * 0.4));
    a?.forEach((w, i) =>
      w.forEach((c, j) => {
        if (c !== null) expect(b?.[i]?.[j]).toBe(c);
      }),
    );
  });
  it('never reveals more than half for any title length or time', () => {
    for (let n = 1; n <= 30; n++) {
      const t = 'x'.repeat(n);
      const p = createHintPlan(t, lcg(n));
      for (let e = 0; e <= T; e += 500) expect(shown(maskAt(t, p, e, T, true))).toBeLessThanOrEqual(Math.floor(n / 2));
    }
  });
  it('3 letters or fewer get no letter hints', () => {
    for (const t of ['Eh', 'Ho', 'Why', 'a b c']) {
      expect(shown(maskAt(t, createHintPlan(t, lcg(3)), 29_000, T, true))).toBe(0);
    }
    expect(shown(maskAt('Four', createHintPlan('Four', lcg(3)), 29_000, T, true))).toBeGreaterThan(0);
  });
  it('Hindi title reveals whole characters only', () => {
    const t = 'तुम ही हो';
    const m = maskAt(t, createHintPlan(t, lcg(4)), 29_000, T, true);
    expect(m?.map((w) => w.length)).toEqual([2, 1, 1]);
    for (const c of m?.flat() ?? []) expect(['तु', 'म', 'ही', 'हो', null]).toContain(c);
    expect(m?.flat().filter((c) => c !== null).length).toBeLessThanOrEqual(2);
  });
  it('plan is deterministic for a seed and a permutation', () => {
    const p1 = createHintPlan(title, lcg(9));
    expect(createHintPlan(title, lcg(9))).toEqual(p1);
    expect([...p1.order].sort((x, y) => x - y)).toEqual(Array.from({ length: 16 }, (_, i) => i));
  });
});

describe('describeMask', () => {
  it('describes word lengths', () => {
    expect(describeMask([[null, null, null], [null, null, null, null], [null, null]])).toBe(
      '3 words: 3, 4 and 2 letters',
    );
    expect(describeMask([[null, null, null, null, null]])).toBe('1 word: 5 letters');
  });
  it('does not count punctuation', () => {
    expect(describeMask([[null, "'", null], [null]])).toBe('2 words: 2 and 1 letters');
  });
});
