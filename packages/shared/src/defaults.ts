import {
  DEFAULT_MAX_PLAYERS,
  DEFAULT_PACKS,
  DEFAULT_ROUND_TIME_MS,
  DEFAULT_SONG_COUNT,
  DEFAULT_TURNS_PER_PLAYER,
} from './constants';
import type { ErrorCode, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  maxPlayers: DEFAULT_MAX_PLAYERS,
  songCount: DEFAULT_SONG_COUNT,
  turnsPerPlayer: DEFAULT_TURNS_PER_PLAYER,
  roundTimeMs: DEFAULT_ROUND_TIME_MS,
  hints: true,
  guessMode: 'title',
  packs: [...DEFAULT_PACKS],
  mode: 'auto',
};

/** Text shown to players. null = not shown, log it. See docs/PROTOCOL.md. */
export const ERROR_MESSAGES: Record<ErrorCode, string | null> = {
  ROOM_NOT_FOUND: 'That room has ended. Create a new one.',
  ROOM_FULL: 'This room is full.',
  KICKED: 'You were removed from this room.',
  NAME_INVALID: 'Use a name of 1 to 16 characters.',
  NOT_ALLOWED: null,
  WRONG_PHASE: null,
  TOO_FEW_SONGS: 'Not enough songs. Add packs or play fewer songs.',
  RATE_LIMITED: 'Slow down a little.',
  BAD_PAYLOAD: null,
  CLIPS_FAILED: "The songs couldn't be loaded. Try starting again.",
  SERVER_FULL: 'Too many rooms are open. Try again in a few minutes.',
};
