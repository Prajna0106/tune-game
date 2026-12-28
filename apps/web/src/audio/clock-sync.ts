import { CLOCK_PING_COUNT, CLOCK_PING_GAP_MS } from '@tune/shared';
import type { ClockSample } from '@tune/shared';
import { pickBestOffset, sampleFromPing } from './clock-math';
import type { PingFn } from './types';

export const PING_TIMEOUT_MS = 2_000;

export type ClockSyncDeps = {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  pingTimeoutMs: number;
};

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('clock ping timed out')), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error('clock ping failed'));
      },
    );
  });
}

/** Sends CLOCK_PING_COUNT pings and returns the best offset. Throws if every ping failed. */
export async function measureOffset(ping: PingFn, deps: ClockSyncDeps): Promise<number> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < CLOCK_PING_COUNT; i += 1) {
    const sentAt = deps.now();
    try {
      const serverTime = await withTimeout(ping(sentAt), deps.pingTimeoutMs);
      samples.push(sampleFromPing(sentAt, deps.now(), serverTime));
    } catch {
      // A lost ping just means one fewer sample.
    }
    if (i < CLOCK_PING_COUNT - 1) await deps.sleep(CLOCK_PING_GAP_MS);
  }
  if (samples.length === 0) throw new Error('clock sync failed: no ping was answered');
  return pickBestOffset(samples);
}
