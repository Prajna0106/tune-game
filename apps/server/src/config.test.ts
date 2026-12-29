import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfig, repoRoot } from './config';

describe('readConfig', () => {
  it('treats the empty values of .env.example as not set', () => {
    const c = readConfig({ PORT: '', DATABASE_URL: '', ADMIN_PASSWORD_HASH: '', S3_BUCKET: '', TRUST_PROXY: 'false' });
    expect(c).toMatchObject({ port: 3001, trustProxy: false, webOrigin: ['http://localhost:5173'], ffmpegPath: 'ffmpeg' });
    expect(c.databaseUrl).toBeUndefined();
    expect(c.adminPasswordHash).toBeUndefined();
    expect(c.clips.storage).toBe('local');
    expect(c.catalogPath).toBe(path.join(repoRoot, 'catalog', 'songs.json'));
    expect(c.sourceDir).toBe(path.join(repoRoot, 'catalog', 'sources'));
  });

  it('starts relative paths at the repo root, not at the current folder', () => {
    const c = readConfig({ CATALOG_PATH: './other/songs.json', TRUST_PROXY: 'true' });
    expect(c.catalogPath).toBe(path.join(repoRoot, 'other', 'songs.json'));
    expect(c.reportsPath).toBe(path.join(repoRoot, 'other', 'reports.json'));
    expect(c.trustProxy).toBe(true);
  });

  it('names the S3 settings that are missing', () => {
    expect(() => readConfig({ CLIP_STORAGE: 's3', S3_BUCKET: 'b' })).toThrow(/S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY/);
  });
});
