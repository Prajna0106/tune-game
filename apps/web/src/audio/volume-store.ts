import type { KeyValueStore } from './context-types';

export type Volumes = { music: number; sfx: number; muted: boolean };

export const VOLUME_STORAGE_KEY = 'tune.audio.volumes';
export const DEFAULT_MUSIC_VOLUME = 0.8;
export const DEFAULT_SFX_VOLUME = 0.6;

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function loadVolumes(store: KeyValueStore | null): Volumes {
  const fallback: Volumes = { music: DEFAULT_MUSIC_VOLUME, sfx: DEFAULT_SFX_VOLUME, muted: false };
  if (!store) return fallback;
  try {
    const raw = store.getItem(VOLUME_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return fallback;
    return {
      music: typeof parsed.music === 'number' ? clamp01(parsed.music) : fallback.music,
      sfx: typeof parsed.sfx === 'number' ? clamp01(parsed.sfx) : fallback.sfx,
      muted: parsed.muted === true,
    };
  } catch {
    return fallback;
  }
}

export function saveVolumes(store: KeyValueStore | null, v: Volumes): void {
  if (!store) return;
  try {
    store.setItem(VOLUME_STORAGE_KEY, JSON.stringify(v));
  } catch {
    // Private mode or quota: the setting just is not remembered.
  }
}

export function defaultStore(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
