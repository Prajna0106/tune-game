import pg from 'pg';

const CONNECT_TIMEOUT_MS = 10_000;
/** Any fixed number. Servers and scripts that migrate the same database at once wait for each other. */
const MIGRATION_LOCK_ID = 7_283_001;

/** Applied in order, once each. Never edit one that has been released; add another. */
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE songs (
     id text PRIMARY KEY,
     position bigint GENERATED ALWAYS AS IDENTITY,
     title text NOT NULL,
     aliases text[] NOT NULL,
     artists text[] NOT NULL,
     language text NOT NULL,
     year integer NOT NULL,
     packs text[] NOT NULL,
     source text,
     clip_start double precision NOT NULL,
     clip_key text UNIQUE,
     artwork_url text,
     youtube_id text,
     disabled boolean NOT NULL,
     rights_holder text NOT NULL,
     rights_reference text NOT NULL,
     rights_expires_on text
   )`,
  `CREATE TABLE reports (
     id text PRIMARY KEY,
     position bigint GENERATED ALWAYS AS IDENTITY,
     at bigint NOT NULL,
     room_code text NOT NULL,
     subject text NOT NULL,
     kind text NOT NULL,
     reason text NOT NULL,
     song_id text,
     resolved boolean NOT NULL DEFAULT false
   );
   CREATE INDEX reports_newest ON reports (at DESC, position DESC)`,
];

export function createPool(connectionString: string, options?: string): pg.Pool {
  const pool = new pg.Pool({ connectionString, options, connectionTimeoutMillis: CONNECT_TIMEOUT_MS });
  // Without a listener, losing an idle connection would stop the process. The pool opens a new one when needed.
  pool.on('error', (err) => console.error(`postgres: idle connection lost: ${err.message}`));
  return pool;
}

/** Brings the database up to date. Safe to run at every start. */
export async function migrate(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const { rows } = await client.query<{ version: number }>('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.version));
    for (const [index, sql] of MIGRATIONS.entries()) {
      const version = index + 1;
      if (applied.has(version)) continue;
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
