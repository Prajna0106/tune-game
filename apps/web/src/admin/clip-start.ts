import { CLIP_LENGTH_MS } from '@tune/shared';
import { MS_PER_SECOND } from '../config';
import { CLIP_TOLERANCE_SECONDS, START_DECIMALS } from './config';

export const CLIP_SECONDS = CLIP_LENGTH_MS / MS_PER_SECOND;
const STEPS_PER_SECOND = 10 ** START_DECIMALS;

function shown(seconds: number): number {
  return Math.floor(seconds * STEPS_PER_SECOND) / STEPS_PER_SECOND;
}

/** Why a clip cannot start here, or null. A clip is a full 30 seconds, never a shorter one. */
export function startProblem(start: number, fileSeconds: number | null): string | null {
  if (fileSeconds === null || !Number.isFinite(fileSeconds) || Number.isNaN(start)) return null;
  const left = fileSeconds + CLIP_TOLERANCE_SECONDS;
  if (left < CLIP_SECONDS) {
    return `This file is only ${shown(fileSeconds)} s long. A clip needs a full ${CLIP_SECONDS} s, so upload a longer file.`;
  }
  if (start + CLIP_SECONDS <= left) return null;
  const latest = shown(Math.max(0, fileSeconds - CLIP_SECONDS));
  return `The file ends less than ${CLIP_SECONDS} s after this start. Start at ${latest} s or earlier.`;
}
