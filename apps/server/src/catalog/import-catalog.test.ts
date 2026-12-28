import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// cleanText is implemented by another agent. Use a faithful fake of the documented rules.
vi.mock('../../../../packages/shared/src/matching', async (importOriginal) => {
  const orig = await importOriginal<Record<string, unknown>>();
  const fake = (text: string): string =>
    text
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, '')
      .normalize('NFC')
      .replace(/\s*[([](feat|from)[^)\]]*[)\]]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  return { ...orig, cleanText: fake };
});

import { ImportRefusedError, importCatalog } from '../../../../scripts/import-catalog';

// Cutting clips and scrypt are slow on a busy computer.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const repoRoot = path.resolve(__dirname, '../../../..');
const sourceWav = path.join(repoRoot, 'catalog', 'sources', 'test_0001.wav');
const haveSource = existsSync(sourceWav);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffmpegOk = spawnSync(ffmpeg, ['-version']).status === 0;
const root = mkdtempSync(path.join(tmpdir(), 'tune-import-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function entry(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    title: `Song ${id}`,
    aliases: [],
    artists: ['Artist'],
    language: 'English',
    year: 2000,
    packs: ['test'],
    source: 'sources/a.wav',
    clipStart: 1,
    rights: { holder: 'test', reference: 'test' },
    ...over,
  };
}
let n = 0;
function setup(entries: unknown[], withSource = true): { catalogPath: string; clipsDir: string; dir: string } {
  const dir = path.join(root, `c${n++}`);
  mkdirSync(path.join(dir, 'sources'), { recursive: true });
  if (withSource && haveSource) cpSync(sourceWav, path.join(dir, 'sources', 'a.wav'));
  const catalogPath = path.join(dir, 'songs.json');
  writeFileSync(catalogPath, `${JSON.stringify(entries, null, 2)}\n`);
  return { catalogPath, clipsDir: path.join(dir, 'clips'), dir };
}
const quiet = { log: () => undefined, warn: () => undefined };
beforeAll(() => {
  if (!haveSource || !ffmpegOk) console.warn('skipping ffmpeg-dependent import tests: ffmpeg or test sources missing');
});

describe('import refusals', () => {
  it('refuses a song with no rights entry and cuts nothing', async () => {
    const { catalogPath, clipsDir } = setup([entry('s1'), entry('s2', { rights: undefined })]);
    await expect(importCatalog({ catalogPath, clipsDir, ...quiet })).rejects.toThrow(/s2: no rights entry/);
    expect(existsSync(clipsDir)).toBe(false);
  });

  it('refuses empty holder or reference', async () => {
    for (const rights of [{ holder: '', reference: 'x' }, { holder: 'x', reference: '  ' }]) {
      const { catalogPath, clipsDir } = setup([entry('s1', { rights })]);
      await expect(importCatalog({ catalogPath, clipsDir, ...quiet })).rejects.toBeInstanceOf(ImportRefusedError);
    }
  });

  it('refuses invalid entries and duplicate ids', async () => {
    const { catalogPath, clipsDir } = setup([entry('s1', { artists: [] }), entry('s2'), entry('s2')]);
    await expect(importCatalog({ catalogPath, clipsDir, ...quiet })).rejects.toThrow(/duplicate id/);
  });

  it('refuses a title that cleans to nothing unless an alias saves it', async () => {
    const bad = setup([entry('s1', { title: '(feat. X)', aliases: ['!!!'] })]);
    await expect(importCatalog({ ...bad, ...quiet })).rejects.toThrow(/cleans to an empty string/);
    const ok = setup([entry('s1', { title: '???', aliases: ['Question Marks'] })], false);
    await expect(importCatalog({ ...ok, ...quiet })).resolves.toBeDefined(); // missing source is only a warning
  });

  it('warns and skips when a source file is missing', async () => {
    const { catalogPath, clipsDir } = setup([entry('s1', { source: 'sources/nope.wav' })]);
    const warnings: string[] = [];
    const r = await importCatalog({ catalogPath, clipsDir, log: () => undefined, warn: (m) => warnings.push(m) });
    expect(r.missingSources).toEqual(['s1']);
    expect(warnings[0]).toMatch(/source file missing/);
    expect(JSON.parse(readFileSync(catalogPath, 'utf8'))[0]).not.toHaveProperty('clipKey');
  });
});

