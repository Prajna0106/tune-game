import { describe, expect, it } from 'vitest';
import { startProblem } from './clip-start';
import { MESSAGES } from './messages';

describe('startProblem', () => {
  it('needs a full 30 seconds after the start', () => {
    expect(startProblem(10, 40)).toBeNull();
    expect(startProblem(10, 39.95)).toBeNull(); // file lengths are rounded
    expect(startProblem(10.5, 40)).toBe('The file ends less than 30 s after this start. Start at 10 s or earlier.');
    expect(startProblem(500, 40)).toContain('Start at 10 s or earlier');
  });

  it('says so when no start can work', () => {
    expect(startProblem(0, 21.37)).toBe(
      'This file is only 21.3 s long. A clip needs a full 30 s, so upload a longer file.',
    );
  });

  it('the server refusal says the same thing', () => {
    expect(MESSAGES.CLIP_FAILED).toContain('a full 30 s left after the clip start');
  });

  it('says nothing while the length or the start is not known', () => {
    expect(startProblem(500, null)).toBeNull();
    expect(startProblem(500, Number.NaN)).toBeNull();
    expect(startProblem(500, Number.POSITIVE_INFINITY)).toBeNull();
    expect(startProblem(Number.NaN, 40)).toBeNull();
  });
});
