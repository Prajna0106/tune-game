import type { Song } from '@tune/shared';

/** Contract between the catalogue (milestone 0 to 3: songs.json) and the room code. */
export interface SongStore {
  /** Songs that can be played at `now`: not disabled, `rights.expiresOn` not passed. Empty `packs` = all. */
  count(packs: readonly string[], now: number, excludeIds?: ReadonlySet<string>): number;
  /** Pick `count` distinct songs. `random` returns [0, 1). Returns fewer if there are not enough. */
  pick(
    packs: readonly string[],
    count: number,
    now: number,
    excludeIds: ReadonlySet<string>,
    random: () => number,
  ): Song[];
  get(id: string): Song | undefined;
  packs(now: number): { id: string; count: number }[];
}
