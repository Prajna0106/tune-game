import { CatalogEntrySchema, type CatalogEntry } from '@tune/shared';
import type pg from 'pg';
import type { CatalogRepository } from './types';

const COLUMNS = [
  'id',
  'title',
  'aliases',
  'artists',
  'language',
  'year',
  'packs',
  'source',
  'clip_start',
  'clip_key',
  'artwork_url',
  'youtube_id',
  'disabled',
  'rights_holder',
  'rights_reference',
  'rights_expires_on',
] as const;
type SongRow = Record<(typeof COLUMNS)[number], unknown>;

const INSERT_SQL = `INSERT INTO songs (${COLUMNS.join(', ')})
  VALUES (${COLUMNS.map((_, i) => `$${i + 1}`).join(', ')})
  ON CONFLICT (id) DO NOTHING`;
// $1 is the id, used only in WHERE.
const UPDATE_SQL = `UPDATE songs
  SET ${COLUMNS.map((c, i) => `${c} = $${i + 1}`).slice(1).join(', ')}
  WHERE id = $1`;

/** Same order as COLUMNS. */
function toParams(e: CatalogEntry): unknown[] {
  return [
    e.id,
    e.title,
    e.aliases,
    e.artists,
    e.language,
    e.year,
    e.packs,
    e.source,
    e.clipStart,
    e.clipKey ?? null,
    e.artworkUrl ?? null,
    e.youtubeId ?? null,
    e.disabled ?? false,
    e.rights.holder,
    e.rights.reference,
    e.rights.expiresOn ?? null,
  ];
}

function fromRow(row: SongRow): unknown {
  return {
    id: row.id,
    title: row.title,
    aliases: row.aliases,
    artists: row.artists,
    language: row.language,
    year: row.year,
    packs: row.packs,
    source: row.source,
    clipStart: row.clip_start,
    ...(row.clip_key === null ? {} : { clipKey: row.clip_key }),
    artworkUrl: row.artwork_url,
    youtubeId: row.youtube_id,
    disabled: row.disabled,
    rights: {
      holder: row.rights_holder,
      reference: row.rights_reference,
      ...(row.rights_expires_on === null ? {} : { expiresOn: row.rights_expires_on }),
    },
  };
}

export type PostgresCatalogRepository = CatalogRepository & {
  /** False, and no change, when a song with this id is already there. */
  insertIfMissing(entry: CatalogEntry): Promise<boolean>;
};

export function createPostgresCatalogRepository(
  pool: pg.Pool,
  warn: (message: string) => void = (m) => console.warn(m),
): PostgresCatalogRepository {
  const insertIfMissing = async (entry: CatalogEntry): Promise<boolean> =>
    (await pool.query(INSERT_SQL, toParams(entry))).rowCount === 1;

  return {
    insertIfMissing,
    async loadAll() {
      const { rows } = await pool.query<SongRow>(`SELECT ${COLUMNS.join(', ')} FROM songs ORDER BY position`);
      return rows.flatMap((row) => {
        const parsed = CatalogEntrySchema.safeParse(fromRow(row));
        if (parsed.success) return [parsed.data];
        // One bad row must not take the server down.
        const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
        warn(`catalogue: song ${String(row.id)} is not valid (${fields}) and was skipped`);
        return [];
      });
    },
    async insert(entry) {
      if (!(await insertIfMissing(entry))) throw new Error(`Song ${entry.id} already exists`);
    },
    async update(entry) {
      const { rowCount } = await pool.query(UPDATE_SQL, toParams(entry));
      if (rowCount !== 1) throw new Error(`Song ${entry.id} does not exist`);
    },
  };
}
