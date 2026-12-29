import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { CLIP_URL_TTL_SECONDS_DEFAULT, CLIP_URL_TTL_SECONDS_MAX } from '@tune/shared';
import type { FastifyInstance } from 'fastify';
import type { ClipConfig, ClipService, ClipStore } from './types';

export type { ClipConfig, ClipService, ClipStore } from './types';

const MS_PER_SECOND = 1000;
/** Clip keys are random hex only. Anything else is rejected before touching the disk. */
const CLIP_KEY_PATTERN = /^[0-9a-f]{16,128}$/;
const SECRET_BYTES = 32;
const CACHE_CONTROL = 'private, max-age=0, no-store';

// One random secret per process when none is configured. Keyed by config object so tests stay isolated.
const generatedSecrets = new WeakMap<ClipConfig, string>();

function secretFor(config: ClipConfig): string {
  if (config.secret) return config.secret;
  let s = generatedSecrets.get(config);
  if (!s) {
    s = randomBytes(SECRET_BYTES).toString('hex');
    generatedSecrets.set(config, s);
  }
  return s;
}

function ttlSecondsFor(config: ClipConfig): number {
  const t = Number.isFinite(config.ttlSeconds) && config.ttlSeconds > 0 ? config.ttlSeconds : CLIP_URL_TTL_SECONDS_DEFAULT;
  return Math.min(Math.floor(t), CLIP_URL_TTL_SECONDS_MAX);
}

export function isValidClipKey(key: string): boolean {
  return CLIP_KEY_PATTERN.test(key);
}

function sign(secret: string, clipKey: string, exp: number): string {
  return createHmac('sha256', secret).update(`${clipKey}${exp}`).digest('hex');
}

function signatureMatches(secret: string, clipKey: string, exp: number, sig: string): boolean {
  const expected = Buffer.from(sign(secret, clipKey, exp), 'hex');
  const given = Buffer.from(sig, 'hex');
  // Buffer.from(hex) drops bad characters, so also require the canonical length.
  if (given.length !== expected.length || sig.length !== expected.length * 2) return false;
  return timingSafeEqual(expected, given);
}

function s3For(config: ClipConfig): { client: S3Client; bucket: string } {
  const s3 = config.s3;
  if (!s3) throw new Error('CLIP_STORAGE=s3 needs S3 settings');
  const client = new S3Client({
    endpoint: s3.endpoint || undefined,
    region: s3.region || 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: s3.accessKeyId, secretAccessKey: s3.secretAccessKey },
    // Some S3-compatible stores refuse the checksums newer SDK versions add on their own.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, bucket: s3.bucket };
}

export function createClipService(config: ClipConfig): ClipService {
  const ttlMs = ttlSecondsFor(config) * MS_PER_SECOND;
  if (config.storage === 's3') {
    const { client, bucket } = s3For(config);
    return {
      async urlFor(clipKey) {
        if (!isValidClipKey(clipKey)) throw new Error('invalid clip key');
        return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: `${clipKey}.mp3` }), {
          expiresIn: ttlSecondsFor(config),
        });
      },
    };
  }
  const secret = secretFor(config);
  return {
    async urlFor(clipKey, now) {
      if (!isValidClipKey(clipKey)) throw new Error('invalid clip key');
      const exp = now + ttlMs;
      const base = config.publicBaseUrl.replace(/\/+$/, '');
      return `${base}/clips/${clipKey}.mp3?exp=${exp}&sig=${sign(secret, clipKey, exp)}`;
    },
  };
}

/** Puts new clips where `createClipService` finds them. */
export function createClipStore(config: ClipConfig): ClipStore {
  if (config.storage === 's3') {
    const { client, bucket } = s3For(config);
    return {
      async save(clipKey, file) {
        if (!isValidClipKey(clipKey)) throw new Error('invalid clip key');
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: `${clipKey}.mp3`,
            Body: await readFile(file),
            ContentType: 'audio/mpeg',
          }),
        );
      },
    };
  }
  return {
    async save(clipKey, file) {
      if (!isValidClipKey(clipKey)) throw new Error('invalid clip key');
      await mkdir(config.clipDir, { recursive: true });
      // Copy, then rename, because the file may come from another disk.
      const temp = path.join(config.clipDir, `${clipKey}.tmp`);
      try {
        await copyFile(file, temp);
        await rename(temp, path.join(config.clipDir, `${clipKey}.mp3`));
      } catch (err) {
        await rm(temp, { force: true });
        throw err;
      }
    },
  };
}

/** Parses a single `bytes=a-b` range. Returns null when absent or ignorable, 'invalid' when unsatisfiable. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'invalid' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  const [, a = '', b = ''] = m;
  if (a === '' && b === '') return null;
  let start: number;
  let end: number;
  if (a === '') {
    const suffix = Number(b);
    if (suffix === 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === '' ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (start >= size || start > end) return 'invalid';
  return { start, end };
}

/** Local mode only: serves GET /clips/:file when the signature and expiry are valid. */
export function registerClipRoutes(app: FastifyInstance, config: ClipConfig): void {
  const secret = secretFor(config);
  const clipDir = path.resolve(config.clipDir);

  app.route({
    method: ['GET', 'HEAD'],
    url: '/clips/:file',
    handler: async (req, reply) => {
      const { file } = req.params as { file: string };
      const query = req.query as { exp?: unknown; sig?: unknown };
      const match = /^([0-9a-f]{16,128})\.mp3$/.exec(file);
      if (!match?.[1]) return reply.code(404).send({ error: 'not found' });
      const clipKey = match[1];

      const expText = typeof query.exp === 'string' ? query.exp : '';
      const sig = typeof query.sig === 'string' ? query.sig : '';
      const exp = /^\d{1,16}$/.test(expText) ? Number(expText) : NaN;
      if (Number.isNaN(exp) || !signatureMatches(secret, clipKey, exp, sig) || exp <= Date.now()) {
        return reply.code(403).send({ error: 'forbidden' });
      }

      const full = path.join(clipDir, `${clipKey}.mp3`);
      let size: number;
      try {
        size = (await stat(full)).size;
      } catch {
        return reply.code(404).send({ error: 'not found' });
      }

      const allowed = (process.env.WEB_ORIGIN ?? '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);
      const requestOrigin = req.headers.origin;
      const origin = typeof requestOrigin === 'string' && allowed.includes(requestOrigin) ? requestOrigin : allowed.length === 1 ? allowed[0] : undefined;
      if (origin) reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Vary', 'Origin');
      reply
        .header('Content-Type', 'audio/mpeg')
        .header('Accept-Ranges', 'bytes')
        .header('Cache-Control', CACHE_CONTROL)
        .header('X-Content-Type-Options', 'nosniff');

      const range = parseRange(req.headers.range, size);
      if (range === 'invalid') {
        return reply.code(416).header('Content-Range', `bytes */${size}`).send();
      }
      const start = range ? range.start : 0;
      const end = range ? range.end : size - 1;
      reply.header('Content-Length', end - start + 1);
      if (range) reply.code(206).header('Content-Range', `bytes ${start}-${end}/${size}`);
      if (req.method === 'HEAD') return reply.send();
      return reply.send(createReadStream(full, { start, end }));
    },
  });
}
