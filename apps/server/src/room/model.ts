import type {
  ErrorCode,
  HintPlan,
  Mask,
  Phase,
  RankedPlayer,
  RevealedSong,
  RoundScore,
  ServerEventName,
  ServerToClientEvents,
  Settings,
  Song,
} from '@tune/shared';
import type { ClipService } from '../clips/types';
import type { SongStore } from '../catalog/types';
import type { KeyedLimiter } from './rate-limit';
import type { Clock } from './clock';
import type { GameLogic } from './logic';
import type { RoomTimers } from './timers';

export type ServerPlayer = {
  id: string;
  sessionToken: string;
  name: string;
  avatar: number;
  score: number;
  streak: number;
  connected: boolean;
  socketId: string | null;
};

/** Server only. Never sent whole. */
export type ServerRound = {
  id: string;
  song: Song;
  /** 0-based */
  index: number;
  clipUrl: string | null;
  startAt: number | null;
  endAt: number | null;
  correct: Map<string, { at: number; points: number }>;
  ready: Set<string>;
  failed: Set<string>;
  /** Reported a failed clip after the song had started. They sit out, but the streak is not protected. */
  failedLate: Set<string>;
  hintPlan: HintPlan;
  mask: Mask | null;
  /** Set when round:start is sent. */
  decade: string | null;
};

export type RevealRecord = { song: RevealedSong; scores: RoundScore[]; nextAt: number };
export type ResultsRecord = { ranking: RankedPlayer[]; songs: RevealedSong[] };

export type Room = {
  code: string;
  hostId: string;
  settings: Settings;
  phase: Phase;
  players: Map<string, ServerPlayer>;
  round: ServerRound | null;
  roundIndex: number;
  queue: Song[];
  usedSongIds: Set<string>;
  playedSongs: Song[];
  lastReveal: RevealRecord | null;
  results: ResultsRecord | null;
  notice: ErrorCode | null;
  prepareFailures: number;
  kickedTokens: Set<string>;
  chatLimiter: KeyedLimiter;
  chatSeq: number;
  timers: RoomTimers;
  closed: boolean;
};

/** Delivers events to one player's socket. Implemented by the socket layer. */
export interface Net {
  emitTo<E extends ServerEventName>(
    player: ServerPlayer,
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0],
  ): void;
  /** Forget the socket binding of this player (leave, kick, room closed). */
  detach(player: ServerPlayer): void;
}

export interface RoomRegistry {
  get(code: string): Room | undefined;
  add(room: Room): void;
  remove(code: string): void;
  generateCode(): string;
  size(): number;
  all(): Room[];
}

export type Env = {
  clock: Clock;
  songs: SongStore;
  clips: ClipService;
  logic: GameLogic;
  random: () => number;
  net: Net;
  registry: RoomRegistry;
};

export function connectedPlayers(room: Room): ServerPlayer[] {
  return [...room.players.values()].filter((p) => p.connected);
}

/** Players who can still get this song right: connected and their clip did not fail. */
export function eligiblePlayers(room: Room): ServerPlayer[] {
  const failed = room.round?.failed;
  return connectedPlayers(room).filter((p) => !failed?.has(p.id));
}

export function revealSong(song: Song): RevealedSong {
  return {
    id: song.id,
    title: song.title,
    artists: [...song.artists],
    year: song.year,
    artworkUrl: song.artworkUrl ?? null,
    youtubeId: song.youtubeId ?? null,
  };
}

export function isInGame(room: Room): boolean {
  return (
    room.phase === 'picking' ||
    room.phase === 'preparing' ||
    room.phase === 'playing' ||
    room.phase === 'reveal'
  );
}
