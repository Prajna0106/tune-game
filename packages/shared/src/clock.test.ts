import { describe, expect, it } from 'vitest';
import { bestOffset, computeSample, secondsUntil, serverToLocal } from './clock';

const FIVE_MIN = 5 * 60_000;
describe('clock', () => {
  it.each([
    ['fast', FIVE_MIN],
    ['slow', -FIVE_MIN],
  ])('offset is right when the client clock is 5 minutes %s', (_n, skew) => {
    const server = 1_000_000_000_000;
    // local = server + skew; symmetric 40ms round trip
    const sentAt = server - 20 + skew;
    const receivedAt = server + 20 + skew;
    const s = computeSample(sentAt, receivedAt, server);
    expect(s.rtt).toBe(40);
    expect(s.offset).toBe(-skew);
    expect(serverToLocal(server, s.offset)).toBe(server + skew);
  });
  it('bestOffset takes the smallest rtt, 0 when empty', () => {
    expect(bestOffset([])).toBe(0);
    expect(
      bestOffset([
        { offset: 5, rtt: 90 },
        { offset: 7, rtt: 20 },
        { offset: 9, rtt: 50 },
      ]),
    ).toBe(7);
  });
  it('secondsUntil counts on the local clock and goes negative for a late joiner', () => {
    const offset = -FIVE_MIN; // client is 5 min fast
    const startAt = 10_000_000;
    const localNow = startAt + FIVE_MIN - 1_500;
    expect(secondsUntil(startAt, localNow, offset)).toBe(1.5);
    expect(secondsUntil(startAt, localNow + 4_000, offset)).toBe(-2.5);
  });
});
