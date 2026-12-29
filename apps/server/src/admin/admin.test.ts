import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import {
  ADMIN_LOGIN_RATE_COUNT,
  ADMIN_LOGIN_RATE_WINDOW_MS,
  ADMIN_SESSION_MS,
  type AdminSong,
  type AdminSongInput,
  type CatalogEntry,
} from '@tune/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSongStore, type CatalogRepository, type EditableSongStore } from '../catalog';
import { createJsonCatalogRepository } from '../catalog/json-repository';
import { migrate } from '../catalog/postgres';
import { createPostgresCatalogRepository } from '../catalog/postgres-repository';
import { createTestSchema, testDatabaseUrl } from '../catalog/test-db';
import { createClipStore } from '../clips';
import type { ClipStore } from '../clips/types';
import { createJsonReportStore } from '../reports/json-store';
import type { ReportStore } from '../reports/types';
import { createPasswordCheck, hashPassword } from './password';
import { registerAdminRoutes } from './routes';

// Cutting clips and scrypt are slow on a busy computer.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const PASSWORD = 'correct horse battery';
const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg';
const ffmpegOk = spawnSync(ffmpegPath, ['-version']).status === 0;
if (!ffmpegOk) console.warn('skipping admin clip tests: ffmpeg not found on PATH or in FFMPEG_PATH');

const root = mkdtempSync(path.join(tmpdir(), 'tune-admin-'));
let passwordHash = '';
/** 40 seconds of a tone */
let wav = Buffer.alloc(0);
let mp3 = Buffer.alloc(0);

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  if (!ffmpegOk) return;
  for (const ext of ['wav', 'mp3']) {
    spawnSync(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=40', path.join(root, `tone.${ext}`)]);
  }
  wav = readFileSync(path.join(root, 'tone.wav'));
  mp3 = readFileSync(path.join(root, 'tone.mp3'));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const INPUT: AdminSongInput = {
  title: 'Example Title',
  aliases: ['Exampel Title'],
  artists: ['Example Artist'],
  language: 'Hindi',
  year: 2012,
  packs: ['hindi'],
  clipStart: 2,
  artworkUrl: null,
  youtubeId: null,
  disabled: false,
  rights: { holder: 'Example Records', reference: 'LIC-1' },
};
const OLD_KEY = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const ready = (over: Partial<CatalogEntry> = {}): CatalogEntry => ({
  ...INPUT,
  id: 'song_old',
  source: 'sources/master.wav',
  clipKey: OLD_KEY,
  ...over,
});

type Setup = {
  app: FastifyInstance;
  songs: EditableSongStore;
  repository: CatalogRepository;
  reports: ReportStore;
  sourceDir: string;
  clipDir: string;
  logs: string[];
  clock: { now: number };
  failSaves: { clip: boolean; repository: boolean };
};
let apps: FastifyInstance[] = [];
let n = 0;

async function setup(
  opts: { entries?: CatalogEntry[]; hash?: string | null; maxSourceBytes?: number; repository?: CatalogRepository } = {},
): Promise<Setup> {
  const dir = path.join(root, `t${n++}`);
  const sourceDir = path.join(dir, 'sources');
  const clipDir = path.join(dir, 'clips');
  const catalogPath = path.join(dir, 'songs.json');
  for (const d of [sourceDir, clipDir]) mkdirSync(d, { recursive: true });
  writeFileSync(catalogPath, JSON.stringify(opts.entries ?? []));

  const failSaves = { clip: false, repository: false };
  const inner = opts.repository ?? createJsonCatalogRepository(catalogPath);
  const repository: CatalogRepository = {
    loadAll: () => inner.loadAll(),
    insert: (e) => inner.insert(e),
    update: async (e) => {
      if (failSaves.repository) throw new Error('disk full');
      await inner.update(e);
    },
  };
  const realClips = createClipStore({ storage: 'local', clipDir, publicBaseUrl: '', ttlSeconds: 60 });
  const clipStore: ClipStore = {
    save: async (key, file) => {
      if (failSaves.clip) throw new Error('storage down');
      await realClips.save(key, file);
    },
  };
  const songs = createSongStore({ entries: await repository.loadAll() });
  const reports = createJsonReportStore(path.join(dir, 'reports.json'));
  const clock = { now: 1_800_000_000_000 };
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, done) {
      logs.push(String(chunk));
      done();
    },
  });
  const app = Fastify({ logger: { stream } });
  if (opts.hash !== null) {
    registerAdminRoutes(app, {
      passwordHash: opts.hash ?? passwordHash,
      repository,
      songs,
      reports,
      clipStore,
      sourceDir,
      ffmpegPath,
      now: () => clock.now,
      maxSourceBytes: opts.maxSourceBytes,
    });
  }
  await app.ready();
  apps.push(app);
  return { app, songs, repository, reports, sourceDir, clipDir, logs, clock, failSaves };
}
afterEach(async () => {
  await Promise.all(apps.map((a) => a.close()));
  apps = [];
});

