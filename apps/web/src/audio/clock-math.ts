import { bestOffset, computeSample, secondsUntil } from '@tune/shared';
import type { ClockSample } from '@tune/shared';

/**
 * Thin adapter over the shared clock functions so the audio engine has one place
 * that touches them. offset = serverTime - (sentAt + receivedAt) / 2.
 */
export function sampleFromPing(sentAt: number, receivedAt: number, serverTime: number): ClockSample {
  return computeSample(sentAt, receivedAt, serverTime);
}

/** Offset of the sample with the smallest round trip. */
export function pickBestOffset(samples: ClockSample[]): number {
  return bestOffset(samples);
}

/** Seconds from now until a server time. Negative means it has already passed. */
export function delayUntil(startAt: number, localNow: number, offset: number): number {
  return secondsUntil(startAt, localNow, offset);
}
