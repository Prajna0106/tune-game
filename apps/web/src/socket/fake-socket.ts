import {
  DEFAULT_SETTINGS,
  DJ_SCORE_SHARE,
  MIN_PLAYERS,
  PICKING_MS,
  REACTION_EMOJIS,
  REVEAL_MS,
  SCORE_ARTIST_BONUS,
  START_LEAD_MS,
  rankPlayers,
  votesNeeded,
  type Ack,
  type ChatMessage,
  type ClientToServerEvents,
  type ErrorCode,
  type Mask,
  type PackCount,
  type PublicPlayer,
  type PublicState,
  type RevealedSong,
  type ServerToClientEvents,
  type Settings,
} from '@tune/shared';
import type { FakeAudio } from '../fake/fake-audio';
import type { FakeControls, FakeScene } from '../fake/fake-controls';
import type { ConnectionStatus, GameSocket } from './game-socket';

type AnyHandler = (...args: unknown[]) => void;
type Pt = { id: string; name: string; avatar: number };

const FAKE_CODES = ['TUNE42', 'TUNE43'] as const;
const FAKE_LATENCY_MS = 40;
const ME = 'me';
const FAKE_POINTS = 430;
const BOT_POINTS = 380;
const BOT_WRONG_AT_MS = 4_000;
const BOT_CORRECT_AT_MS = 8_000;
const SCENE_ELAPSED_MS = 8_000;
const CLOSE_DISTANCE = 2;
const BOT_VOTE_MS = 900;
const KICK_VOTES_MIN = 2;
const BOT_PICK_MS = 3_000;
const BOT_REACTION_MS = 700;
const SCENE_SONG = 1; // index in SONGS
const LONG_SONG = 3;
const LONG_TITLE_SONG = 4;
const LONG_HINDI_SONG = 5;
const PACKS: PackCount[] = [
  { id: 'hindi', count: 46 },
  { id: 'english', count: 58 },
  { id: 'tamil', count: 21 },
  { id: '1990s', count: 17 },
  { id: '2010s', count: 63 },
  { id: 'film-songs', count: 34 },
  { id: 'party', count: 4 },
];
const ALL_SONGS_COUNT = 132;

const BOTS: Pt[] = [
  { id: 'asha', name: 'Asha', avatar: 6 },
  { id: 'ravi', name: 'Ravi', avatar: 1 },
  { id: 'meera', name: 'Meera', avatar: 2 },
  { id: 'sam', name: 'Sam', avatar: 9 },
];

type FakeSong = RevealedSong & { language: string; decade: string };
const SONGS: FakeSong[] = [
  {
    id: 's1',
    title: 'चाँद तारे',
    artists: ['The Test Tones'],
    year: 2012,
    artworkUrl: null,
    youtubeId: 'M7lc1UVf-VE',
    language: 'Hindi',
    decade: '2010s',
  },
  {
    id: 's2',
    title: 'Neon Rain',
    artists: ['Sine Wave Society'],
    year: 2019,
    artworkUrl: null,
    youtubeId: null,
    language: 'English',
    decade: '2010s',
  },
  {
    id: 's3',
    title: 'Sunday Chai, Slowly',
    artists: ['Test Orchestra', 'Guest Clip'],
    year: 1994,
    artworkUrl: null,
    youtubeId: 'M7lc1UVf-VE',
    language: 'English',
    decade: '1990s',
  },
  {
    id: 's4',
    title: 'Supercalifragilisticexpialidocious',
    artists: ['Test Orchestra'],
    year: 1964,
    artworkUrl: null,
    youtubeId: null,
    language: 'English',
    decade: '1960s',
  },
  {
    id: 'fake-5',
    title: 'The Night We Danced Around the Old Radio Until the Batteries Ran Out Again',
    artists: ['The Test Tones', 'Sine Wave Society'],
    year: 1998,
    artworkUrl: null,
    youtubeId: null,
    language: 'English',
    decade: '1990s',
  },
  {
    id: 'fake-6',
    title: 'बारिश की रात में हम दोनों फिर मिले थे पुराने स्टेशन के पास',
    artists: ['Test Orchestra'],
    year: 2004,
    artworkUrl: null,
    youtubeId: null,
    language: 'Hindi',
    decade: '2000s',
  },
];
/** Songs in a scripted game. The long titles are only for their own scenes. */
const GAME_SONGS = SONGS.slice(0, LONG_SONG);

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const PUNCT = /^[\p{P}\p{S}]+$/u;

