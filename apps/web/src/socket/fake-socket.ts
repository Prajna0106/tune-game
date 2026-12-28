import {
  DEFAULT_SETTINGS,
  MIN_PLAYERS,
  REVEAL_MS,
  START_LEAD_MS,
  type Ack,
  type ChatMessage,
  type ClientToServerEvents,
  type ErrorCode,
  type Mask,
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

const FAKE_CODE = 'TUNE42';
const FAKE_LATENCY_MS = 40;
const ME = 'me';
const FAKE_POINTS = 430;
const BOT_POINTS = 380;
const BOT_WRONG_AT_MS = 4_000;
const BOT_CORRECT_AT_MS = 8_000;
const SCENE_ELAPSED_MS = 8_000;
const CLOSE_DISTANCE = 2;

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
];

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

  private code = FAKE_CODE;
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
  private clipFailed = false;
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
      { id: 'round', label: 'Round playing' },
      { id: 'loading', label: 'Loading clip' },
      { id: 'blocked', label: 'Sound blocked' },
      { id: 'clip-failed', label: 'Clip failed' },
      { id: 'dj', label: 'You are the DJ' },
      { id: 'got-it', label: 'You got it' },
      { id: 'close', label: 'Close guess' },
      { id: 'away', label: 'Player disconnected' },
      { id: 'mid-join', label: 'Joined mid-round' },
      { id: 'lost', label: 'Lost connection' },
      { id: 'reveal', label: 'Reveal' },
      { id: 'results', label: 'Results (host)' },
      { id: 'results-guest', label: 'Results (guest)' },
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
    this.meCorrect = null;
    this.clipFailed = false;
    this.notice = null;
    this.reveal = null;
    this.results = null;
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

  private state(): PublicState {
    const round: PublicState['round'] =
      this.phase === 'lobby' || this.phase === 'finished'
        ? null
        : {
            roundId: this.roundId,
            index: this.roundNo,
            total: this.settings.songCount,
            startAt: this.startAt,
            endAt: this.endAt,
            mask: this.phase === 'reveal' ? null : fakeMask(this.song.title, this.shown),
            language: this.startAt ? this.song.language : null,
            decade: this.startAt ? this.song.decade : null,
            djId: null,
            ...(this.phase === 'preparing' || this.phase === 'playing' ? { clipUrl: '/fake-clip.mp3' } : {}),
          };
    return {
      code: this.code,
      hostId: this.hostId,
      settings: this.settings,
      phase: this.phase,
      players: this.players.map((p) => ({ ...p })),
      round,
      reveal: this.reveal,
      results: this.results,
      you: { playerId: ME, correct: this.meCorrect, clipFailed: this.clipFailed },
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
    if (this.roundNo > Math.min(this.settings.songCount, SONGS.length)) return this.finish();
    this.song = SONGS[(this.roundNo - 1) % SONGS.length] as FakeSong;
    this.roundId = this.nextId('round');
    this.phase = 'preparing';
    this.startAt = null;
    this.endAt = null;
    this.shown = 0;
    this.meCorrect = null;
    this.clipFailed = false;
    this.reveal = null;
    this.correctCount = 0;
    this.roundPoints = new Map();
    this.players = this.players.map((p) => ({ ...p, correct: false }));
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
    at(BOT_CORRECT_AT_MS, () => this.botCorrect('meera', BOT_POINTS));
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
    bot.score += points;
    this.roundPoints.set(id, points);
    this.correctCount += 1;
    this.trigger('round:playerCorrect', { playerId: id, place: this.correctCount });
    this.pushState();
  }

  private guess(text: string, ack: unknown): void {
    const done = (r: Ack<Record<string, never>>) => this.later(() => (ack as (r: Ack<Record<string, never>>) => void)(r), FAKE_LATENCY_MS);
    if (this.phase !== 'playing') return done({ ok: false, code: 'WRONG_PHASE' });
    done({ ok: true, data: {} });
    const msg = (scope: ChatMessage['scope']): ChatMessage => ({ id: this.nextId('m'), playerId: ME, text, scope });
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
        }
        this.meCorrect = { points: FAKE_POINTS, title: this.song.title };
        this.roundPoints.set(ME, FAKE_POINTS);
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
    const nextAt = Date.now() + REVEAL_MS;
    const scores = this.players.map((p) => ({ playerId: p.id, points: this.roundPoints.get(p.id) ?? 0, total: p.score }));
    const { language: _l, decade: _d, ...song } = this.song;
    this.reveal = { song, scores, nextAt };
    this.trigger('round:end', { song, scores, nextAt });
    this.later(() => this.nextRound(), REVEAL_MS);
  }

  private finish(): void {
    this.phase = 'finished';
    const ranked = [...this.players]
      .sort((a, b) => b.score - a.score)
      .map((p, i, all) => ({
        playerId: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        rank: i > 0 && all[i - 1]?.score === p.score ? i : i + 1,
      }));
    const songs = SONGS.slice(0, Math.min(this.settings.songCount, SONGS.length)).map(({ language: _l, decade: _d, ...s }) => s);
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

  private chatSeed(): void {
    const lines: [string, string, ChatMessage['scope']][] = [
      ['ravi', 'hello!', 'all'],
      ['meera', 'tum hi ho?', 'all'],
    ];
    lines.forEach(([playerId, text, scope]) =>
      this.trigger('chat:message', { id: this.nextId('m'), playerId, text, scope }),
    );
  }

  private playingScene(opts: { late?: boolean; hang?: boolean } = {}): void {
    this.roundNo = 3;
    this.song = SONGS[1] as FakeSong;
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
      case 'lobby-guest':
        break;
      case 'lobby-alone':
        this.players = this.players.slice(0, 1);
        break;
      case 'too-few':
        this.players = this.players.slice(0, 1);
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
      case 'dj': {
        const me = this.players.find((p) => p.id === ME);
        if (me) me.isDj = true;
        this.playingScene();
        return;
      }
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
        this.playingScene();
        this.later(() => {
          this.connected = false;
          this.connListeners.forEach((l) => l('reconnecting'));
        }, FAKE_LATENCY_MS * 4);
        return;
      case 'reveal': {
        this.playingScene();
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
        this.settings.songCount = SONGS.length;
        this.finish();
        break;
      case 'kicked':
        return this.trigger('room:kicked');
      default:
        break;
    }
    this.pushState();
  }
}
