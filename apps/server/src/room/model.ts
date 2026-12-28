import {
  DISCONNECT_HOLD_MS,
  DJ_CHOICE_COUNT,
  MIN_PLAYERS,
  votesNeeded,
  type ErrorCode,
  type HintPlan,
  type Mask,
  type Phase,
  type RankedPlayer,
  type RevealedSong,
  type RoundScore,
  type ServerEventName,
  type ServerToClientEvents,
  type Settings,
  type Song,
} from '@tune/shared';
import type { ClipService } from '../clips/types';
import type { SongStore } from '../catalog/types';
import type { ReportStore } from '../reports/types';
import type { KeyedLimiter } from './rate-limit';
import type { Clock } from './clock';
import type { GameLogic } from './logic';
import type { RoomTimers } from './timers';

export type ServerPlayer = {
  id: string;
  sessionToken: string;
  /** Random id of the browser. Keeps a removed player out, and recognises one who left knowing the answer. */
  clientId: string | null;
  name: string;
  avatar: number;
  score: number;
  streak: number;
  connected: boolean;
  /** null while connected. */
  disconnectedAt: number | null;
  socketId: string | null;
  /** Ids of the players who voted to remove this one. Count them with countVotes(). */
  kickVotes: Set<string>;
};

/** Server only. Never sent whole. */
export type ServerRound = {
  id: string;
  song: Song;
  /** DJ mode only. The DJ knows the title, so they never guess. */
  djId: string | null;
  /** 0-based */
  index: number;
  clipUrl: string | null;
  startAt: number | null;
  endAt: number | null;
  correct: Map<string, { at: number; points: number }>;
  /** Artist bonus per player (guessMode titleArtist). */
  artist: Map<string, { points: number; name: string }>;
  /** Ids of the players who voted to skip this song. Count them with countVotes(). */
  skipVotes: Set<string>;
  /** Browsers that left this song knowing the answer. */
  knowingClients: Set<string>;
  /** Players from those browsers who joined again. They hear the song but sit it out. */
  knowing: Set<string>;
  ready: Set<string>;
  failed: Set<string>;
  /** Reported a failed clip after it had loaded, or too late. They sit out, but the streak is not protected. */
  failedLate: Set<string>;
  hintPlan: HintPlan;
  mask: Mask | null;
  /** Set when round:start is sent. */
  decade: string | null;
};

/** Server only. The DJ sees title and artist of the choices, nobody else does. */
export type Picking = { djId: string; choices: Song[]; endAt: number };

export type RevealRecord = { song: RevealedSong; scores: RoundScore[]; nextAt: number };
export type ResultsRecord = { ranking: RankedPlayer[]; songs: RevealedSong[] };

export type Room = {
  code: string;
  /** Address key of whoever created it, for the limit per address. Never sent or stored. */
  createdFrom: string;
  hostId: string;
  settings: Settings;
  phase: Phase;
  players: Map<string, ServerPlayer>;
  round: ServerRound | null;
  /** Set in the picking phase only. */
  picking: Picking | null;
  roundIndex: number;
  /** Auto mode: the songs of this game. */
  queue: Song[];
  /** DJ mode: the player id of the DJ of each song. null in Auto mode. */
  turns: string[] | null;
  /** Nobody was connected when the next song had to begin. It begins once someone is back. */
  paused: boolean;
  /** Heard in this room, in any game. */
  usedSongIds: Set<string>;
  /** Queued, played or skipped in this game: never used twice in it. */
  gameSongIds: Set<string>;
  playedSongs: Song[];
  lastReveal: RevealRecord | null;
  results: ResultsRecord | null;
  notice: ErrorCode | null;
  prepareFailures: number;
  kickedTokens: Set<string>;
  kickedClients: Set<string>;
  chatLimiter: KeyedLimiter;
  reactionLimiter: KeyedLimiter;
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
  reports: Pick<ReportStore, 'add'>;
  logic: GameLogic;
  random: () => number;
  net: Net;
  registry: RoomRegistry;
};

export function connectedPlayers(room: Room): ServerPlayer[] {
  return [...room.players.values()].filter((p) => p.connected);
}

/** Not the DJ, and did not come back already knowing the answer. */
export function isGuesser(round: ServerRound, playerId: string): boolean {
  return playerId !== round.djId && !round.knowing.has(playerId);
}

/** This player can get the song right: a guesser whose clip did not fail. */
export function canGuess(round: ServerRound, playerId: string): boolean {
  return isGuesser(round, playerId) && !round.failed.has(playerId);
}

export function connectedGuessers(room: Room, round: ServerRound): ServerPlayer[] {
  return connectedPlayers(room).filter((p) => isGuesser(round, p.id));
}

/** How long the song must still wait for players who just disconnected with something left to guess. 0 = not at all. */
export function disconnectHoldMs(room: Room, round: ServerRound, now: number): number {
  const waits = [...room.players.values()]
    .filter((p) => canGuess(round, p.id) && !hasSolvedAll(room, round, p.id))
    .map((p) => (p.disconnectedAt === null ? 0 : p.disconnectedAt + DISCONNECT_HOLD_MS - now));
  return Math.max(0, ...waits);
}

/** This player has nothing left to guess in this song. */
export function hasSolvedAll(room: Room, round: ServerRound, playerId: string): boolean {
  return round.correct.has(playerId) && (room.settings.guessMode === 'title' || round.artist.has(playerId));
}

/** Points of a guesser for this song, artist bonus included. */
export function songPoints(round: ServerRound, playerId: string): number {
  return (round.correct.get(playerId)?.points ?? 0) + (round.artist.get(playerId)?.points ?? 0);
}

/**
 * Only votes of connected players count, so the total can be compared with votesNeeded(). Several seats of one
 * browser are one vote.
 */
export function countVotes(room: Room, voters: ReadonlySet<string>): number {
  const voted = connectedPlayers(room).filter((p) => voters.has(p.id));
  return new Set(voted.map((p) => p.clientId ?? p.id)).size;
}

/** Whether this browser has seen the answer of the song: as a player who left, or in another seat. */
export function browserKnows(room: Room, round: ServerRound, clientId: string): boolean {
  return (
    round.knowingClients.has(clientId) ||
    [...room.players.values()].some((p) => p.clientId === clientId && (p.id === round.djId || round.correct.has(p.id)))
  );
}

/** Votes needed to remove a player. Always two or more, so one player can never remove another alone. */
export function kickVotesNeeded(room: Room): number {
  return Math.max(MIN_PLAYERS, votesNeeded(connectedPlayers(room).length));
}

/** Number of songs in this game. It gets smaller when a song or a DJ turn has to be dropped. */
export function gameLength(room: Room): number {
  return room.turns ? room.turns.length : room.queue.length;
}

/** Songs a game with these settings and players needs. The last DJ must still have a full choice. */
export function songsNeeded(room: Room): number {
  const { mode, songCount, turnsPerPlayer } = room.settings;
  if (mode === 'auto') return songCount;
  return room.players.size * turnsPerPlayer + DJ_CHOICE_COUNT - 1;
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
