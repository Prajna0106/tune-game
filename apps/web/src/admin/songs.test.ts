import { describe, expect, it } from 'vitest';
import { ADMIN_SOURCE_MAX_BYTES } from '@tune/shared';
import { checkSourceFile } from './source-file';
import {
  EMPTY_DRAFT,
  checkDraft,
  draftFromSong,
  matchesFilter,
  matchesSearch,
  packSummaries,
  togglePack,
} from './songs';
import { makeSong } from './test-helpers';

const good = draftFromSong(makeSong());

describe('song list', () => {
  it('counts only playable songs in a pack and marks packs under 50', () => {
    const full = Array.from({ length: 50 }, (_, i) => makeSong({ id: `f${i}`, packs: ['film'] }));
    const songs = [
      ...full,
      makeSong({ id: 'a', packs: ['film', 'hindi'] }),
      makeSong({ id: 'b', packs: ['hindi'], disabled: true }),
      makeSong({ id: 'c', packs: ['hindi'], hasClip: false }),
      makeSong({ id: 'd', packs: ['hindi'], expired: true }),
    ];
    expect(packSummaries(songs)).toEqual([
      { pack: 'hindi', playable: 1, total: 4, short: true },
      { pack: 'film', playable: 51, total: 51, short: false },
    ]);
  });

  it('filters by clip, disabled and rights', () => {
    const song = makeSong({ hasClip: false, disabled: true, expired: false });
    expect(matchesFilter(song, 'all')).toBe(true);
    expect(matchesFilter(song, 'noClip')).toBe(true);
    expect(matchesFilter(song, 'disabled')).toBe(true);
    expect(matchesFilter(song, 'expired')).toBe(false);
  });

  it('searches title, alias, artist, pack and year, in any order and script', () => {
    const song = makeSong({ title: 'तुम ही हो', aliases: ['Tum Hi Ho'], artists: ['Arijit'], packs: ['film'], year: 2013 });
    for (const text of ['', '  ', 'tum hi', 'arijit film', '2013 TUM', 'तुम']) expect(matchesSearch(song, text)).toBe(true);
    expect(matchesSearch(song, 'tum kishore')).toBe(false);
  });
});

describe('song form values', () => {
  it('turns text into the input the server expects', () => {
    const check = checkDraft({
      ...good,
      aliases: ' One \n\nTwo\nOne',
      artists: 'A, B and C\nD',
      packs: 'hindi, film,, hindi ',
      clipStart: '42.5',
      artworkUrl: ' ',
      youtubeId: '',
      expiresOn: '2030-01-31',
    });
    expect(check).toMatchObject({
      ok: true,
      input: {
        aliases: ['One', 'Two'],
        artists: ['A, B and C', 'D'],
        packs: ['hindi', 'film'],
        clipStart: 42.5,
        artworkUrl: null,
        youtubeId: null,
        rights: { expiresOn: '2030-01-31' },
      },
    });
  });

  it('gives each missing field its own message', () => {
    const check = checkDraft({ ...EMPTY_DRAFT, clipStart: '' });
    expect(check).toEqual({
      ok: false,
      errors: {
        title: 'Enter the title.',
        artists: 'Enter at least one artist.',
        language: 'Enter the language.',
        year: 'Enter the year as a number, such as 2012.',
        clipStart: 'Enter the start in seconds, 0 or more.',
        holder: 'Enter who holds the rights.',
        reference: 'Enter the contract or licence reference.',
      },
    });
  });

  it.each([
    ['title', { title: '!!!', aliases: '' }, 'aliases', /no letters or numbers/],
    ['year', { year: '1800' }, 'year', /from 1900/],
    ['late year', { year: '2200' }, 'year', /up to 2100/],
    ['half year', { year: '2012.5' }, 'year', /as a number/],
    ['negative start', { clipStart: '-1' }, 'clipStart', /0 or more/],
    ['huge start', { clipStart: '99999' }, 'clipStart', /36000 seconds or less/],
    ['long alias', { aliases: 'x'.repeat(201) }, 'aliases', /200 characters for each/],
    ['too many packs', { packs: Array.from({ length: 21 }, (_, i) => `p${i}`).join(',') }, 'packs', /up to 20/],
    ['http artwork', { artworkUrl: 'http://a.test/x.png' }, 'artworkUrl', /https/],
    ['YouTube address', { youtubeId: 'https://youtu.be/abc' }, 'youtubeId', /11 characters/],
    ['date', { expiresOn: '2030-13-45' }, 'expiresOn', /real date/],
  ] as const)('explains a wrong %s', (_name, change, field, message) => {
    const check = checkDraft({ ...good, ...change });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors[field]).toMatch(message);
  });

  it('adds and removes a pack', () => {
    expect(togglePack('hindi', 'film')).toBe('hindi, film');
    expect(togglePack('hindi, film', 'hindi')).toBe('film');
  });
});

describe('checkSourceFile', () => {
  it('takes the type from the name, in any case', () => {
    expect(checkSourceFile({ name: 'My song.v2.WAV', size: 10 })).toEqual({ ok: true, ext: 'wav' });
  });
  it.each([
    ['notes.txt', 10, /type wav/],
    ['noextension', 10, /type wav/],
    ['a.mp3', 0, /empty/],
    ['a.mp3', ADMIN_SOURCE_MAX_BYTES + 1, /201 MB. The limit is 200 MB/],
  ])('refuses %s of %d bytes', (name, size, problem) => {
    const check = checkSourceFile({ name, size });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.problem).toMatch(problem);
  });
});
