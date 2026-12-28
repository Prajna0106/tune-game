// All game values live here and match docs/PRD.md and docs/ARCHITECTURE.md. Times are milliseconds.

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS_LIMIT = 12;
export const DEFAULT_MAX_PLAYERS = 8;
export const NAME_MIN_LENGTH = 1;
export const NAME_MAX_LENGTH = 16;
export const AVATAR_COUNT = 12;

export const SONG_COUNT_OPTIONS = [5, 10, 15, 20] as const;
export const DEFAULT_SONG_COUNT = 10;
export const ROUND_TIME_OPTIONS_MS = [15_000, 20_000, 30_000] as const;
export const DEFAULT_ROUND_TIME_MS = 30_000;
export const DEFAULT_TURNS_PER_PLAYER = 2;
export const MIN_TURNS_PER_PLAYER = 1;
export const MAX_TURNS_PER_PLAYER = 5;
export const CLIP_LENGTH_MS = 30_000;

// Phase limits
export const PICKING_MS = 10_000;
export const PREPARING_MS = 5_000;
export const REVEAL_MS = 7_000;
export const REVEAL_COUNTDOWN_MS = 5_000; // "Next song in 5"
export const START_LEAD_MS = 1_500; // round:start startAt is this far ahead
export const FINISHED_ROOM_TTL_MS = 10 * 60_000;
export const MAX_PREPARE_FAILURES = 3;
export const REJOIN_GRACE_MS = 60_000;

// Hints
export const HINT_STAGE_FRACTIONS = [0.5, 0.75] as const; // share of time used
export const HINT_LETTER_FRACTIONS = [0.2, 0.4] as const; // share of letters shown at each stage
export const HINT_MAX_REVEALED_FRACTION = 0.5;
export const HINT_MIN_TITLE_LETTERS = 4; // titles with 3 letters or fewer get no letter hints

// Scoring
export const SCORE_BASE_MAX = 500;
export const SCORE_BASE_MIN = 100;
export const SCORE_FIRST_BONUS = 50;
export const SCORE_STREAK_STEP = 25;
export const SCORE_STREAK_CAP = 4;
export const SCORE_ARTIST_BONUS = 100;
export const DJ_SCORE_SHARE = 0.5;

// Matching
export const MATCH_SHORT_MAX = 4; // answers this long or shorter: no typos
export const MATCH_MEDIUM_MAX = 8; // 5 to 8: one typo
export const MATCH_LIMIT_SHORT = 0;
export const MATCH_LIMIT_MEDIUM = 1;
export const MATCH_LIMIT_LONG = 2;
export const MATCH_CLOSE_MIN_LENGTH = 5;
export const IGNORABLE_MARK_RANGE: readonly [number, number] = [0x0300, 0x036f];

// Chat and rate limits
export const CHAT_MAX_LENGTH = 120;
export const CHAT_RATE_COUNT = 5;
export const CHAT_RATE_WINDOW_MS = 3_000;
export const JOIN_RATE_PER_IP = 10;
export const JOIN_RATE_WINDOW_MS = 60_000;
export const REACTION_RATE_COUNT = 5;
export const REACTION_RATE_WINDOW_MS = 3_000;
export const REACTION_EMOJIS = ['🔥', '😂', '👏', '😮', '❤️', '🎶'] as const;

// Clock sync
export const CLOCK_PING_COUNT = 5;
export const CLOCK_RESYNC_MS = 60_000;
export const CLOCK_PING_GAP_MS = 100;

// Clips
export const CLIP_URL_TTL_SECONDS_DEFAULT = 120;
export const CLIP_URL_TTL_SECONDS_MAX = 600;

// Packs
export const DEFAULT_PACKS: readonly string[] = [];
export const MAX_PACKS = 40;
