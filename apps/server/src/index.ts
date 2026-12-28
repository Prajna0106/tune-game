import { registerAdminRoutes } from './admin/routes';
import { createApp } from './app';
import { createSongStore, type CatalogRepository } from './catalog';
import { createJsonCatalogRepository } from './catalog/json-repository';
import { createPool, migrate } from './catalog/postgres';
import { createPostgresCatalogRepository } from './catalog/postgres-repository';
import { createClipService, createClipStore, registerClipRoutes } from './clips';
import { loadEnv, readConfig } from './config';
import { createJsonReportStore } from './reports/json-store';
import { createPostgresReportStore } from './reports/postgres-store';
import type { ReportStore } from './reports/types';

const SHUTDOWN_LIMIT_MS = 10_000;

loadEnv();
const config = readConfig(process.env);

let repository: CatalogRepository;
let reports: ReportStore;
let closeStorage = async (): Promise<void> => undefined;
if (config.databaseUrl) {
  const pool = createPool(config.databaseUrl);
  await migrate(pool);
  repository = createPostgresCatalogRepository(pool);
  reports = createPostgresReportStore(pool);
  closeStorage = () => pool.end();
} else {
  repository = createJsonCatalogRepository(config.catalogPath);
  reports = createJsonReportStore(config.reportsPath);
}

const songs = createSongStore({ entries: await repository.loadAll() });
const { adminPasswordHash } = config;

const handle = await createApp({
  songs,
  clips: createClipService(config.clips),
  reports,
  webOrigin: config.webOrigin,
  trustProxy: config.trustProxy,
  logger: true,
  registerRoutes: (app) => {
    if (config.clips.storage === 'local') registerClipRoutes(app, config.clips);
    if (adminPasswordHash) {
      registerAdminRoutes(app, {
        passwordHash: adminPasswordHash,
        repository,
        songs,
        reports,
        clipStore: createClipStore(config.clips),
        sourceDir: config.sourceDir,
        ffmpegPath: config.ffmpegPath,
      });
    }
  },
});

let stopping = false;
async function shutDown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  // Do not wait for ever on a slow upload or query.
  setTimeout(() => process.exit(1), SHUTDOWN_LIMIT_MS).unref();
  await handle.close();
  await closeStorage();
  process.exit(0);
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    shutDown().catch((err: unknown) => {
      console.error(err);
      process.exit(1);
    });
  });
}

await handle.listen(config.port);