function clean(s: string): string {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j] ?? 0;
      row[j] = Math.min((row[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length] ?? 0;
}

/** Mask for the fake songs. `shown` is the number of hint letters revealed, every other letter. */
export function fakeMask(title: string, shown: number): Mask {
  let hideable = 0;
  return title.split(' ').map((word) =>
    Array.from(segmenter.segment(word), (s) => s.segment).map((ch) => {
      if (PUNCT.test(ch)) return ch;
      const index = hideable++;
      return index % 2 === 0 && index / 2 < shown ? ch : null;
    }),
  );
}

export class FakeSocket implements GameSocket {
  connected = false;
  readonly controls: FakeControls;

  private handlers = new Map<string, Set<AnyHandler>>();
  private connListeners = new Set<(s: ConnectionStatus) => void>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private idCounter = 0;

  private code: string = FAKE_CODES[0];
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private players: PublicPlayer[] = [];
  private hostId = ME;
  private phase: PublicState['phase'] = 'lobby';
  private roundNo = 0;
  private song: FakeSong = SONGS[0] as FakeSong;
  private roundId = '';
  private startAt: number | null = null;
  private endAt: number | null = null;
  private shown = 0;
  private meCorrect: { points: number; title: string } | null = null;
  private meArtist: { points: number; name: string } | null = null;
  private votedSkip = false;
  private votedKick: string[] = [];
  private skipVotes = 0;
  private djId: string | null = null;
  private picking: PublicState['picking'] = null;
  private clipFailed = false;
  private knowsAnswer = false;
  private notice: ErrorCode | null = null;
  private reveal: PublicState['reveal'] = null;
  private results: PublicState['results'] = null;
  private roundPoints = new Map<string, number>();
  private correctCount = 0;

  constructor(private readonly audio: FakeAudio) {
    const scenes: FakeScene[] = [
      { id: 'lobby-host', label: 'Lobby (host)' },
      { id: 'lobby-guest', label: 'Lobby (guest)' },
      { id: 'lobby-alone', label: 'Lobby (1 player)' },
      { id: 'lobby-dj', label: 'Lobby (DJ mode)' },
      { id: 'lobby-old-pack', label: 'Lobby (old pack, few songs)' },
      { id: 'picking-dj', label: 'Picking (you are the DJ)' },
      { id: 'picking', label: 'Picking (someone else)' },
      { id: 'round', label: 'Round playing' },
      { id: 'loading', label: 'Loading clip' },
      { id: 'blocked', label: 'Sound blocked' },
      { id: 'clip-failed', label: 'Clip failed' },
      { id: 'dj', label: 'You are the DJ' },
      { id: 'got-it', label: 'You got it' },
      { id: 'artist-open', label: 'Artist bonus: nothing done' },
      { id: 'artist', label: 'Artist bonus: title done' },
      { id: 'artist-done', label: 'Artist bonus: both done' },
      { id: 'votes', label: 'Votes in progress' },
      { id: 'reactions', label: 'Reactions' },
      { id: 'long-word', label: 'Very long word' },
      { id: 'long-title', label: 'Long title' },
      { id: 'long-hindi', label: 'Long Hindi title' },
      { id: 'long-own', label: 'Long title, you got it' },
      { id: 'streaks', label: 'Streaks, ties, long name' },
      { id: 'knows', label: 'You already know this one' },
      { id: 'game-picked', label: 'DJ: the game picked' },
      { id: 'close', label: 'Close guess' },
      { id: 'away', label: 'Player disconnected' },
      { id: 'mid-join', label: 'Joined mid-round' },
      { id: 'lost', label: 'Lost connection' },
      { id: 'replaced', label: 'Open in another tab' },
      { id: 'reveal', label: 'Reveal' },
      { id: 'reveal-last', label: 'Reveal (last song, tie)' },
      { id: 'results', label: 'Results (host)' },
      { id: 'results-guest', label: 'Results (guest)' },
      { id: 'results-tie', label: 'Results (tie)' },
      { id: 'too-few', label: 'Too few songs' },
      { id: 'clips-failed', label: 'Clips failed notice' },
      { id: 'kicked', label: 'Kicked' },
    ];
    this.controls = { scenes, jump: (id) => this.jump(id) };
  }

  // ---- GameSocket ----

  connect(): void {
    this.later(() => {
      this.connected = true;
      this.connListeners.forEach((l) => l('connected'));
    }, FAKE_LATENCY_MS);
  }
  disconnect(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    this.connected = false;
  }
  on<E extends keyof ServerToClientEvents>(event: E, handler: ServerToClientEvents[E]): void {
    const set = this.handlers.get(event) ?? new Set<AnyHandler>();
    set.add(handler as unknown as AnyHandler);
    this.handlers.set(event, set);
  }
  off<E extends keyof ServerToClientEvents>(event: E, handler: ServerToClientEvents[E]): void {
    this.handlers.get(event)?.delete(handler as unknown as AnyHandler);
  }
  onConnection(listener: (s: ConnectionStatus) => void): () => void {
    this.connListeners.add(listener);
    return () => this.connListeners.delete(listener);
  }

  emit<E extends keyof ClientToServerEvents>(event: E, ...args: Parameters<ClientToServerEvents[E]>): void {
    const a = args as unknown[];
    const ack = <T>(fn: unknown, r: Ack<T>) => this.later(() => (fn as (r: Ack<T>) => void)(r), FAKE_LATENCY_MS);
    const fail = (fn: unknown, code: ErrorCode) => ack(fn, { ok: false, code });
    const ok = (fn: unknown) => ack(fn, { ok: true, data: {} as Record<string, never> });

    switch (event) {
      case 'clock:ping':
        ack(a[1], { ok: true, data: { serverTime: Date.now() } });
        break;
      case 'room:create': {
        const p = a[0] as { name: string; avatar: number };
        this.resetRoom({ id: ME, name: p.name, avatar: p.avatar }, 'host');
        ack(a[1], { ok: true, data: { code: this.code, playerId: ME, sessionToken: 'fake-session-token-000000' } });
        this.later(() => this.pushState(), FAKE_LATENCY_MS * 2);
        this.joinBotsLater();
        break;
      }
      case 'room:join': {
        const p = a[0] as { code: string; name: string; avatar: number; sessionToken?: string };
        if (p.code === 'EMPTY2') return fail(a[1], 'ROOM_NOT_FOUND');
        if (p.code === 'FUUUU2') return fail(a[1], 'ROOM_FULL');
        // A saved session means a refresh or reconnect: keep the room as it is.
        if (!p.sessionToken || this.players.length === 0) this.resetRoom({ id: ME, name: p.name, avatar: p.avatar }, 'guest');
        ack(a[1], { ok: true, data: { playerId: ME, sessionToken: 'fake-session-token-000000' } });
        this.later(() => this.pushState(), FAKE_LATENCY_MS * 2);
        break;
      }
      case 'room:leave':
        this.clearTimers();
        this.changeRoom();
        break;
      case 'room:settings': {
        this.settings = { ...this.settings, ...(a[0] as Partial<Settings>) };
        ok(a[1]);
        this.later(() => this.pushState(), FAKE_LATENCY_MS);
        break;
      }
      case 'room:kick': {
        const { playerId } = a[0] as { playerId: string };
        this.players = this.players.filter((p) => p.id !== playerId);
        ok(a[1]);
        this.later(() => this.pushState(), FAKE_LATENCY_MS);
        break;
      }
      case 'room:voteKick': {
        const { playerId } = a[0] as { playerId: string };
        const target = this.players.find((p) => p.id === playerId);
        if (!target || playerId === ME) return fail(a[1], 'NOT_ALLOWED');
        this.votedKick = [...this.votedKick, playerId];
        target.kickVotes += 1;
        ok(a[1]);
        this.later(() => this.pushState(), FAKE_LATENCY_MS);
        break;
      }
      case 'round:voteSkip':
        if (this.phase !== 'playing' || this.votedSkip) return fail(a[1], 'NOT_ALLOWED');
        this.votedSkip = true;
        this.skipVotes += 1;
        ok(a[1]);
        this.later(() => this.pushState(), FAKE_LATENCY_MS);
        this.botsVoteSkip(this.roundId);
        break;
      case 'report:send':
        ok(a[1]);
        break;
      case 'reaction:send': {
        const { emoji } = a[0] as { emoji: string };
        this.later(() => this.trigger('reaction:show', { playerId: ME, emoji }), FAKE_LATENCY_MS);
        this.later(() => this.trigger('reaction:show', { playerId: 'ravi', emoji }), BOT_REACTION_MS);
        break;
      }
      case 'dj:pick': {
        if (this.phase !== 'picking' || this.djId !== ME) return fail(a[1], 'WRONG_PHASE');
        const { choice } = a[0] as { choice: number };
        ok(a[1]);
        this.later(() => this.startRound(GAME_SONGS[choice] as FakeSong), FAKE_LATENCY_MS);
        break;
      }
      case 'game:start': {
        if (this.players.length < MIN_PLAYERS) return fail(a[0], 'NOT_ALLOWED');
        ok(a[0]);
        this.startGame();
        break;
      }
      case 'game:again':
        ok(a[0]);
        this.phase = 'lobby';
        this.results = null;
        this.reveal = null;
        this.players = this.players.map((p) => ({ ...p, score: 0, streak: 0, correct: false }));
        this.later(() => this.pushState(), FAKE_LATENCY_MS);
        break;
      case 'chat:send':
        this.guess((a[0] as { text: string }).text, a[1]);
        break;
      default:
        break;
    }
  }

  // ---- internals ----

  private later(fn: () => void, ms: number): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }
  private clearTimers(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
  }
  private trigger<E extends keyof ServerToClientEvents>(event: E, ...args: Parameters<ServerToClientEvents[E]>): void {
    this.handlers.get(event)?.forEach((h) => h(...(args as unknown[])));
  }
  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter}`;
  }

  private player(p: Pt, extra: Partial<PublicPlayer> = {}): PublicPlayer {
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: 0,
      streak: 0,
      connected: true,
      isHost: false,
      isDj: false,
      correct: false,
      kickVotes: 0,
      ...extra,
    };
  }

  private resetRoom(me: Pt, role: 'host' | 'guest'): void {
    this.clearTimers();
    this.audio.stop();
    this.settings = { ...DEFAULT_SETTINGS };
    this.phase = 'lobby';
    this.hostId = role === 'host' ? ME : 'asha';
    this.players = [this.player(me, { isHost: role === 'host' })];
    if (role === 'guest') {
      this.players.unshift(this.player(BOTS[0] as Pt, { isHost: true }));
      this.players.push(this.player(BOTS[1] as Pt));
    }
    this.roundNo = 0;
    this.djId = null;
    this.votedKick = [];
    this.resetSong();
    this.notice = null;
    this.reveal = null;
    this.results = null;
  }

  /** Everything that belongs to one song. */
  private resetSong(): void {
    this.picking = null;
    this.startAt = null;
    this.endAt = null;
    this.shown = 0;
    this.meCorrect = null;
    this.meArtist = null;
    this.clipFailed = false;
    this.knowsAnswer = false;
    this.votedSkip = false;
    this.skipVotes = 0;
    this.reveal = null;
    this.correctCount = 0;
    this.roundPoints = new Map();
    this.players = this.players.map((p) => ({ ...p, correct: false }));
  }

  /** After leaving, the next room is another one, as with the real server. */
  private changeRoom(): void {
    this.code = this.code === FAKE_CODES[0] ? FAKE_CODES[1] : FAKE_CODES[0];
  }

  private joinBotsLater(): void {
    BOTS.slice(0, 3).forEach((bot, i) => {
      this.later(() => {
        if (this.phase !== 'lobby') return;
        this.players.push(this.player(bot));
        this.pushState();
      }, 1_500 * (i + 1));
    });
  }

  private total(): number {
    if (this.settings.mode === 'dj') return this.settings.turnsPerPlayer * this.players.length;
    return this.settings.songCount;
  }
  private catalog(): PublicState['lobby'] {
    if (this.phase !== 'lobby') return null;
    const chosen = PACKS.filter((p) => this.settings.packs.includes(p.id));
    const available = this.settings.packs.length === 0 ? ALL_SONGS_COUNT : chosen.reduce((n, p) => n + p.count, 0);
    return { packs: PACKS, available, needed: this.total() };
  }

  private state(): PublicState {
    const round: PublicState['round'] =
      this.phase === 'lobby' || this.phase === 'picking' || this.phase === 'finished'
        ? null
        : {
            roundId: this.roundId,
            index: this.roundNo,
            total: this.total(),
            startAt: this.startAt,
            endAt: this.endAt,
            mask: this.phase === 'reveal' ? null : fakeMask(this.song.title, this.shown),
            language: this.startAt ? this.song.language : null,
            decade: this.startAt ? this.song.decade : null,
            djId: this.djId,
            skipVotes: this.skipVotes,
            ...(this.phase === 'preparing' || this.phase === 'playing' ? { clipUrl: '/fake-clip.mp3' } : {}),
          };
    return {
      code: this.code,
      hostId: this.hostId,
      settings: this.settings,
      phase: this.phase,
      players: this.players.map((p) => ({ ...p, isDj: p.id === this.djId })),
      round,
      picking: this.phase === 'picking' ? this.picking : null,
      lobby: this.catalog(),
      votesNeeded: votesNeeded(this.players.filter((p) => p.connected).length),
      kickVotesNeeded: Math.max(KICK_VOTES_MIN, votesNeeded(this.players.filter((p) => p.connected).length)),
      reveal: this.reveal,
      results: this.results,
      you: {
        playerId: ME,
        correct: this.meCorrect,
        artist: this.meArtist,
        clipFailed: this.clipFailed,
        knowsAnswer: this.knowsAnswer,
        votedSkip: this.votedSkip,
        votedKick: this.votedKick,
      },
      notice: this.notice,
      serverTime: Date.now(),
    };
  }
  private pushState(): void {
    this.trigger('room:state', this.state());
  }

  // ---- scripted game ----

  private startGame(): void {
    this.roundNo = 0;
    this.players = this.players.map((p) => ({ ...p, score: 0, streak: 0 }));
    this.nextRound();
  }

  private nextRound(): void {
    this.roundNo += 1;
    if (this.settings.mode === 'dj') {
      if (this.roundNo > this.total()) return this.finish();
      return this.startPicking((this.players[(this.roundNo - 1) % this.players.length] as PublicPlayer).id);
    }
    this.djId = null;
    if (this.roundNo > Math.min(this.settings.songCount, GAME_SONGS.length)) return this.finish();
    this.startRound(GAME_SONGS[(this.roundNo - 1) % GAME_SONGS.length] as FakeSong);
  }

  private startPicking(djId: string): void {
    this.clearTimers();
    this.audio.stop();
    this.resetSong();
    this.djId = djId;
    this.phase = 'picking';
    const endAt = Date.now() + PICKING_MS;
    this.picking = { djId, endAt, index: this.roundNo, total: this.total() };
    this.pushState();
    if (djId === ME) {
      const choices = GAME_SONGS.map((s) => ({ title: s.title, artist: s.artists.join(', ') }));
      this.later(() => this.trigger('dj:choices', { choices, endAt }), FAKE_LATENCY_MS);
    }
    const pick = GAME_SONGS[this.roundNo % GAME_SONGS.length] as FakeSong;
    this.later(() => this.startRound(pick), djId === ME ? PICKING_MS : BOT_PICK_MS);
  }

  /** The other players agree with the vote: the song is replaced. In DJ mode the same DJ picks again. */
  private botsVoteSkip(roundId: string): void {
    this.later(() => {
      if (this.roundId !== roundId || this.phase !== 'playing') return;
      this.skipVotes += 1;
      this.pushState();
      if (this.skipVotes < votesNeeded(this.players.filter((p) => p.connected).length)) return this.botsVoteSkip(roundId);
      if (this.djId) return this.startPicking(this.djId);
      const next = GAME_SONGS[(GAME_SONGS.indexOf(this.song) + 1) % GAME_SONGS.length] as FakeSong;
      this.startRound(next);
    }, BOT_VOTE_MS);
  }

  private startRound(song: FakeSong): void {
    this.clearTimers();
    this.resetSong();
    this.song = song;
    this.roundId = this.nextId('round');
    this.phase = 'preparing';
    this.pushState();
    const roundId = this.roundId;
    this.later(() => this.trigger('round:prepare', { roundId, clipUrl: '/fake-clip.mp3' }), FAKE_LATENCY_MS);
    this.later(() => this.beginPlaying(roundId), 1_200);
  }

  private beginPlaying(roundId: string): void {
    this.startAt = Date.now() + START_LEAD_MS;
    this.endAt = this.startAt + this.settings.roundTimeMs;
    this.phase = 'playing';
    this.trigger('round:start', {
      roundId,
      startAt: this.startAt,
      endAt: this.endAt,
      mask: this.settings.hints ? fakeMask(this.song.title, 0) : null,
      language: this.song.language,
      decade: this.song.decade,
    });
    this.scriptBots(roundId, this.startAt);
  }

  private scriptBots(roundId: string, startAt: number, skipPast = 0): void {
    const total = this.settings.roundTimeMs;
    const at = (ms: number, fn: () => void) => {
      if (ms > skipPast) this.later(fn, Math.max(0, startAt + ms - Date.now()));
    };
    at(BOT_WRONG_AT_MS, () => {
      const m: ChatMessage = { id: this.nextId('m'), playerId: 'ravi', text: 'is it the one from that film?', scope: 'all' };
      this.trigger('chat:message', m);
    });
    const solver = this.djId === 'meera' ? 'ravi' : 'meera';
    at(BOT_CORRECT_AT_MS, () => {
      this.botCorrect(solver, BOT_POINTS);
      if (!this.meCorrect && this.djId !== ME) return;
      this.trigger('chat:message', { id: this.nextId('m'), playerId: solver, text: 'love this one', scope: 'solved' });
    });
    if (this.settings.hints) {
      [1, 2].forEach((stage) =>
        at(total * (stage === 1 ? 0.5 : 0.75), () => {
          this.shown = stage * 2;
          this.trigger('round:hint', { roundId, mask: fakeMask(this.song.title, this.shown) });
        }),
      );
    }
    at(total, () => this.endRound());
  }

  private botCorrect(id: string, points: number): void {
    const bot = this.players.find((p) => p.id === id);
    if (!bot || bot.correct) return;
    bot.correct = true;
    bot.streak += 1;
    bot.score += points;
    this.roundPoints.set(id, points);
    this.correctCount += 1;
    this.trigger('round:playerCorrect', { playerId: id, place: this.correctCount });
    this.pushState();
  }

  private guess(text: string, ack: unknown): void {
    const done = (r: Ack<Record<string, never>>) => this.later(() => (ack as (r: Ack<Record<string, never>>) => void)(r), FAKE_LATENCY_MS);
    if (this.phase !== 'playing') return done({ ok: false, code: 'WRONG_PHASE' });
    if (this.djId === ME) return done({ ok: false, code: 'NOT_ALLOWED' });
    done({ ok: true, data: {} });
    const msg = (scope: ChatMessage['scope']): ChatMessage => ({ id: this.nextId('m'), playerId: ME, text, scope });
    if (this.settings.guessMode === 'titleArtist' && !this.meArtist) {
      const name = this.song.artists.find((x) => clean(x) === clean(text));
      if (name) {
        this.later(() => {
          this.meArtist = { points: SCORE_ARTIST_BONUS, name };
          const me = this.players.find((p) => p.id === ME);
          if (me) me.score += SCORE_ARTIST_BONUS;
          this.roundPoints.set(ME, (this.roundPoints.get(ME) ?? 0) + SCORE_ARTIST_BONUS);
          this.trigger('guess:result', { result: 'artist', points: SCORE_ARTIST_BONUS, name });
          this.pushState();
        }, FAKE_LATENCY_MS);
        return;
      }
    }
    if (this.meCorrect) {
      this.later(() => this.trigger('chat:message', msg('solved')), FAKE_LATENCY_MS);
      return;
    }
    const guess = clean(text);
    const answer = clean(this.song.title);
    if (guess === answer) {
      this.later(() => {
        const me = this.players.find((p) => p.id === ME);
        if (me) {
          me.correct = true;
          me.score += FAKE_POINTS;
          me.streak += 1;
        }
        this.meCorrect = { points: FAKE_POINTS, title: this.song.title };
        this.roundPoints.set(ME, (this.roundPoints.get(ME) ?? 0) + FAKE_POINTS);
        this.correctCount += 1;
        this.trigger('guess:result', { result: 'correct', points: FAKE_POINTS, title: this.song.title });
        this.trigger('round:playerCorrect', { playerId: ME, place: this.correctCount });
        this.pushState();
      }, FAKE_LATENCY_MS);
      return;
    }
    this.later(() => {
      this.trigger('chat:message', msg('all'));
      if (guess.length > 0 && distance(guess, answer) <= CLOSE_DISTANCE) this.trigger('guess:result', { result: 'close' });
    }, FAKE_LATENCY_MS);
  }

  private endRound(): void {
    if (this.phase !== 'playing') return;
    this.audio.stop();
    this.phase = 'reveal';
    const dj = this.players.find((p) => p.id === this.djId);
    if (dj) {
      const others = this.players.filter((p) => p !== dj);
      const sum = others.reduce((n, p) => n + (this.roundPoints.get(p.id) ?? 0), 0);
      const share = Math.round((sum / Math.max(1, others.length)) * DJ_SCORE_SHARE);
      this.roundPoints.set(dj.id, share);
      dj.score += share;
    }
    const nextAt = Date.now() + REVEAL_MS;
    const scores = this.players.map((p) => ({ playerId: p.id, points: this.roundPoints.get(p.id) ?? 0, total: p.score }));
    const { language: _l, decade: _d, ...song } = this.song;
    this.reveal = { song, scores, nextAt };
    this.trigger('round:end', { song, scores, nextAt });
    this.later(() => this.nextRound(), REVEAL_MS);
  }

  private finish(): void {
    this.phase = 'finished';
    const ranked = rankPlayers(this.players).map((p) => ({
      playerId: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      rank: p.rank,
    }));
    const songs = GAME_SONGS.slice(0, this.total()).map(({ language: _l, decade: _d, ...s }) => s);
    this.results = { ranking: ranked, songs };
    this.trigger('game:end', this.results);
  }

  // ---- state switcher ----

  private seedRoom(role: 'host' | 'guest', withBots = true): void {
    this.clearTimers();
    this.resetRoom({ id: ME, name: 'You', avatar: 0 }, role);
    this.audio.setState('ready');
    this.audio.preloadMode = 'ok';
    this.audio.stop();
    if (role === 'host' && withBots) this.players.push(...BOTS.slice(0, 3).map((b) => this.player(b)));
    this.players.forEach((p, i) => (p.score = 900 - i * 180));
  }

  private tieScene(): void {
    const scores = [900, 720, 720, 360];
    const streaks = [3, 2, 10, 0];
    this.players = this.players.map((p, i) => ({
      ...p,
      name: p.id === 'asha' ? 'Wilhelmina Worth' : p.name,
      score: scores[i] ?? 0,
      streak: streaks[i] ?? 0,
    }));
  }

  private chatSeed(): void {
    const lines: [string, string, ChatMessage['scope']][] = [
      ['ravi', 'hello!', 'all'],
      ['meera', 'tum hi ho?', 'all'],
    ];
    lines.forEach(([playerId, text, scope]) =>
      this.trigger('chat:message', { id: this.nextId('m'), playerId, text, scope }),
    );
  }

  private playingScene(opts: { hang?: boolean; song?: number } = {}): void {
    this.roundNo = 3;
    this.song = SONGS[opts.song ?? SCENE_SONG] as FakeSong;
    this.roundId = this.nextId('round');
    this.phase = 'playing';
    this.shown = 1;
    this.startAt = Date.now() - SCENE_ELAPSED_MS;
    this.endAt = this.startAt + this.settings.roundTimeMs;
    this.settings.songCount = 10;
    if (opts.hang) this.audio.preloadMode = 'hang';
    this.pushState();
    this.later(() => this.chatSeed(), FAKE_LATENCY_MS * 2);
    this.scriptBots(this.roundId, this.startAt, SCENE_ELAPSED_MS);
  }

  private jump(id: string): void {
    const role = id === 'lobby-guest' || id === 'results-guest' ? 'guest' : 'host';
    this.seedRoom(role);
    if (!this.connected) {
      this.connected = true;
      this.connListeners.forEach((l) => l('connected'));
    }
    switch (id) {
      case 'lobby-host':
        break;
      case 'lobby-guest':
        this.players.forEach((p) => (p.kickVotes = p.id === 'ravi' ? 1 : 0));
        break;
      case 'lobby-alone':
        this.players = this.players.slice(0, 1);
        break;
      case 'too-few':
        this.settings.packs = ['party'];
        this.notice = 'TOO_FEW_SONGS';
        break;
      case 'clips-failed':
        this.notice = 'CLIPS_FAILED';
        break;
      case 'round':
      case 'mid-join':
        return this.playingScene();
      case 'loading':
        this.playingScene({ hang: true });
        this.startAt = null;
        this.endAt = null;
        this.phase = 'preparing';
        return this.pushState();
      case 'blocked':
        this.audio.setState('locked');
        return this.playingScene();
      case 'clip-failed':
        this.audio.preloadMode = 'fail';
        return this.playingScene();
      case 'lobby-dj':
        this.settings = { ...this.settings, mode: 'dj', guessMode: 'titleArtist', packs: ['hindi', '2010s'] };
        break;
      case 'lobby-old-pack':
        this.settings.packs = ['party', 'monsoon-hits'];
        break;
      case 'picking':
      case 'picking-dj':
        this.settings.mode = 'dj';
        this.roundNo = 2;
        return this.startPicking(id === 'picking' ? 'asha' : ME);
      case 'artist-open':
        this.settings.guessMode = 'titleArtist';
        return this.playingScene();
      case 'artist':
      case 'artist-done':
        this.settings.guessMode = 'titleArtist';
        this.meCorrect = { points: FAKE_POINTS, title: SONGS[SCENE_SONG]?.title ?? '' };
        if (id === 'artist-done') {
          this.meArtist = { points: SCORE_ARTIST_BONUS, name: SONGS[SCENE_SONG]?.artists[0] ?? '' };
        }
        this.players.forEach((p) => (p.correct = p.id === ME));
        return this.playingScene();
      case 'votes':
        this.skipVotes = 2;
        this.votedSkip = true;
        this.votedKick = ['ravi'];
        this.players.forEach((p) => (p.kickVotes = p.id === 'ravi' ? 2 : 0));
        return this.playingScene();
      case 'reactions': {
        this.playingScene();
        this.players.slice(0, 3).forEach((p, i) => {
          const emoji = REACTION_EMOJIS[i] as string;
          this.later(() => this.trigger('reaction:show', { playerId: p.id, emoji }), FAKE_LATENCY_MS * 3);
        });
        return;
      }
      case 'streaks':
        this.tieScene();
        return this.playingScene();
      case 'knows':
        this.clipFailed = true;
        this.knowsAnswer = true;
        return this.playingScene();
      case 'game-picked':
        this.settings.mode = 'dj';
        this.roundNo = 2;
        this.startPicking(ME);
        this.later(() => this.startRound(SONGS[SCENE_SONG] as FakeSong), FAKE_LATENCY_MS * 3);
        return;
      case 'long-word':
        return this.playingScene({ song: LONG_SONG });
      case 'long-title':
        return this.playingScene({ song: LONG_TITLE_SONG });
      case 'long-hindi':
        return this.playingScene({ song: LONG_HINDI_SONG });
      case 'long-own':
        this.settings.guessMode = 'titleArtist';
        this.meCorrect = { points: FAKE_POINTS, title: SONGS[LONG_TITLE_SONG]?.title ?? '' };
        this.meArtist = { points: SCORE_ARTIST_BONUS, name: SONGS[LONG_TITLE_SONG]?.artists[1] ?? '' };
        return this.playingScene({ song: LONG_TITLE_SONG });
      case 'got-it':
        this.meCorrect = { points: FAKE_POINTS, title: SONGS[1]?.title ?? '' };
        this.players.forEach((p) => (p.correct = p.id === ME || p.id === 'meera'));
        this.playingScene();
        this.later(() => {
          this.trigger('round:playerCorrect', { playerId: 'meera', place: 1 });
          this.trigger('round:playerCorrect', { playerId: ME, place: 2 });
          this.trigger('chat:message', { id: this.nextId('m'), playerId: 'meera', text: 'nice one', scope: 'solved' });
        }, FAKE_LATENCY_MS * 3);
        return;
      case 'close':
        this.playingScene();
        this.later(() => {
          this.trigger('chat:message', { id: this.nextId('m'), playerId: ME, text: 'neon rein', scope: 'all' });
          this.trigger('guess:result', { result: 'close' });
        }, FAKE_LATENCY_MS * 3);
        return;
      case 'away': {
        const sam = this.players.find((p) => p.id === 'ravi');
        if (sam) sam.connected = false;
        return this.playingScene();
      }
      case 'lost':
      case 'replaced':
        this.playingScene();
        this.later(() => {
          this.connected = false;
          this.connListeners.forEach((l) => l(id === 'replaced' ? 'replaced' : 'reconnecting'));
        }, FAKE_LATENCY_MS * 4);
        return;
      case 'reveal':
      case 'reveal-last': {
        if (id === 'reveal-last') this.tieScene();
        this.playingScene();
        if (id === 'reveal-last') {
          this.roundNo = this.settings.songCount;
          this.pushState();
        }
        this.later(() => {
          this.roundPoints = new Map([
            [ME, FAKE_POINTS],
            ['meera', BOT_POINTS],
          ]);
          this.players.forEach((p) => (p.score += this.roundPoints.get(p.id) ?? 0));
          this.endRound();
        }, FAKE_LATENCY_MS * 3);
        return;
      }
      case 'results':
      case 'results-guest':
      case 'results-tie':
        if (id === 'results-tie') this.tieScene();
        this.settings.songCount = SONGS.length;
        this.finish();
        break;
      case 'kicked':
        this.trigger('room:kicked');
        return this.changeRoom();
      default:
        break;
    }
    this.pushState();
  }
}
