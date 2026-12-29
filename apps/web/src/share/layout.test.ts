import { describe, expect, it } from 'vitest';
import type { RankedPlayer } from '@tune/shared';
import { IMAGE_HEIGHT, IMAGE_WIDTH, fitText, shareLayout, type Measure } from './layout';

/** Every written character is 0.6 of the font size wide. */
const measure: Measure = (text, size) => [...new Intl.Segmenter().segment(text)].length * size * 0.6;
const player = (i: number, over: Partial<RankedPlayer> = {}): RankedPlayer => ({
  playerId: `p${i}`,
  name: `Player ${i}`,
  avatar: i % 12,
  score: 5000 - i * 100,
  rank: i + 1,
  ...over,
});
const players = (n: number) => Array.from({ length: n }, (_, i) => player(i));
const layoutOf = (ranking: RankedPlayer[], songCount = 10) => shareLayout({ ranking, songCount, measureName: measure });

describe('shareLayout', () => {
  it.each([1, 2, 5, 8, 12])('keeps %d players on the label without overlap', (n) => {
    const { rows, label, stripe, tape, reels } = layoutOf(players(n));
    expect(rows).toHaveLength(n);
    rows.forEach((row, i) => {
      const above = i === 0 ? stripe : rows[i - 1]!.box;
      expect(row.box.y).toBeGreaterThanOrEqual(above.y + above.height);
      expect(row.box.y + row.box.height).toBeLessThanOrEqual(label.y + label.height);
      expect(row.avatarX - row.avatarSize / 2).toBeGreaterThan(row.rankX);
      expect(row.nameX + measure(row.name.text, row.name.size)).toBeLessThan(row.scoreRight - measure(row.score, row.textSize));
    });
    expect(tape.x + tape.width).toBeLessThan(IMAGE_WIDTH);
    expect(reels.y + reels.height).toBeLessThanOrEqual(tape.y + tape.height);
    expect(tape.y + tape.height).toBeLessThan(IMAGE_HEIGHT);
  });

  it('keeps text readable with 12 players', () => {
    expect(layoutOf(players(12)).rows[0]!.textSize).toBeGreaterThanOrEqual(36);
  });

  it('draws at most 12 players', () => {
    expect(layoutOf(players(15)).rows).toHaveLength(12);
  });

  it('gives ties the same rank and the same highlight', () => {
    const { rows } = layoutOf([player(0, { rank: 1 }), player(1, { rank: 1 }), player(2, { rank: 3 })]);
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3]);
    expect(rows.map((r) => r.winner)).toEqual([true, true, false]);
  });

  it('rules the label under the last player too', () => {
    const { lines, label } = layoutOf(players(2));
    expect(lines.length).toBeGreaterThan(2);
    expect(Math.max(...lines)).toBeLessThan(label.y + label.height);
  });

  it('counts songs', () => {
    expect(layoutOf(players(2), 1).songs).toBe('1 song');
    expect(layoutOf(players(2), 20).songs).toBe('20 songs');
  });
});

describe('fitText', () => {
  const size = { max: 50, min: 30 };
  it('leaves short text alone', () => expect(fitText('Asha', 500, size, measure)).toEqual({ text: 'Asha', size: 50 }));

  it('makes long text smaller before cutting it', () => {
    const name = 'WWWWWWWWWWWWWWWW';
    const fitted = fitText(name, 400, size, measure);
    expect(fitted.text).toBe(name);
    expect(fitted.size).toBeLessThan(50);
    expect(measure(fitted.text, fitted.size)).toBeLessThanOrEqual(400);
  });

  it('cuts Hindi between whole characters, vowel signs included', () => {
    const fitted = fitText('की'.repeat(16), 200, size, measure);
    expect(fitted.size).toBe(30);
    expect(fitted.text).toMatch(/^(की)+…$/);
    expect(measure(fitted.text, fitted.size)).toBeLessThanOrEqual(200);
  });
});
