import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CLIP_URL_TTL_SECONDS_DEFAULT, CLIP_URL_TTL_SECONDS_MAX } from '@tune/shared';
import { createApp } from './app';
import { createSongStore } from './catalog';
import { createClipService, registerClipRoutes } from './clips';
import type { ClipConfig } from './clips/types';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const env = process.env;

const port = Number(env.PORT ?? 3001);
const webOrigin = (env.WEB_ORIGIN ?? 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ttl = Math.min(
  Number(env.CLIP_URL_TTL_SECONDS ?? CLIP_URL_TTL_SECONDS_DEFAULT) || CLIP_URL_TTL_SECONDS_DEFAULT,
  CLIP_URL_TTL_SECONDS_MAX,
);

const clipConfig: ClipConfig = {
  storage: env.CLIP_STORAGE === 's3' ? 's3' : 'local',
  clipDir: env.CLIP_DIR ?? path.join(repoRoot, 'catalog', 'clips'),
  publicBaseUrl: env.PUBLIC_BASE_URL ?? `http://localhost:${port}`,
  ttlSeconds: ttl,
  secret: env.CLIP_SECRET,
  ...(env.CLIP_STORAGE === 's3'
    ? {
        s3: {
          endpoint: env.S3_ENDPOINT ?? '',
          region: env.S3_REGION ?? '',
          bucket: env.S3_BUCKET ?? '',
          accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
          secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
        },
      }
    : {}),
};

const songs = createSongStore({ catalogPath: env.CATALOG_PATH ?? path.join(repoRoot, 'catalog', 'songs.json') });
const clips = createClipService(clipConfig);

const handle = await createApp({
  songs,
  clips,
  webOrigin,
  logger: true,
  registerRoutes: (app) => registerClipRoutes(app, clipConfig),
});
await handle.listen(port);
