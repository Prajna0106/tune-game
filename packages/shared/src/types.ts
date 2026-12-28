import type { PLAYER_REPORT_REASONS, SONG_REPORT_REASONS } from './constants';

export type ErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'KICKED'
  | 'NAME_INVALID'
  | 'NOT_ALLOWED'
  | 'WRONG_PHASE'
  | 'TOO_FEW_SONGS'
  | 'RATE_LIMITED'
  | 'BAD_PAYLOAD'
  | 'CLIPS_FAILED'
  | 'SERVER_FULL';

export type Ack<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };

export type Phase = 'lobby' | 'picking' | 'preparing' | 'playing' | 'reveal' | 'finished';
export type GameMode = 'auto' | 'dj';
export type GuessMode = 'title' | 'titleArtist';

export type Settings = {
  maxPlayers: number;
  songCount: number;
  turnsPerPlayer: number;
  roundTimeMs: number;
  hints: boolean;
  guessMode: GuessMode;
  packs: string[];
  mode: GameMode;
};

/** One blank per written character; null = hidden. A word is an array of characters. */
export type Mask = (string | null)[][];

export type Avatar = number; // 0 .. AVATAR_COUNT - 1

export type PublicPlayer = {
  id: string;
  name: string;
  avatar: Avatar;
  score: number;
  streak: number;
  connected: boolean;
  isHost: boolean;
  isDj: boolean;
  /** Got the current song right. Visible to all ("Asha got it"). */
  correct: boolean;
  /** Votes to remove this player. They are removed when this reaches PublicState.kickVotesNeeded. */
  kickVotes: number;
};

/** Revealed song. Sent only in round:end, game:end and the reveal/finished room:state. */
export type RevealedSong = {
  id: string;
  title: string;
  artists: string[];
  year: number;
  artworkUrl: string | null;
  youtubeId: string | null;
};

export type RoundScore = { playerId: string; points: number; total: number };

export type PublicRound = {
  roundId: string;
  /** 1-based number of this song in the game */
  index: number;
  total: number;
  /** null until round:start has been sent */
  startAt: number | null;
  endAt: number | null;
  mask: Mask | null;
  language: string | null;
  decade: string | null;
  /** Only for a player who rejoins, or joins, while the round is preparing or playing. */
  clipUrl?: string;
  djId: string | null;
  /** Votes to skip this song. It is replaced when this reaches PublicState.votesNeeded. */
  skipVotes: number;
};

/** Present in the picking phase (DJ mode). Titles are never here; the DJ gets them through dj:choices. */
export type PublicPicking = {
  djId: string;
  endAt: number;
  /** 1-based number of this song in the game */
  index: number;
  total: number;
};

export type PackCount = { id: string; count: number };

/** Present in the lobby phase: what the host can choose from. */
export type LobbyCatalog = {
  packs: PackCount[];
  /** Playable songs in the chosen packs */
  available: number;
  /** Songs a game with the current settings needs. DJ mode counts every seat, also of players who are reconnecting */
  needed: number;
};

export type SelfState = {
  playerId: string;
  /** Set once this player got the song right. Title is allowed for them only. */
  correct: { points: number; title: string } | null;
  /** Artist bonus for this song. The name is allowed for them only. */
  artist: { points: number; name: string } | null;
  /** Their clip failed; they sit this song out. */
  clipFailed: boolean;
  /** They left this song knowing the answer and joined again as a new player; they sit it out. */
  knowsAnswer: boolean;
  votedSkip: boolean;
  /** Players this player has voted to remove */
  votedKick: string[];
};

export type PublicState = {
  code: string;
  hostId: string;
  settings: Settings;
  phase: Phase;
  players: PublicPlayer[];
  round: PublicRound | null;
  picking: PublicPicking | null;
  lobby: LobbyCatalog | null;
  /** Votes to skip a song: more than half of the connected players. */
  votesNeeded: number;
  /** Votes to remove a player: the same, but never fewer than 2. */
  kickVotesNeeded: number;
  /** Present in the reveal phase (and kept after). */
  reveal: { song: RevealedSong; scores: RoundScore[]; nextAt: number } | null;
  /** Present in the finished phase. */
  results: { ranking: RankedPlayer[]; songs: RevealedSong[] } | null;
  you: SelfState;
  /** Why the game returned to the lobby, if it did. */
  notice: ErrorCode | null;
  serverTime: number;
};

export type RankedPlayer = { playerId: string; name: string; avatar: Avatar; score: number; rank: number };

export type ChatScope = 'all' | 'solved';
export type ChatMessage = { id: string; playerId: string; text: string; scope: ChatScope };

export type GuessResult =
  | { result: 'correct'; points: number; title: string }
  | { result: 'artist'; points: number; name: string }
  | { result: 'close' };

export type DjChoice = { title: string; artist: string };

export type PlayerReportReason = (typeof PLAYER_REPORT_REASONS)[number];
export type SongReportReason = (typeof SONG_REPORT_REASONS)[number];
export type ReportPayload =
  | { kind: 'player'; playerId: string; reason: PlayerReportReason }
  | { kind: 'song'; songId: string; reason: SongReportReason };

/** Server-only song. Never sent whole to any client. */
export type Song = {
  id: string;
  title: string;
  aliases: string[];
  artists: string[];
  language: string;
  year: number;
  packs: string[];
  clipKey: string;
  artworkUrl?: string;
  youtubeId?: string;
  rights: { holder: string; reference: string; expiresOn?: string };
};

export type MatchResult = 'correct' | 'close' | 'wrong';
export type ClockSample = { offset: number; rtt: number };
export type HintPlan = { order: number[] };
