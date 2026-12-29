// Copies catalog/songs.json into Postgres. Songs already in the database are left alone, so it is safe to run again.
import { loadCatalogFile } from '../apps/server/src/catalog/json-repository';
import { createPool, migrate } from '../apps/server/src/catalog/postgres';
import { createPostgresCatalogRepository } from '../apps/server/src/catalog/postgres-repository';
import { loadEnv, readConfig } from '../apps/server/src/config';

loadEnv();
const config = readConfig(process.env);
if (!config.databaseUrl) {
  console.error('Set DATABASE_URL first, in .env or in the environment.');
  process.exit(1);
}

const pool = createPool(config.databaseUrl);
try {
  const entries = loadCatalogFile(config.catalogPath);
  await migrate(pool);
  const repository = createPostgresCatalogRepository(pool);
  let added = 0;
  for (const entry of entries) if (await repository.insertIfMissing(entry)) added += 1;
  console.warn(`done: ${added} added, ${entries.length - added} already there`);
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
} finally {
  await pool.end();
}
