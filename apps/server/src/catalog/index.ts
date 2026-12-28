import { readFileSync } from 'node:fs';
import { CatalogFileSchema, type CatalogEntry, type Song } from '@tune/shared';
import type { SongStore } from './types';

export type { SongStore } from './types';

/** Local calendar-free rule: rights end at the start of `expiresOn` (UTC). On or before `now` means expired. */
function isExpired(expiresOn: string | undefined, now: number): boolean {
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

function loadCatalog(catalogPath: string): { entry: CatalogEntry; clipKey: string }[] {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(catalogPath, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read catalogue ${catalogPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  const parsed = CatalogFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Catalogue ${catalogPath} is malformed: ${issues.join('; ')}`);
  }
  const ids = new Set<string>();
  const out: { entry: CatalogEntry; clipKey: string }[] = [];
  for (const entry of parsed.data) {
    if (ids.has(entry.id)) throw new Error(`Catalogue ${catalogPath} is malformed: duplicate id ${entry.id}`);
    ids.add(entry.id);
    if (entry.disabled === true || !entry.clipKey) continue;
    out.push({ entry, clipKey: entry.clipKey });
  }
  return out;
}

/** Loads and validates catalog/songs.json once. Hides disabled songs, songs with no clip and songs whose rights have expired. */
export function createSongStore(opts: { catalogPath: string }): SongStore {
  const all = loadCatalog(opts.catalogPath).map(({ entry, clipKey }) => toSong(entry, clipKey));
  const byId = new Map(all.map((s) => [s.id, s]));

  const playable = (now: number): Song[] => all.filter((s) => !isExpired(s.rights.expiresOn, now));
  const inPacks = (songs: Song[], packs: readonly string[]): Song[] =>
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
    packs(now) {
      const counts = new Map<string, number>();
      for (const s of playable(now)) for (const p of new Set(s.packs)) counts.set(p, (counts.get(p) ?? 0) + 1);
      return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => a.id.localeCompare(b.id));
    },
  };
}
