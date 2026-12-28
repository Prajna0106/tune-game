import type { ClockSample } from './types';

/** offset = serverTime - (sentAt + receivedAt) / 2; rtt = receivedAt - sentAt. */
export function computeSample(sentAt: number, receivedAt: number, serverTime: number): ClockSample {
  return { offset: serverTime - (sentAt + receivedAt) / 2, rtt: receivedAt - sentAt };
}

/** Keep the offset from the sample with the smallest rtt. Returns 0 for no samples. */
export function bestOffset(samples: ClockSample[]): number {
  let best: ClockSample | undefined;
  for (const s of samples) {
    if (!best || s.rtt < best.rtt) best = s;
  }
  return best ? best.offset : 0;
}

/** Convert a server epoch time to a local epoch time. */
export function serverToLocal(serverTime: number, offset: number): number {
  return serverTime - offset;
}

/** Seconds to wait before startAt on the local clock. Negative means startAt has passed (late joiner). */
export function secondsUntil(startAt: number, localNow: number, offset: number): number {
  return (serverToLocal(startAt, offset) - localNow) / 1000;
}