const login = (app: FastifyInstance, password: unknown = PASSWORD, remoteAddress = '10.0.0.1') =>
  app.inject({ method: 'POST', url: '/admin/api/login', payload: { password }, remoteAddress });
async function auth(app: FastifyInstance): Promise<{ authorization: string }> {
  return { authorization: `Bearer ${(await login(app)).json<{ token: string }>().token}` };
}

describe('password hash', () => {
  it('has a new salt every time, survives a .env file and checks only the right password', async () => {
    const other = await hashPassword(PASSWORD);
    expect(other).not.toBe(passwordHash);
    expect(passwordHash).toMatch(/^[a-z0-9:]+$/);
    const envFile = path.join(root, 'test.env');
    writeFileSync(envFile, `TEST_ADMIN_HASH=${passwordHash}\n`);
    process.loadEnvFile(envFile);
    expect(process.env.TEST_ADMIN_HASH).toBe(passwordHash);
    delete process.env.TEST_ADMIN_HASH;
    const check = createPasswordCheck(passwordHash);
    expect(await check(PASSWORD)).toBe(true);
    expect(await check(`${PASSWORD} `)).toBe(false);
  });

  it('refuses a broken setting without repeating it', () => {
    expect(() => createPasswordCheck('hunter2')).toThrow(/pnpm admin:password/);
    expect(() => createPasswordCheck('hunter2')).not.toThrow(/hunter2/);
  });
});

