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
export const DJ_CHOICE_COUNT = 3;

// Phase limits
export const PICKING_MS = 10_000;
export const PREPARING_MS = 5_000;
export const REVEAL_MS = 7_000;
export const REVEAL_COUNTDOWN_MS = 5_000; // "Next song in 5"
export const START_LEAD_MS = 1_500; // round:start startAt is this far ahead
export const FINISHED_ROOM_TTL_MS = 10 * 60_000;
export const MAX_PREPARE_FAILURES = 3;
export const REJOIN_GRACE_MS = 60_000;
export const DISCONNECT_HOLD_MS = 5_000; // a song does not end early while someone may be refreshing
export const LOBBY_IDLE_MS = 30 * 60_000; // a lobby with no activity closes
export const MAX_ROOMS = 1_000; // per server process
export const MAX_ROOMS_PER_ADDRESS = 20; // open rooms created from one network
export const MAX_SOCKETS_PER_ADDRESS = 100;
export const REJOIN_RATE_PER_IP = 120; // coming back to a seat, per JOIN_RATE_WINDOW_MS
/** A clip that never loaded protects the streak only if the failure is reported this soon after the start. */
export const LATE_CLIP_FAIL_MS = 5_000;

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
/** Once a player has the artist bonus, words of the name this long or longer stay out of open chat. */
export const ARTIST_WORD_MIN_LENGTH = 4;
export const IGNORABLE_MARK_RANGE: readonly [number, number] = [0x0300, 0x036f];

// Chat and rate limits
export const CHAT_MAX_LENGTH = 120;
export const CHAT_RATE_COUNT = 5;
export const CHAT_RATE_WINDOW_MS = 3_000;
export const JOIN_RATE_PER_IP = 30; // two full rooms on one network; coming back to a seat has its own limit
export const JOIN_RATE_WINDOW_MS = 60_000;
export const REACTION_RATE_COUNT = 5;
export const REACTION_RATE_WINDOW_MS = 3_000;
/** Unsent data for one socket. A client that stops reading is cut off here; it can reconnect. */
export const SOCKET_MAX_BACKLOG_BYTES = 256 * 1024;
/** Largest socket message. The largest real one is a settings change with every pack chosen. */
export const SOCKET_MAX_MESSAGE_BYTES = 16 * 1024;
/** Settings, votes, clip reports, clock pings: every event that has no limit of its own. Per socket. */
export const EVENT_RATE_COUNT = 60;
export const EVENT_RATE_WINDOW_MS = 10_000;
export const REPORT_RATE_COUNT = 5;
export const REPORT_RATE_WINDOW_MS = 10 * 60_000;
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

// Reports
export const PLAYER_REPORT_REASONS = ['abuse', 'name', 'cheating', 'other'] as const;
export const SONG_REPORT_REASONS = ['clip', 'details', 'rights', 'other'] as const;

// Admin
export const ADMIN_SESSION_MS = 8 * 60 * 60_000;
export const ADMIN_LOGIN_RATE_COUNT = 5;
export const ADMIN_LOGIN_RATE_WINDOW_MS = 15 * 60_000;
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_SOURCE_MAX_BYTES = 200 * 1024 * 1024;
export const ADMIN_SOURCE_EXTENSIONS = ['wav', 'mp3', 'flac', 'm4a', 'ogg', 'aac'] as const;
export const ADMIN_REPORT_LIST_LIMIT = 500;
