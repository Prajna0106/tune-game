import type { ClockSample } from './types';

/** offset = serverTime - (sentAt + receivedAt) / 2; rtt = receivedAt - sentAt. */
export function computeSample(_sentAt: number, _receivedAt: number, _serverTime: number): ClockSample {
  throw new Error('not implemented');
}

/** Keep the offset from the sample with the smallest rtt. Returns 0 for no samples. */
export function bestOffset(_samples: ClockSample[]): number {
  throw new Error('not implemented');
}

/** Convert a server epoch time to a local epoch time. */
export function serverToLocal(_serverTime: number, _offset: number): number {
  throw new Error('not implemented');
}

/** Seconds to wait before startAt on the local clock. Negative means startAt has passed (late joiner). */
export function secondsUntil(_startAt: number, _localNow: number, _offset: number): number {
  throw new Error('not implemented');
}
