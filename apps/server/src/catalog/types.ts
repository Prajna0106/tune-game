import type { CatalogEntry, Song } from '@tune/shared';

/** Contract between the catalogue (songs.json or Postgres) and the room code. Reads are in memory. */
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
  /** False once a song is disabled, its rights end or it is gone, even if a running game has it queued. */
  isPlayable(id: string, now: number): boolean;
  packs(now: number): { id: string; count: number }[];
}

/** The same store as the admin API and start-up code see it: whole entries, and a way to change them. */
export interface EditableSongStore extends SongStore {
  /** Every song, including disabled ones and those with no clip. */
  entries(): CatalogEntry[];
  entry(id: string): CatalogEntry | undefined;
  /** Add or replace one song in memory. Players see the change at once. Save it with CatalogRepository first. */
  put(entry: CatalogEntry): void;
}

/** Where the catalogue is kept: songs.json or Postgres. */
export interface CatalogRepository {
  loadAll(): Promise<CatalogEntry[]>;
  /** Fails if the id is taken. */
  insert(entry: CatalogEntry): Promise<void>;
  /** Fails if there is no song with this id. */
  update(entry: CatalogEntry): Promise<void>;
}
