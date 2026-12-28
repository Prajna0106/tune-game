import type { CatalogEntry, Song } from '@tune/shared';
import { loadCatalogFile } from './json-repository';
import type { EditableSongStore } from './types';

export type { CatalogRepository, EditableSongStore, SongStore } from './types';

/** Local calendar-free rule: rights end at the start of `expiresOn` (UTC). On or before `now` means expired. */
export function isExpired(expiresOn: string | undefined, now: number): boolean {
  if (expiresOn === undefined) return false;
  const end = Date.parse(expiresOn);
  if (Number.isNaN(end)) return true; // an unreadable date is treated as expired, so we fail closed
  return end <= now;
}

function toSong(entry: CatalogEntry, clipKey: string): Song {
  // `source` and file paths are deliberately left out.
  const song: Song = {
    id: entry.id,
    title: entry.title,
    aliases: [...entry.aliases],
    artists: [...entry.artists],
    language: entry.language,
    year: entry.year,
    packs: [...entry.packs],
    clipKey,
    rights: { ...entry.rights },
  };
  if (entry.artworkUrl) song.artworkUrl = entry.artworkUrl;
  if (entry.youtubeId) song.youtubeId = entry.youtubeId;
  return song;
}

/**
 * Keeps the catalogue in memory. Hides disabled songs, songs with no clip and songs whose rights have expired.
 * With `catalogPath` it reads songs.json once.
 */
export function createSongStore(opts: { catalogPath: string } | { entries: CatalogEntry[] }): EditableSongStore {
  const entries = new Map(
    ('entries' in opts ? opts.entries : loadCatalogFile(opts.catalogPath)).map((e) => [e.id, e]),
  );
  let all: Song[] = [];
  let byId = new Map<string, Song>();
  /** What players can get, kept from `from` until the next song's rights end. The lobby asks for it on every change. */
  let current: { from: number; until: number; songs: Song[]; packs: { id: string; count: number }[] } | null = null;
  const refresh = (): void => {
    all = [...entries.values()].flatMap((e) => (e.disabled !== true && e.clipKey ? [toSong(e, e.clipKey)] : []));
    byId = new Map(all.map((s) => [s.id, s]));
    current = null;
  };
  refresh();

  const at = (now: number): NonNullable<typeof current> => {
    if (current && now >= current.from && now < current.until) return current;
    const songs = all.filter((s) => !isExpired(s.rights.expiresOn, now));
    const counts = new Map<string, number>();
    let until = Infinity;
    for (const s of songs) {
      if (s.rights.expiresOn !== undefined) until = Math.min(until, Date.parse(s.rights.expiresOn));
      for (const p of new Set(s.packs)) counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    const packs = [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => a.id.localeCompare(b.id));
    current = { from: now, until, songs, packs };
    return current;
  };
  const playable = (now: number): readonly Song[] => at(now).songs;
  const inPacks = (songs: readonly Song[], packs: readonly string[]): readonly Song[] =>
    packs.length === 0 ? songs : songs.filter((s) => s.packs.some((p) => packs.includes(p)));

  return {
    count(packs, now, excludeIds) {
      return inPacks(playable(now), packs).filter((s) => !excludeIds?.has(s.id)).length;
    },
    pick(packs, count, now, excludeIds, random) {
      const pool = inPacks(playable(now), packs).filter((s) => !excludeIds.has(s.id));
      // Fisher-Yates, stopping once enough songs are placed.
      const take = Math.max(0, Math.min(count, pool.length));
      for (let i = 0; i < take; i += 1) {
        const j = i + Math.min(pool.length - i - 1, Math.floor(random() * (pool.length - i)));
        const a = pool[i];
        const b = pool[j];
        if (a === undefined || b === undefined) continue;
        pool[i] = b;
        pool[j] = a;
      }
      return pool.slice(0, take);
    },
    get(id) {
      return byId.get(id);
    },
    isPlayable(id, now) {
      const song = byId.get(id);
      return song !== undefined && !isExpired(song.rights.expiresOn, now);
    },
    entries() {
      return [...entries.values()];
    },
    entry(id) {
      return entries.get(id);
    },
    put(entry) {
      entries.set(entry.id, entry);
      refresh();
    },
    packs(now) {
      return at(now).packs.map((p) => ({ ...p }));
    },
  };
}
