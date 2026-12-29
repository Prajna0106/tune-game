import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIP_URL_TTL_SECONDS_DEFAULT, CLIP_URL_TTL_SECONDS_MAX } from '@tune/shared';
import type { ClipConfig } from './clips/types';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const DEFAULT_PORT = 3001;
const DEFAULT_WEB_ORIGIN = 'http://localhost:5173';
const REQUIRED_S3_SETTINGS = ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const;

export type ServerConfig = {
  port: number;
  webOrigin: string[];
  trustProxy: boolean;
  /** Postgres is used when this is set, files otherwise. */
  databaseUrl: string | undefined;
  catalogPath: string;
  reportsPath: string;
  sourceDir: string;
  ffmpegPath: string;
  adminPasswordHash: string | undefined;
  clips: ClipConfig;
};

/** Loads .env from the repo root if there is one. Variables that are already set win. */
export function loadEnv(): void {
  const file = path.join(repoRoot, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

/** An empty value, as in .env.example, means "not set". Relative paths start at the repo root. */
export function readConfig(env: Record<string, string | undefined>): ServerConfig {
  const get = (name: string): string | undefined => env[name]?.trim() || undefined;
  const dir = (name: string, fallback: string): string => path.resolve(repoRoot, get(name) ?? fallback);

  const port = Number(get('PORT') ?? DEFAULT_PORT);
  const catalogPath = dir('CATALOG_PATH', 'catalog/songs.json');
  const s3 = get('CLIP_STORAGE') === 's3';
  if (s3) {
    const missing = REQUIRED_S3_SETTINGS.filter((name) => !get(name));
    if (missing.length > 0) throw new Error(`CLIP_STORAGE=s3 also needs ${missing.join(', ')}`);
  }

  return {
    port,
    webOrigin: (get('WEB_ORIGIN') ?? DEFAULT_WEB_ORIGIN)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    trustProxy: ['1', 'true'].includes(get('TRUST_PROXY')?.toLowerCase() ?? ''),
    databaseUrl: get('DATABASE_URL'),
    catalogPath,
    reportsPath: path.join(path.dirname(catalogPath), 'reports.json'),
    sourceDir: dir('SOURCE_DIR', 'catalog/sources'),
    ffmpegPath: get('FFMPEG_PATH') ?? 'ffmpeg',
    adminPasswordHash: get('ADMIN_PASSWORD_HASH'),
    clips: {
      storage: s3 ? 's3' : 'local',
      clipDir: dir('CLIP_DIR', 'catalog/clips'),
      publicBaseUrl: get('PUBLIC_BASE_URL') ?? `http://localhost:${port}`,
      ttlSeconds: Math.min(
        Number(get('CLIP_URL_TTL_SECONDS')) || CLIP_URL_TTL_SECONDS_DEFAULT,
        CLIP_URL_TTL_SECONDS_MAX,
      ),
      secret: get('CLIP_SECRET'),
      ...(s3
        ? {
            s3: {
              endpoint: get('S3_ENDPOINT') ?? '',
              region: get('S3_REGION') ?? '',
              bucket: get('S3_BUCKET') ?? '',
              accessKeyId: get('S3_ACCESS_KEY_ID') ?? '',
              secretAccessKey: get('S3_SECRET_ACCESS_KEY') ?? '',
            },
          }
        : {}),
    },
  };
}
