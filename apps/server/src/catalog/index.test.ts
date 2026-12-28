import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createSongStore } from './index';

const dir = mkdtempSync(path.join(tmpdir(), 'tune-catalog-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Over = Record<string, unknown>;
function entry(id: string, over: Over = {}): Record<string, unknown> {
  return {
    id,
    title: `Title ${id}`,
    aliases: ['Alias'],
    artists: ['Artist'],
    language: 'English',
    year: 2000,
    packs: ['a'],
    source: `sources/${id}.wav`,
    clipStart: 1,
    clipKey: `${id.replace(/\D/g, '').padStart(2, '0')}abcdef0123456789`,
    rights: { holder: 'test', reference: 'test' },
    ...over,
  };
}
function write(name: string, data: unknown): string {
  const p = path.join(dir, name);
  writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data));
  return p;
}
const NOW = Date.parse('2026-06-15T12:00:00Z');
const none = new Set<string>();

describe('createSongStore', () => {
  it('maps entries without source or file paths', () => {
    const store = createSongStore({ catalogPath: write('a.json', [entry('s1', { youtubeId: 'yt1' })]) });
    const song = store.get('s1');
    expect(song).toBeDefined();
    expect(song).not.toHaveProperty('source');
    expect(JSON.stringify(song)).not.toContain('sources/');
    expect(song?.youtubeId).toBe('yt1');
    expect(song?.clipKey).toBe('01abcdef0123456789');
  });

  it('hides disabled songs, songs with no clipKey and expired rights (boundary inclusive)', () => {
    const rights = (expiresOn: string) => ({ holder: 'h', reference: 'r', expiresOn });
    const store = createSongStore({
      catalogPath: write('b.json', [
        entry('s1'),
        entry('s2', { disabled: true }),
        entry('s3', { clipKey: undefined }),
        entry('s4', { rights: rights('2026-06-15T12:00:00Z') }), // exactly now: expired
        entry('s5', { rights: rights('2026-06-15T12:00:01Z') }), // one second left
        entry('s6', { rights: rights('2020-01-01') }),
      ]),
    });
    expect(store.count([], NOW)).toBe(2);
    expect(store.get('s2')).toBeUndefined();
    expect(store.get('s3')).toBeUndefined();
    expect(store.count([], Date.parse('2019-01-01'))).toBe(4); // earlier, s4 s5 s6 were still valid
    const ids = store.pick([], 10, NOW, none, () => 0).map((s) => s.id).sort();
    expect(ids).toEqual(['s1', 's5']);
  });

  it('treats a date-only expiresOn as ending at the start of that day', () => {
    const store = createSongStore({
      catalogPath: write('c.json', [entry('s1', { rights: { holder: 'h', reference: 'r', expiresOn: '2026-06-15' } })]),
    });
    expect(store.count([], Date.parse('2026-06-14T23:59:59Z'))).toBe(1);
    expect(store.count([], Date.parse('2026-06-15T00:00:00Z'))).toBe(0);
  });

  it('follows rights that end between two questions, in both directions of time', () => {
    const rights = (expiresOn: string) => ({ holder: 'h', reference: 'r', expiresOn });
    const store = createSongStore({
      catalogPath: write('n.json', [
        entry('s1', { rights: rights('2026-06-15T12:00:02Z') }),
        entry('s2', { rights: rights('2026-06-15T12:00:01Z') }),
        entry('s3'),
      ]),
    });
    const counts = (now: number) => [store.count([], now), store.packs(now)[0]?.count];
    expect(counts(NOW)).toEqual([3, 3]);
    expect(counts(NOW + 999)).toEqual([3, 3]);
    expect(counts(NOW + 1000)).toEqual([2, 2]);
    expect(counts(NOW + 2000)).toEqual([1, 1]);
    expect(counts(NOW)).toEqual([3, 3]);
  });

  it('filters by packs; empty packs means all; reports pack counts', () => {
    const store = createSongStore({
      catalogPath: write('d.json', [
        entry('s1', { packs: ['a', 'b'] }),
        entry('s2', { packs: ['b'] }),
        entry('s3', { packs: [] }),
      ]),
    });
    expect(store.count([], NOW)).toBe(3);
    expect(store.count(['a'], NOW)).toBe(1);
    expect(store.count(['a', 'b'], NOW)).toBe(2);
    expect(store.count(['zzz'], NOW)).toBe(0);
    expect(store.packs(NOW)).toEqual([
      { id: 'a', count: 1 },
      { id: 'b', count: 2 },
    ]);
  });

  it('excludes ids from count and pick', () => {
    const store = createSongStore({ catalogPath: write('e.json', [entry('s1'), entry('s2'), entry('s3')]) });
    const ex = new Set(['s2']);
    expect(store.count([], NOW, ex)).toBe(2);
    expect(store.pick([], 5, NOW, ex, () => 0.5).map((s) => s.id).sort()).toEqual(['s1', 's3']);
  });

  it('picks distinct songs using the injected random, and returns fewer when short', () => {
    const store = createSongStore({ catalogPath: write('f.json', ['s1', 's2', 's3', 's4'].map((i) => entry(i))) });
    const first = store.pick([], 3, NOW, none, () => 0).map((s) => s.id);
    expect(first).toEqual(['s1', 's2', 's3']);
    const last = store.pick([], 2, NOW, none, () => 0.999999).map((s) => s.id);
    expect(last).toEqual(['s4', 's1']);
    expect(new Set(store.pick([], 4, NOW, none, Math.random).map((s) => s.id)).size).toBe(4);
    expect(store.pick([], 99, NOW, none, Math.random)).toHaveLength(4);
    expect(store.pick([], 0, NOW, none, Math.random)).toEqual([]);
  });

  it('does not mutate the store when picking', () => {
    const store = createSongStore({ catalogPath: write('g.json', ['s1', 's2', 's3'].map((i) => entry(i))) });
    store.pick([], 3, NOW, none, () => 0.9);
    expect(store.pick([], 3, NOW, none, () => 0).map((s) => s.id)).toEqual(['s1', 's2', 's3']);
  });

  it('isPlayable is false for disabled, clipless, expired and unknown songs', () => {
    const store = createSongStore({
      catalogPath: write('l.json', [
        entry('s1'),
        entry('s2', { disabled: true }),
        entry('s3', { clipKey: undefined, source: null }),
        entry('s4', { rights: { holder: 'h', reference: 'r', expiresOn: '2020-01-01' } }),
      ]),
    });
    expect(['s1', 's2', 's3', 's4', 'nope'].filter((id) => store.isPlayable(id, NOW))).toEqual(['s1']);
  });

  it('put changes what players get at once', () => {
    const store = createSongStore({ catalogPath: write('m.json', [entry('s1'), entry('s2')]) });
    const old = store.entry('s1');
    if (!old) throw new Error('song missing');
    store.put({ ...old, disabled: true });
    expect(store.get('s1')).toBeUndefined();
    expect(store.isPlayable('s1', NOW)).toBe(false);
    expect(store.count([], NOW)).toBe(1);
    expect(store.entries().map((e) => e.id)).toEqual(['s1', 's2']); // still there for the admin
    store.put({ ...old, title: 'New title' });
    expect(store.get('s1')?.title).toBe('New title');
  });

  it('throws a clear error on a malformed or unreadable file', () => {
    expect(() => createSongStore({ catalogPath: write('h.json', '{not json') })).toThrow(/Cannot read catalogue/);
    expect(() => createSongStore({ catalogPath: write('i.json', [{ id: 'x' }]) })).toThrow(/malformed/);
    expect(() => createSongStore({ catalogPath: write('j.json', { not: 'an array' }) })).toThrow(/malformed/);
    expect(() => createSongStore({ catalogPath: write('k.json', [entry('s1'), entry('s1')]) })).toThrow(/duplicate id/);
    expect(() => createSongStore({ catalogPath: path.join(dir, 'missing.json') })).toThrow(/Cannot read catalogue/);
  });
});