describe.skipIf(!haveSource || !ffmpegOk)('import with ffmpeg', () => {
  it('cuts clips with random keys, writes them back and is idempotent', async () => {
    const { catalogPath, clipsDir } = setup([entry('s1'), entry('s2', { title: 'Another' })]);
    const r1 = await importCatalog({ catalogPath, clipsDir, ...quiet });
    expect(r1.cut).toEqual(['s1', 's2']);
    const songs = JSON.parse(readFileSync(catalogPath, 'utf8')) as { id: string; clipKey: string; title: string }[];
    const keys = songs.map((s) => s.clipKey);
    for (const [i, key] of keys.entries()) {
      expect(key).toMatch(/^[0-9a-f]{16,}$/);
      expect(key).not.toContain(songs[i]?.id ?? '');
      expect(existsSync(path.join(clipsDir, `${key}.mp3`))).toBe(true);
    }
    expect(new Set(keys).size).toBe(2);
    expect(readdirSync(clipsDir).sort()).toEqual(keys.map((k) => `${k}.mp3`).sort());

    const before = readFileSync(catalogPath, 'utf8');
    const r2 = await importCatalog({ catalogPath, clipsDir, ...quiet });
    expect(r2.cut).toEqual([]);
    expect(r2.skipped).toEqual(['s1', 's2']);
    expect(readFileSync(catalogPath, 'utf8')).toBe(before);
  });

  it('keys differ between runs on the same input', async () => {
    const a = setup([entry('s1')]);
    const b = setup([entry('s1')]);
    await importCatalog({ ...a, ...quiet });
    await importCatalog({ ...b, ...quiet });
    const ka = (JSON.parse(readFileSync(a.catalogPath, 'utf8')) as { clipKey: string }[])[0]?.clipKey;
    const kb = (JSON.parse(readFileSync(b.catalogPath, 'utf8')) as { clipKey: string }[])[0]?.clipKey;
    expect(ka).not.toBe(kb);
  });

  it('re-cuts a missing clip file under its existing key', async () => {
    const { catalogPath, clipsDir } = setup([entry('s1', { clipKey: 'deadbeefdeadbeefdeadbeef' })]);
    const r = await importCatalog({ catalogPath, clipsDir, ...quiet });
    expect(r.cut).toEqual(['s1']);
    expect(existsSync(path.join(clipsDir, 'deadbeefdeadbeefdeadbeef.mp3'))).toBe(true);
  });

  it('writes 30 second stereo 44.1k mp3 with no title, artist or video stream', async () => {
    const { catalogPath, clipsDir } = setup([entry('s1', { title: 'Secret Title', artists: ['Secret Artist'] })]);
    await importCatalog({ catalogPath, clipsDir, ...quiet });
    const key = (JSON.parse(readFileSync(catalogPath, 'utf8')) as { clipKey: string }[])[0]?.clipKey ?? '';
    const file = path.join(clipsDir, `${key}.mp3`);
    // ffmpeg itself reports the streams on stderr and writes the tags to stdout, so ffprobe is not needed.
    const probe = spawnSync(ffmpeg, ['-hide_banner', '-i', file, '-f', 'ffmetadata', '-'], { encoding: 'utf8' });
    expect(probe.status).toBe(0);
    const input = probe.stderr.split('Output #0')[0] ?? '';
    const streams = input.match(/Stream #0:\d.*/g) ?? [];
    expect(streams).toHaveLength(1);
    expect(streams[0]).toMatch(/Audio: mp3.*44100 Hz, stereo/);
    const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(input) ?? [];
    expect(Math.abs(Number(h) * 3600 + Number(m) * 60 + Number(s) - 30)).toBeLessThan(0.1);
    expect(probe.stdout).not.toMatch(/^(title|artist|album|comment|date|genre|track)=/im);
    const bytes = readFileSync(file).toString('latin1');
    expect(bytes).not.toContain('Secret Title');
    expect(bytes).not.toContain('Secret Artist');
  });

  it('refuses a start that leaves less than a full clip', async () => {
    const { catalogPath, clipsDir } = setup([entry('s1', { clipStart: 20 })]);
    await expect(importCatalog({ catalogPath, clipsDir, ...quiet })).rejects.toThrow(/s1: the song has less than 30 seconds/);
    expect(readdirSync(clipsDir)).toEqual([]);
  });
});
