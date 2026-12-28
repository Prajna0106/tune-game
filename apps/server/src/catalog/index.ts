import type { SongStore } from './types';

export type { SongStore } from './types';

/** Implemented by the songs agent. Loads and validates catalog/songs.json, hides disabled and expired songs. */
export function createSongStore(_opts: { catalogPath: string }): SongStore {
  throw new Error('not implemented');
}