describe('admin login', () => {
  it('has no routes without a password hash', async () => {
    const { app } = await setup({ hash: null });
    expect((await login(app)).statusCode).toBe(404);
    expect((await app.inject('/admin/api/songs')).statusCode).toBe(404);
  });

  it('gives a token for the right password only', async () => {
    const { app, clock } = await setup();
    const bad = await login(app, 'wrong password!');
    expect(bad.statusCode).toBe(401);
    expect(bad.json()).toEqual({ error: 'UNAUTHORIZED', message: 'Wrong password.' });
    const good = await login(app);
    expect(good.statusCode).toBe(200);
    expect(good.headers['cache-control']).toBe('no-store');
    expect(good.json()).toEqual({ token: expect.stringMatching(/^[\w-]{43}$/), expiresAt: clock.now + ADMIN_SESSION_MS });
  });

  it('needs a valid token on every other route', async () => {
    const { app } = await setup({ entries: [ready()] });
    const routes = [
      ['POST', '/logout'],
      ['GET', '/songs'],
      ['POST', '/songs'],
      ['PUT', '/songs/song_old'],
      ['PUT', '/songs/song_old/disabled'],
      ['PUT', '/songs/song_old/source?ext=wav'],
      ['GET', '/songs/song_old/source'],
      ['GET', '/reports'],
      ['POST', '/reports/x/resolve'],
    ] as const;
    for (const [method, url] of routes) {
      for (const authorization of [undefined, 'Bearer nope', 'Basic abc', `Bearer ${'a'.repeat(43)}`]) {
        const res = await app.inject({ method, url: `/admin/api${url}`, headers: authorization ? { authorization } : {} });
        expect([url, res.statusCode, res.json<{ error: string }>().error]).toEqual([url, 401, 'UNAUTHORIZED']);
      }
    }
  });

  it('ends sessions on logout and after their time', async () => {
    const { app, clock } = await setup();
    const first = await auth(app);
    const second = await auth(app);
    const status = async (headers: { authorization: string }) => (await app.inject({ url: '/admin/api/songs', headers })).statusCode;
    expect(await status(first)).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/admin/api/logout', headers: first })).statusCode).toBe(204);
    expect(await status(first)).toBe(401);
    expect(await status(second)).toBe(200);
    clock.now += ADMIN_SESSION_MS - 1;
    expect(await status(second)).toBe(200);
    clock.now += 1;
    expect(await status(second)).toBe(401);
  });

  it('limits attempts per address, even with the right password', async () => {
    const { app, clock } = await setup();
    for (let i = 0; i < ADMIN_LOGIN_RATE_COUNT; i++) expect((await login(app, 'wrong password!')).statusCode).toBe(401);
    const blocked = await login(app);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ error: 'RATE_LIMITED' });
    expect((await login(app, PASSWORD, '10.0.0.2')).statusCode).toBe(200);
    clock.now += ADMIN_LOGIN_RATE_WINDOW_MS + 1;
    expect((await login(app)).statusCode).toBe(200);
  });

  it('answers bad bodies with INVALID and never logs or repeats a password or token', async () => {
    const { app, logs } = await setup();
    const broken = await app.inject({
      method: 'POST',
      url: '/admin/api/login',
      headers: { 'content-type': 'application/json' },
      payload: `${PASSWORD}`,
    });
    expect(broken.statusCode).toBe(400);
    expect(broken.json()).toMatchObject({ error: 'INVALID' });
    expect(broken.body).not.toContain('correct');
    expect((await login(app, 5)).json()).toMatchObject({ error: 'INVALID' });
    await login(app, 'my secret typo');
    const headers = await auth(app);
    await app.inject({ url: '/admin/api/songs', headers });
    const all = logs.join('');
    expect(all).toContain('/admin/api/login');
    for (const secret of ['correct', 'battery', 'my secret typo', headers.authorization.slice(7)]) expect(all).not.toContain(secret);
  });
});

