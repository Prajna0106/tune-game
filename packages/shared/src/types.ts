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
  | 'CLIPS_FAILED';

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
};

export type SelfState = {
  playerId: string;
  /** Set once this player got the song right. Title is allowed for them only. */
  correct: { points: number; title: string } | null;
  /** Their clip failed; they sit this song out. */
  clipFailed: boolean;
};

export type PublicState = {
  code: string;
  hostId: string;
  settings: Settings;
  phase: Phase;
  players: PublicPlayer[];
  round: PublicRound | null;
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
  | { result: 'close' };

export type DjChoice = { title: string; artist: string };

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
