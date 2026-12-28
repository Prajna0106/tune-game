import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CLIP_URL_TTL_SECONDS_MAX } from '@tune/shared';
import { createClipService, createClipStore, parseRange, registerClipRoutes, type ClipConfig } from './index';

const KEY = 'abcdef0123456789abcdef0123456789';
const BYTES = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
const dir = mkdtempSync(path.join(tmpdir(), 'tune-clips-'));
let app: FastifyInstance;

const config: ClipConfig = {
  storage: 'local',
  clipDir: dir,
  publicBaseUrl: 'http://localhost:3001',
  ttlSeconds: 60,
  secret: 'test-secret',
};

beforeAll(async () => {
  writeFileSync(path.join(dir, `${KEY}.mp3`), BYTES);
  writeFileSync(path.join(dir, 'secret.txt'), 'nope');
  app = Fastify();
  registerClipRoutes(app, config);
  await app.ready();
});
afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});
afterEach(() => {
  delete process.env.WEB_ORIGIN;
});

async function urlPath(key = KEY, now = Date.now()): Promise<string> {
  const u = new URL(await createClipService(config).urlFor(key, now));
  return `${u.pathname}${u.search}`;
}

describe('local signed urls', () => {
  it('builds a url with only the clip key, an expiry and a signature', async () => {
    const now = 1_700_000_000_000;
    const url = new URL(await createClipService(config).urlFor(KEY, now));
    expect(url.origin).toBe('http://localhost:3001');
    expect(url.pathname).toBe(`/clips/${KEY}.mp3`);
    expect(url.searchParams.get('exp')).toBe(String(now + 60_000));
    expect(url.searchParams.get('sig')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('caps the ttl and falls back to the default', async () => {
    const now = 1_000;
    const big = await createClipService({ ...config, ttlSeconds: 99_999 }).urlFor(KEY, now);
    expect(new URL(big).searchParams.get('exp')).toBe(String(now + CLIP_URL_TTL_SECONDS_MAX * 1000));
    const bad = await createClipService({ ...config, ttlSeconds: 0 }).urlFor(KEY, now);
    expect(Number(new URL(bad).searchParams.get('exp'))).toBeGreaterThan(now);
  });

  it('refuses to sign a key that is not random hex', async () => {
    await expect(createClipService(config).urlFor('../etc/passwd', 0)).rejects.toThrow();
  });

  it('serves the clip with a valid signature', async () => {
    const res = await app.inject({ method: 'GET', url: await urlPath() });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('audio/mpeg');
    expect(res.headers['cache-control']).toContain('private');
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(res.rawPayload.equals(BYTES)).toBe(true);
  });

  it('sets the CORS origin from WEB_ORIGIN', async () => {
    process.env.WEB_ORIGIN = 'http://localhost:5173';
    const res = await app.inject({ method: 'GET', url: await urlPath() });
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('rejects an expired url', async () => {
    const res = await app.inject({ method: 'GET', url: await urlPath(KEY, Date.now() - 120_000) });
    expect(res.statusCode).toBe(403);
  });

  it('rejects a tampered signature, expiry or key', async () => {
    const p = await urlPath();
    const u = new URL(`http://x${p}`);
    const sig = u.searchParams.get('sig') ?? '';
    const exp = u.searchParams.get('exp') ?? '';
    const flipped = `${sig.slice(0, -1)}${sig.endsWith('0') ? '1' : '0'}`;
    expect((await app.inject({ url: `/clips/${KEY}.mp3?exp=${exp}&sig=${flipped}` })).statusCode).toBe(403);
    expect((await app.inject({ url: `/clips/${KEY}.mp3?exp=${Number(exp) + 100000}&sig=${sig}` })).statusCode).toBe(403);
    expect((await app.inject({ url: `/clips/${KEY}.mp3?exp=${exp}` })).statusCode).toBe(403);
    expect((await app.inject({ url: `/clips/${KEY}.mp3?exp=${exp}&sig=zz` })).statusCode).toBe(403);
    expect((await app.inject({ url: `/clips/${KEY}.mp3` })).statusCode).toBe(403);
    // A signature for a different key does not work for this one
    const other = new URL(`http://x${await urlPath('11111111111111112222222222222222')}`);
    expect((await app.inject({ url: `/clips/${KEY}.mp3?${other.searchParams.toString()}` })).statusCode).toBe(403);
  });

  it('returns 404 for a valid signature on an unknown key', async () => {
    const res = await app.inject({ url: await urlPath('00000000000000000000000000000000') });
    expect(res.statusCode).toBe(404);
  });

  it('rejects path traversal and non-hex keys', async () => {
    const q = (await urlPath()).split('?')[1] ?? '';
    for (const bad of ['..%2Fsecret.txt', '..%2F..%2Fpackage.json', '%2e%2e%2fsecret.txt', 'secret.txt', `${KEY}.mp3%2F..%2Fsecret.txt`, 'ABCDEF0123456789ABCDEF0123456789.mp3']) {
      const res = await app.inject({ url: `/clips/${bad}?${q}` });
      expect([403, 404]).toContain(res.statusCode);
      expect(res.body).not.toContain('nope');
    }
    expect((await app.inject({ url: `/clips/${KEY}.mp3/../secret.txt?${q}` })).body).not.toContain('nope');
  });

  it('has no directory listing', async () => {
    for (const url of ['/clips', '/clips/', '/clips/?exp=1&sig=2']) {
      const res = await app.inject({ url });
      expect(res.statusCode).toBe(404);
      expect(res.body).not.toContain(KEY);
    }
  });

  it('supports Range requests', async () => {
    const url = await urlPath();
    const part = await app.inject({ url, headers: { range: 'bytes=10-19' } });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-range']).toBe('bytes 10-19/1000');
    expect(part.headers['content-length']).toBe('10');
    expect(part.rawPayload.equals(BYTES.subarray(10, 20))).toBe(true);
    const open = await app.inject({ url, headers: { range: 'bytes=990-' } });
    expect(open.statusCode).toBe(206);
    expect(open.rawPayload.equals(BYTES.subarray(990))).toBe(true);
    const suffix = await app.inject({ url, headers: { range: 'bytes=-5' } });
    expect(suffix.rawPayload.equals(BYTES.subarray(995))).toBe(true);
    const bad = await app.inject({ url, headers: { range: 'bytes=5000-6000' } });
    expect(bad.statusCode).toBe(416);
    expect(bad.headers['content-range']).toBe('bytes */1000');
  });

  it('answers HEAD without a body', async () => {
    const res = await app.inject({ method: 'HEAD', url: await urlPath() });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-length']).toBe('1000');
  });

  it('uses a random secret per config when none is given', async () => {
    const a: ClipConfig = { ...config, secret: undefined };
    const b: ClipConfig = { ...config, secret: undefined };
    const ua = await createClipService(a).urlFor(KEY, 5);
    const ub = await createClipService(b).urlFor(KEY, 5);
    expect(new URL(ua).searchParams.get('sig')).not.toBe(new URL(ub).searchParams.get('sig'));
  });
});

describe('parseRange', () => {
  it('ignores malformed headers', () => {
    expect(parseRange(undefined, 10)).toBeNull();
    expect(parseRange('items=1-2', 10)).toBeNull();
    expect(parseRange('bytes=-', 10)).toBeNull();
    expect(parseRange('bytes=5-2', 10)).toBe('invalid');
    expect(parseRange('bytes=0-99', 10)).toEqual({ start: 0, end: 9 });
  });
});

describe('s3 urls', () => {
  it('presigns a GetObject url holding only <clipKey>.mp3', async () => {
    const svc = createClipService({
      ...config,
      storage: 's3',
      ttlSeconds: 90,
      s3: { endpoint: 'https://s3.example.test', region: 'us-east-1', bucket: 'clips-bucket', accessKeyId: 'AKIATEST', secretAccessKey: 'secret' },
    });
    const url = new URL(await svc.urlFor(KEY, Date.now()));
    expect(url.host).toContain('s3.example.test');
    expect(url.pathname).toBe(`/clips-bucket/${KEY}.mp3`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('90');
    expect(decodeURIComponent(url.href)).not.toMatch(/title|artist|song_/i);
  });

  it('caps the s3 ttl', async () => {
    const svc = createClipService({
      ...config,
      storage: 's3',
      ttlSeconds: 100_000,
      s3: { endpoint: 'https://s3.example.test', region: 'us-east-1', bucket: 'b', accessKeyId: 'A', secretAccessKey: 's' },
    });
    expect(new URL(await svc.urlFor(KEY, 0)).searchParams.get('X-Amz-Expires')).toBe(String(CLIP_URL_TTL_SECONDS_MAX));
  });
});

describe('clip store', () => {
  const file = path.join(dir, 'new-clip');
  const NEW_KEY = 'fedcba9876543210fedcba9876543210';
  beforeAll(() => writeFileSync(file, BYTES));

  it('saves into the local folder, making it if needed, and leaves no temporary file', async () => {
    const clipDir = path.join(dir, 'made', 'here');
    const store = createClipStore({ ...config, clipDir });
    await store.save(NEW_KEY, file);
    expect(readdirSync(clipDir)).toEqual([`${NEW_KEY}.mp3`]);
    expect(readFileSync(path.join(clipDir, `${NEW_KEY}.mp3`)).equals(BYTES)).toBe(true);
    await expect(store.save(NEW_KEY.replace('f', '0'), path.join(dir, 'missing'))).rejects.toThrow();
    expect(readdirSync(clipDir)).toEqual([`${NEW_KEY}.mp3`]);
    await expect(store.save('../../escape', file)).rejects.toThrow('invalid clip key');
    expect(existsSync(path.join(dir, 'escape.mp3'))).toBe(false);
  });

  it('puts the clip in the S3 bucket under its key, and fails when S3 refuses', async () => {
    const seen: { line: string; type: string | undefined; body: Buffer }[] = [];
    let status = 200;
    const s3 = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => {
        seen.push({ line: `${req.method} ${req.url?.split('?')[0]}`, type: req.headers['content-type'], body: Buffer.concat(parts) });
        res.writeHead(status).end();
      });
    });
    await new Promise<void>((done) => s3.listen(0, '127.0.0.1', done));
    try {
      const endpoint = `http://127.0.0.1:${(s3.address() as AddressInfo).port}`;
      const store = createClipStore({
        ...config,
        storage: 's3',
        s3: { endpoint, region: 'us-east-1', bucket: 'clips-bucket', accessKeyId: 'A', secretAccessKey: 's' },
      });
      await store.save(NEW_KEY, file);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ line: `PUT /clips-bucket/${NEW_KEY}.mp3`, type: 'audio/mpeg' });
      expect(seen[0]?.body.equals(BYTES)).toBe(true);
      status = 403;
      await expect(store.save(NEW_KEY, file)).rejects.toThrow();
    } finally {
      s3.closeAllConnections();
      s3.close();
    }
  });
});
