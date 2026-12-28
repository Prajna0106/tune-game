import { MS_PER_SECOND } from '../config';

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / MS_PER_SECOND));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function secondsLeft(ms: number): number {
  return Math.max(0, Math.ceil(ms / MS_PER_SECOND));
}