describe('admin songs', () => {
  it('lists songs with their clip and rights state', async () => {
    const { app } = await setup({
      entries: [
        ready(),
        ready({ id: 'song_2', clipKey: undefined, rights: { holder: 'h', reference: 'r', expiresOn: '2020-01-01' } }),
      ],
    });
    const { songs } = (await app.inject({ url: '/admin/api/songs', headers: await auth(app) })).json<{ songs: AdminSong[] }>();
    expect(songs.map((s) => [s.id, s.hasClip, s.expired])).toEqual([['song_old', true, false], ['song_2', false, true]]);
  });

  it('creates a song with a random id and no clip, and saves it', async () => {
    const { app, songs, repository } = await setup();
    const res = await app.inject({ method: 'POST', url: '/admin/api/songs', headers: await auth(app), payload: INPUT });
    expect(res.statusCode).toBe(201);
    const song = res.json<AdminSong>();
    expect(song).toEqual({ ...INPUT, id: expect.stringMatching(/^song_[0-9a-f]{16}$/), source: null, hasClip: false, expired: false });
    expect((await repository.loadAll()).map((e) => e.id)).toEqual([song.id]);
    expect(songs.isPlayable(song.id, Date.now())).toBe(false);
  });

  it('refuses bodies that do not match the schema', async () => {
    const { app, repository } = await setup({ entries: [ready()] });
    const headers = await auth(app);
    const bad: unknown[] = [
      { ...INPUT, title: '' },
      { ...INPUT, title: '???', aliases: [] },
      { ...INPUT, rights: undefined },
      { ...INPUT, clipKey: 'bbbbbbbbbbbbbbbb' },
      { ...INPUT, id: '../x' },
      { ...INPUT, clipStart: -1 },
      { ...INPUT, artworkUrl: 'javascript:alert(1)' },
      [],
    ];
    for (const payload of bad) {
      for (const [method, url] of [['POST', '/admin/api/songs'], ['PUT', '/admin/api/songs/song_old']] as const) {
        const res = await app.inject({ method, url, headers, payload: payload as object });
        expect(res.statusCode).toBe(400);
        expect(res.json()).toMatchObject({ error: 'INVALID', message: expect.any(String) });
      }
    }
    expect(await repository.loadAll()).toEqual([ready()]);
  });

  it('edits a song; a disabled song stops at once and keeps its clip', async () => {
    const { app, songs, repository } = await setup({ entries: [ready()] });
    const headers = await auth(app);
    expect(songs.isPlayable('song_old', Date.now())).toBe(true);
    const payload = { ...INPUT, title: 'New Name', disabled: true };
    const res = await app.inject({ method: 'PUT', url: '/admin/api/songs/song_old', headers, payload });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: 'New Name', disabled: true, clipKey: OLD_KEY, source: 'sources/master.wav' });
    expect(songs.isPlayable('song_old', Date.now())).toBe(false);
    expect(songs.count([], Date.now())).toBe(0);
    expect(await repository.loadAll()).toEqual([ready({ title: 'New Name', disabled: true })]);
    await app.inject({ method: 'PUT', url: '/admin/api/songs/song_old', headers, payload: INPUT });
    expect(songs.isPlayable('song_old', Date.now())).toBe(true);
  });

  it('disables a song whose other fields are no longer valid', async () => {
    const { app, songs } = await setup({ entries: [ready({ youtubeId: 'too-short' })] });
    const headers = await auth(app);
    const put = (payload: object) => app.inject({ method: 'PUT', url: '/admin/api/songs/song_old/disabled', headers, payload });
    expect((await put({ disabled: 'yes' })).statusCode).toBe(400);
    const res = await put({ disabled: true });
    expect(res.json()).toMatchObject({ id: 'song_old', disabled: true, youtubeId: 'too-short', clipKey: OLD_KEY });
    expect(songs.isPlayable('song_old', Date.now())).toBe(false);
  });

  it('answers 404 for an unknown song and does not change memory when saving fails', async () => {
    const { app, songs, failSaves } = await setup({ entries: [ready()] });
    const headers = await auth(app);
    const put = (id: string) => app.inject({ method: 'PUT', url: `/admin/api/songs/${id}`, headers, payload: { ...INPUT, disabled: true } });
    const missing = await put('nope');
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: 'NOT_FOUND' });
    failSaves.repository = true;
    const failed = await put('song_old');
    expect(failed.statusCode).toBe(500);
    expect(failed.body).not.toContain('disk full');
    expect(songs.isPlayable('song_old', Date.now())).toBe(true);
  });

  it('a new start needs the audio file; a song that never had audio just keeps the number', async () => {
    const { app, songs } = await setup({ entries: [ready(), ready({ id: 'song_new', source: null, clipKey: undefined })] });
    const headers = await auth(app);
    const put = (id: string) => app.inject({ method: 'PUT', url: `/admin/api/songs/${id}`, headers, payload: { ...INPUT, clipStart: 9 } });
    const res = await put('song_old');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'NO_SOURCE' });
    expect(songs.entry('song_old')).toEqual(ready());
    expect((await put('song_new')).json()).toMatchObject({ clipStart: 9, hasClip: false });
  });

  it('refuses bad extensions, unsafe ids and bodies that are not audio streams', async () => {
    const { app, sourceDir } = await setup({ entries: [ready(), ready({ id: '../evil', clipKey: 'bbbbbbbbbbbbbbbbbbbb' })] });
    const headers = { ...(await auth(app)), 'content-type': 'application/octet-stream' };
    const put = (url: string, type = headers['content-type']) =>
      app.inject({ method: 'PUT', url: `/admin/api/songs/${url}`, headers: { ...headers, 'content-type': type }, payload: 'x' });
    for (const ext of ['', '?ext=', '?ext=exe', '?ext=../../x', '?ext=wav%2F..%2Fx', '?ext=wav&ext=mp3', '?ext=WAV']) {
      expect([ext, (await put(`song_old/source${ext}`)).statusCode]).toEqual([ext, 400]);
    }
    expect((await put('..%2F..%2Fsongs.json/source?ext=wav')).statusCode).toBe(404);
    expect((await put('..%2Fevil/source?ext=wav')).json()).toMatchObject({ error: 'INVALID' });
    expect((await put('song_old/source?ext=wav', 'application/json')).statusCode).toBe(400);
    expect((await put('song_old/source?ext=wav', 'text/plain')).statusCode).toBe(400);
    expect(readdirSync(sourceDir)).toEqual([]);
    expect(existsSync(path.join(sourceDir, '..', 'evil.wav'))).toBe(false);
  });

  it('serves the source only from inside the source folder', async () => {
    const { app, sourceDir } = await setup({
      entries: [ready(), ready({ id: 'out', source: '../songs.json', clipKey: undefined }), ready({ id: 'gone', source: 'sources/no.wav', clipKey: undefined })],
    });
    writeFileSync(path.join(sourceDir, 'master.wav'), 'RIFFdata');
    const headers = await auth(app);
    const get = (id: string) => app.inject({ url: `/admin/api/songs/${id}/source`, headers });
    const ok = await get('song_old');
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toBe('audio/wav');
    expect(ok.headers['content-length']).toBe('8');
    expect(ok.body).toBe('RIFFdata');
    expect((await get('out')).json()).toMatchObject({ error: 'NO_SOURCE' });
    expect((await get('gone')).statusCode).toBe(409);
    expect((await get('nope')).statusCode).toBe(404);
  });
});

