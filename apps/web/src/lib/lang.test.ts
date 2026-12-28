import { describe, expect, it } from 'vitest';
import { langOf } from './lang';

describe('langOf', () => {
  it('tags Hindi and Tamil text, leaves Latin alone', () => {
    expect(langOf('तारों की बारिश')).toBe('hi');
    expect(langOf('வணக்கம்')).toBe('ta');
    expect(langOf('Tum Hi Ho')).toBeUndefined();
  });
});
