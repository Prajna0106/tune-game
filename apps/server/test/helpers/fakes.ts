import { HINT_LETTER_FRACTIONS, HINT_STAGE_FRACTIONS, SCORE_BASE_MAX, SCORE_BASE_MIN, SCORE_FIRST_BONUS, SCORE_STREAK_CAP, SCORE_STREAK_STEP } from '@tune/shared';
import * as shared from '@tune/shared';
import type { Mask, Song } from '@tune/shared';
import type { SongStore } from '../../src/catalog/types';
import type { ClipService } from '../../src/clips/types';
import type { GameLogic } from '../../src/room/logic';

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

export function makeSongStore(songs: Song[]): SongStore {
  const inPacks = (s: Song, packs: readonly string[]) => packs.length === 0 || s.packs.some((p) => packs.includes(p));
  return {
    count: (packs, _now, exclude) => songs.filter((s) => inPacks(s, packs) && !exclude?.has(s.id)).length,
    pick: (packs, count, _now, exclude) =>
      songs.filter((s) => inPacks(s, packs) && !exclude.has(s.id)).slice(0, count),
    get: (id) => songs.find((s) => s.id === id),
    packs: () => [],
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

// ---- simple, faithful stand-ins for packages/shared logic (used only while that is not implemented) ----

const clean = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function lev(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return dp[a.length]![b.length]!;
}

const fakeLogic: GameLogic = {
  scoreGuess: ({ timeLeftMs, totalTimeMs, isFirst, correctInARow }) =>
    Math.max(SCORE_BASE_MIN, Math.round((SCORE_BASE_MAX * timeLeftMs) / totalTimeMs)) +
    (isFirst ? SCORE_FIRST_BONUS : 0) +
    SCORE_STREAK_STEP * Math.min(SCORE_STREAK_CAP, correctInARow - 1),
  rankPlayers: (players) => {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    return sorted.map((p, i) => ({
      ...p,
      rank: i > 0 && sorted[i - 1]!.score === p.score ? sorted.findIndex((q) => q.score === p.score) + 1 : i + 1,
    }));
  },
  checkGuess: (guess, target) => {
    const g = clean(guess);
    let best: 'correct' | 'close' | 'wrong' = 'wrong';
    for (const answer of [target.title, ...target.aliases]) {
      const a = clean(answer);
      const d = lev(g, a);
      if (d === 0) return 'correct';
      if (d === 1 && a.length >= 5) best = 'close';
    }
    return best;
  },
  createHintPlan: (title, random) => {
    const order = [...title].map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    return { order };
  },
  maskAt: (title, plan, elapsedMs, totalMs, hintsOn): Mask | null => {
    if (!hintsOn) return null;
    const frac = elapsedMs / totalMs;
    let stage = 0;
    HINT_STAGE_FRACTIONS.forEach((f, i) => {
      if (frac >= f) stage = i + 1;
    });
    const letters = [...title].filter((c) => /\p{L}|\p{N}/u.test(c)).length;
    const show = stage === 0 ? 0 : Math.floor(letters * HINT_LETTER_FRACTIONS[stage - 1]!);
    const shown = new Set(plan.order.filter((i) => /\p{L}|\p{N}/u.test([...title][i]!)).slice(0, show));
    let offset = 0;
    return title.split(' ').map((word) => {
      const row = [...word].map((c, i) => (shown.has(offset + i) ? c : null));
      offset += word.length + 1;
      return row;
    });
  },
  decadeLabel: (year) => `${Math.floor(year / 10) * 10}s`,
};

function sharedIsImplemented(): boolean {
  try {
    shared.scoreGuess({ timeLeftMs: 1, totalTimeMs: 1, isFirst: true, correctInARow: 1 });
    shared.checkGuess('a', { title: 'a', aliases: [] });
    shared.maskAt('abc', shared.createHintPlan('abc', () => 0.5), 0, 1, true);
    shared.rankPlayers([{ id: 'a', score: 1 }]);
    shared.decadeLabel(1990);
    return true;
  } catch {
    return false;
  }
}

/** Real shared logic once agent A is merged, simple fakes before that. */
export const testLogic: GameLogic = sharedIsImplemented()
  ? {
      scoreGuess: shared.scoreGuess,
      rankPlayers: shared.rankPlayers,
      checkGuess: shared.checkGuess,
      createHintPlan: shared.createHintPlan,
      maskAt: shared.maskAt,
      decadeLabel: shared.decadeLabel,
    }
  : fakeLogic;