describe('admin reports', () => {
  it('lists and resolves reports', async () => {
    const { app, reports } = await setup();
    await reports.add({ kind: 'player', reason: 'name', songId: null, roomCode: 'ABC234', subject: 'Bob' }, 5);
    const headers = await auth(app);
    const list = async () => (await app.inject({ url: '/admin/api/reports', headers })).json<{ reports: { id: string; resolved: boolean }[] }>().reports;
    const [report] = await list();
    expect(report).toMatchObject({ kind: 'player', subject: 'Bob', at: 5, resolved: false });
    const resolve = (id = '') => app.inject({ method: 'POST', url: `/admin/api/reports/${id}/resolve`, headers });
    expect((await resolve(report?.id)).statusCode).toBe(204);
    expect((await list())[0]?.resolved).toBe(true);
    const missing = await resolve('nope');
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: 'NOT_FOUND' });
  });
});

describe.skipIf(!ffmpegOk)('admin uploads (need ffmpeg)', () => {
  const upload = async (app: FastifyInstance, id: string, body: Buffer, ext = 'wav', headers?: { authorization: string }) =>
    app.inject({
      method: 'PUT',
      url: `/admin/api/songs/${id}/source?ext=${ext}`,
      headers: { ...(headers ?? (await auth(app))), 'content-type': 'application/octet-stream' },
      payload: body,
    });

  it('stores the file, cuts a clip under a new key and makes the song playable', async () => {
    const { app, songs, sourceDir, clipDir, logs } = await setup();
    const headers = await auth(app);
    const { id } = (await app.inject({ method: 'POST', url: '/admin/api/songs', headers, payload: INPUT })).json<AdminSong>();
    const res = await upload(app, id, wav, 'wav', headers);
    expect(res.statusCode).toBe(200);
    const song = res.json<AdminSong>();
    expect(song).toMatchObject({ source: `sources/${id}.wav`, hasClip: true });
    expect(song.clipKey).toMatch(/^[0-9a-f]{32}$/);
    expect(songs.isPlayable(id, Date.now())).toBe(true);
    expect(readdirSync(clipDir)).toEqual([`${song.clipKey}.mp3`]);
    expect(readdirSync(sourceDir)).toEqual([`${id}.wav`]);
    const back = await app.inject({ url: `/admin/api/songs/${id}/source`, headers });
    expect(back.rawPayload.equals(wav)).toBe(true);
    expect(logs.join('')).not.toContain('RIFF');

    // A new start cuts again under another key and keeps the old clip for games that are using it.
    const moved = await app.inject({ method: 'PUT', url: `/admin/api/songs/${id}`, headers, payload: { ...INPUT, clipStart: 5 } });
    const newKey = moved.json<AdminSong>().clipKey;
    expect(newKey).toMatch(/^[0-9a-f]{32}$/);
    expect(newKey).not.toBe(song.clipKey);
    expect(songs.get(id)?.clipKey).toBe(newKey);
    expect(readdirSync(clipDir).sort()).toEqual([`${song.clipKey}.mp3`, `${newKey}.mp3`].sort());

    // A start past the end keeps the old state.
    const late = await app.inject({ method: 'PUT', url: `/admin/api/songs/${id}`, headers, payload: { ...INPUT, clipStart: 500 } });
    expect(late.statusCode).toBe(422);
    expect(songs.entry(id)).toMatchObject({ clipStart: 5, clipKey: newKey });

    // Another file type replaces the first upload.
    expect((await upload(app, id, mp3, 'mp3', headers)).json()).toMatchObject({ source: `sources/${id}.mp3` });
    expect(readdirSync(sourceDir)).toEqual([`${id}.mp3`]);
  });

  it('keeps the old clip and file when the new audio is bad', async () => {
    const { app, songs, sourceDir, clipDir } = await setup({ entries: [ready({ source: 'sources/song_old.wav' })] });
    writeFileSync(path.join(sourceDir, 'song_old.wav'), wav);
    const headers = await auth(app);
    const playlist = Buffer.from(`#EXTM3U\n#EXT-X-TARGETDURATION:40\n#EXTINF:40,\n${path.join(sourceDir, 'song_old.wav')}\n#EXT-X-ENDLIST\n`);
    const concat = Buffer.from("ffconcat version 1.0\nfile 'song_old.wav'\n");
    for (const body of [Buffer.from('this is not audio'), Buffer.alloc(0), playlist, concat]) {
      const res = await upload(app, 'song_old', body, 'wav', headers);
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ error: 'CLIP_FAILED' });
      expect(res.body).not.toContain(sourceDir);
    }
    expect(songs.get('song_old')?.clipKey).toBe(OLD_KEY);
    expect(readdirSync(sourceDir)).toEqual(['song_old.wav']);
    expect(readFileSync(path.join(sourceDir, 'song_old.wav')).equals(wav)).toBe(true);
    expect(readdirSync(clipDir)).toEqual([]);
  });

  it('keeps the old state when the clip storage or the catalogue cannot be written', async () => {
    const { app, songs, sourceDir, failSaves } = await setup({ entries: [ready({ source: 'sources/song_old.wav' })] });
    writeFileSync(path.join(sourceDir, 'song_old.wav'), 'old master');
    const headers = await auth(app);
    failSaves.clip = true;
    expect((await upload(app, 'song_old', wav, 'wav', headers)).json()).toMatchObject({ error: 'CLIP_FAILED' });
    failSaves.clip = false;
    failSaves.repository = true;
    expect((await upload(app, 'song_old', wav, 'wav', headers)).statusCode).toBe(500);
    expect(songs.get('song_old')?.clipKey).toBe(OLD_KEY);
    expect(readdirSync(sourceDir)).toEqual(['song_old.wav']);
    expect(readFileSync(path.join(sourceDir, 'song_old.wav'), 'utf8')).toBe('old master');
  });

  it('runs edits of one song one after another', async () => {
    const { app, songs, repository } = await setup({ entries: [ready({ source: null, clipKey: undefined })] });
    const headers = await auth(app);
    const results = await Promise.all([
      upload(app, 'song_old', wav, 'wav', headers),
      app.inject({ method: 'PUT', url: '/admin/api/songs/song_old', headers, payload: { ...INPUT, title: 'Edited' } }),
      upload(app, 'song_old', wav, 'wav', headers),
    ]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200]);
    expect(songs.entry('song_old')).toMatchObject({ title: 'Edited', source: 'sources/song_old.wav' });
    expect(await repository.loadAll()).toEqual(songs.entries());
  });
});

