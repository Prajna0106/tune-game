import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CatalogEntry } from '@tune/shared';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createJsonCatalogRepository } from './json-repository';
import { migrate } from './postgres';
import { createPostgresCatalogRepository } from './postgres-repository';
import { createTestSchema, testDatabaseUrl } from './test-db';
import type { CatalogRepository } from './types';

function song(id: string, over: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    id,
    title: `Title ${id}`,
    aliases: ['तुम ही हो', 'quote " \' , {brace} \\'],
    artists: ['One', 'Two'],
    language: 'Hindi',
    year: 2012,
    packs: ['a', 'b'],
    source: null,
    clipStart: 42.5,
    artworkUrl: null,
    youtubeId: null,
    disabled: false,
    rights: { holder: 'Holder', reference: 'REF-1' },
    ...over,
  };
}

/** The same cases for both kinds of storage. `create` gives an empty repository. */
function repositoryCases(create: () => Promise<CatalogRepository>): void {
  let repo: CatalogRepository;
  beforeAll(async () => {
    repo = await create();
  });

  it('starts empty, then returns songs as they were saved, in the order they were added', async () => {
    expect(await repo.loadAll()).toEqual([]);
    const full = song('z1', {
      source: 'sources/z1.wav',
      clipKey: 'abcdef0123456789',
      artworkUrl: 'https://art.test/1.jpg',
      youtubeId: 'abcdefghijk',
      disabled: true,
      rights: { holder: 'H', reference: 'R', expiresOn: '2030-01-31' },
    });
    await repo.insert(full);
    await repo.insert(song('a2', { aliases: [], packs: [] }));
    expect(await repo.loadAll()).toEqual([full, song('a2', { aliases: [], packs: [] })]);
  });

  it('updates one song and leaves the others alone', async () => {
    const changed = song('a2', { title: "Robert'); DROP TABLE songs;--", clipKey: '0123456789abcdef', clipStart: 0 });
    await repo.update(changed);
    const all = await repo.loadAll();
    expect(all.map((e) => e.id)).toEqual(['z1', 'a2']);
    expect(all[1]).toEqual(changed);
  });

  it('can take an end date away again', async () => {
    const before = (await repo.loadAll())[0];
    if (!before) throw new Error('song missing');
    await repo.update({ ...before, rights: { holder: 'H', reference: 'R' } });
    expect((await repo.loadAll())[0]?.rights).toEqual({ holder: 'H', reference: 'R' });
  });

  it('refuses a taken id and an unknown id', async () => {
    await expect(repo.insert(song('a2'))).rejects.toThrow(/already exists/);
    await expect(repo.update(song('nope'))).rejects.toThrow(/does not exist/);
    expect(await repo.loadAll()).toHaveLength(2);
  });

  it('keeps every one of many writes made at once', async () => {
    const ids = Array.from({ length: 20 }, (_, i) => `many-${i}`);
    await Promise.all(ids.map((id) => repo.insert(song(id))));
    await Promise.all(ids.map((id) => repo.update(song(id, { title: `New ${id}` }))));
    const titles = new Map((await repo.loadAll()).map((e) => [e.id, e.title]));
    for (const id of ids) expect(titles.get(id)).toBe(`New ${id}`);
  });
}

describe('JSON repository', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tune-repo-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'songs.json');

  describe('shared cases', () => {
    repositoryCases(async () => {
      writeFileSync(file, '[]');
      return createJsonCatalogRepository(file);
    });
  });

  it('leaves no temporary files behind and stays readable by people', () => {
    expect(readdirSync(dir)).toEqual(['songs.json']);
    expect(readFileSync(file, 'utf8')).toMatch(/^\[\n {2}\{\n {4}"id": "z1"/);
  });

  it('keeps extra keys that a person added to the file', async () => {
    const other = path.join(dir, 'extra.json');
    writeFileSync(other, JSON.stringify([{ ...song('s1'), note: 'ask the label' }]));
    await createJsonCatalogRepository(other).update(song('s1', { title: 'Changed' }));
    expect(JSON.parse(readFileSync(other, 'utf8'))).toEqual([{ ...song('s1', { title: 'Changed' }), note: 'ask the label' }]);
  });

  it('does not touch a file it cannot read', async () => {
    const bad = path.join(dir, 'bad.json');
    writeFileSync(bad, '{oops');
    const repo = createJsonCatalogRepository(bad);
    await expect(repo.loadAll()).rejects.toThrow(/Cannot read catalogue/);
    await expect(repo.insert(song('s1'))).rejects.toThrow(/Cannot read catalogue/);
    expect(readFileSync(bad, 'utf8')).toBe('{oops');
  });
});

describe.skipIf(!testDatabaseUrl)('Postgres repository (needs TEST_DATABASE_URL)', () => {
  let pool: pg.Pool;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    ({ pool, drop } = await createTestSchema());
  });
  afterAll(() => drop());

  it('migrates once, however often and however many servers start together', async () => {
    await Promise.all([migrate(pool), migrate(pool), migrate(pool)]);
    await migrate(pool);
    const { rows } = await pool.query('SELECT version FROM schema_migrations ORDER BY version');
    expect(rows).toEqual([{ version: 1 }, { version: 2 }]);
  });

  describe('shared cases', () => {
    repositoryCases(async () => createPostgresCatalogRepository(pool));
  });

  it('keeps the data when it migrates again', async () => {
    const before = await createPostgresCatalogRepository(pool).loadAll();
    await migrate(pool);
    expect(await createPostgresCatalogRepository(pool).loadAll()).toEqual(before);
  });

  it('insertIfMissing leaves a song that is already there alone', async () => {
    const repo = createPostgresCatalogRepository(pool);
    expect(await repo.insertIfMissing(song('a2', { title: 'Other' }))).toBe(false);
    expect(await repo.insertIfMissing(song('fresh'))).toBe(true);
    expect((await repo.loadAll()).find((e) => e.id === 'a2')?.title).not.toBe('Other');
  });

  it('skips a bad row and logs its id, not its content', async () => {
    const warnings: string[] = [];
    const repo = createPostgresCatalogRepository(pool, (m) => warnings.push(m));
    const good = await repo.loadAll();
    await repo.insert(song('broken'));
    await pool.query(`UPDATE songs SET artists = '{}', title = 'Secret Title' WHERE id = 'broken'`);
    expect(await repo.loadAll()).toEqual(good);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('broken');
    expect(warnings[0]).toContain('artists');
    expect(warnings[0]).not.toContain('Secret Title');
  });
});
