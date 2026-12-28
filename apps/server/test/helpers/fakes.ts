import type { Song } from '@tune/shared';
import type { SongStore } from '../../src/catalog/types';
import type { ClipService } from '../../src/clips/types';
import type { NewReport, ReportStore } from '../../src/reports/types';

const TITLES = [
  'Zebra Moonlight Anthem',
  'Quartz Harbor Lullaby',
  'Velvet Thunder Road',
  'Marmalade Skyline',
  'Obsidian Carousel',
  'Pelican Daydream Waltz',
  'Juniper Static Parade',
  'Wobbling Lantern Song',
  'Fjord Echo Machine',
  'Tangerine Cathedral',
];

export function makeSongs(n = TITLES.length): Song[] {
  return TITLES.slice(0, n).map((title, i) => {
    const k = String(i + 1).padStart(3, '0');
    return {
      id: `sng-test-${k}`,
      title,
      aliases: [`${title.split(' ')[0]} Alias${k}`],
      artists: [`Quillon Vale ${k}`],
      language: 'English',
      year: 1990 + i,
      packs: i % 2 === 0 ? ['even'] : ['odd'],
      clipKey: `ck${k}x9f3a7b2c`,
      artworkUrl: `https://art.test/art-${k}.jpg`,
      youtubeId: `ytTest${k}`,
      rights: { holder: 'test', reference: 'test' },
    };
  });
}

/** Every string that must never reach a guesser before round:end. */
export function secretsOf(song: Song): string[] {
  return [song.title, ...song.aliases, ...song.artists, song.id, song.youtubeId ?? '', song.artworkUrl ?? ''].filter(Boolean);
}

export type FakeSongs = SongStore & { disabled: Set<string> };

/** Picks in catalogue order, so a test knows which song comes next. */
export function makeSongStore(songs: Song[]): FakeSongs {
  const disabled = new Set<string>();
  const usable = (packs: readonly string[], exclude?: ReadonlySet<string>) =>
    songs.filter(
      (s) =>
        !disabled.has(s.id) && !exclude?.has(s.id) && (packs.length === 0 || s.packs.some((p) => packs.includes(p))),
    );
  return {
    disabled,
    count: (packs, _now, exclude) => usable(packs, exclude).length,
    pick: (packs, count, _now, exclude) => usable(packs, exclude).slice(0, count),
    get: (id) => songs.find((s) => s.id === id),
    isPlayable: (id) => usable([]).some((s) => s.id === id),
    packs: () => ['even', 'odd'].map((id) => ({ id, count: usable([id]).length })),
  };
}

export type FakeClips = ClipService & { failUrls: boolean; requested: string[] };
export function makeClips(): FakeClips {
  const clips: FakeClips = {
    failUrls: false,
    requested: [],
    async urlFor(clipKey, now) {
      clips.requested.push(clipKey);
      if (clips.failUrls) throw new Error('storage down');
      return `https://clips.test/${clipKey}.mp3?exp=${now + 120_000}&sig=test`;
    },
  };
  return clips;
}

export type FakeReports = Pick<ReportStore, 'add'> & { added: { report: NewReport; at: number }[] };
export function makeReports(): FakeReports {
  const added: FakeReports['added'] = [];
  return {
    added,
    async add(report, at) {
      added.push({ report, at });
    },
  };
}