describe('upload size limit over a real connection', () => {
  let s: Setup;
  let headers: { authorization: string };
  beforeEach(async () => {
    s = await setup({ entries: [ready()], maxSourceBytes: 1_000_000 });
    headers = await auth(s.app);
    await s.app.listen({ port: 0, host: '127.0.0.1' });
  });

  /** Sends 3 MB, with or without saying so first. */
  const send = (withLength: boolean): Promise<{ status: number | undefined; body: string }> =>
    new Promise((resolve, reject) => {
      const body = Buffer.alloc(3_000_000, 1);
      const req = request({
        host: '127.0.0.1',
        port: (s.app.server.address() as AddressInfo).port,
        method: 'PUT',
        path: '/admin/api/songs/song_old/source?ext=wav',
        headers: { ...headers, 'content-type': 'application/octet-stream', ...(withLength ? { 'content-length': body.length } : {}) },
      });
      req.on('error', reject);
      req.on('response', (res) => {
        let text = '';
        res.on('data', (c: Buffer) => (text += c.toString()));
        res.on('end', () => resolve({ status: res.statusCode, body: text }));
      });
      const part = 100_000;
      for (let i = 0; i < body.length; i += part) req.write(body.subarray(i, i + part));
      req.end();
    });

  it.each([true, false])('answers 400 and keeps nothing (content-length sent: %s)', async (withLength) => {
    const res = await send(withLength);
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body)).toMatchObject({ error: 'INVALID', message: expect.stringContaining('larger') });
    expect(readdirSync(s.sourceDir)).toEqual([]);
  });
});

describe.skipIf(!testDatabaseUrl)('admin API on Postgres (needs TEST_DATABASE_URL)', () => {
  let pool: pg.Pool;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    ({ pool, drop } = await createTestSchema());
    await migrate(pool);
  });
  afterAll(() => drop());

  it('saves new songs and edits, and refuses text Postgres cannot hold', async () => {
    const repository = createPostgresCatalogRepository(pool);
    const { app } = await setup({ repository });
    const headers = await auth(app);
    const { id } = (await app.inject({ method: 'POST', url: '/admin/api/songs', headers, payload: INPUT })).json<AdminSong>();
    const edit = (over: Partial<AdminSongInput>) =>
      app.inject({ method: 'PUT', url: `/admin/api/songs/${id}`, headers, payload: { ...INPUT, ...over } });
    expect((await edit({ disabled: true })).statusCode).toBe(200);
    expect(await repository.loadAll()).toEqual([{ ...INPUT, id, source: null, disabled: true }]);
    const bad = await edit({ title: 'a\u0000b' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ error: 'INVALID' });
  });
});
