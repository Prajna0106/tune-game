import { describe, expect, it } from 'vitest';
import { maskProfanity } from './profanity';

describe('maskProfanity', () => {
  it.each([
    ['what the fuck', 'what the ****'],
    ['SHIT!', '*****'],
    ['sh1t happens', '**** happens'],
    ['tu chutiya hai', 'tu ******* hai'],
  ])('masks "%s"', (input, output) => {
    expect(maskProfanity(input)).toBe(output);
  });
  it('masks Devanagari words including vowel signs', () => {
    expect(maskProfanity('वह हरामी है')).toMatch(/^वह \*+ है$/u);
  });
  it.each(['Scunthorpe', 'Assam', 'tum hi ho', 'तुम ही हो', 'Summer of 69', 'classic!', 'hello @ all $5'])(
    'leaves "%s" alone',
    (text) => {
      expect(maskProfanity(text)).toBe(text);
    },
  );
});
