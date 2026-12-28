/** UI-only values. Game rules live in @tune/shared constants. */
export const CLOCK_PING_TIMEOUT_MS = 2_000;
export const CLOCK_TICK_MS = 200;
export const COPY_NOTICE_MS = 2_000;
export const SCREEN_READER_ANNOUNCE_SECONDS = [10, 5] as const;
export const HOT_SECONDS = 5;
export const MS_PER_SECOND = 1_000;
export const KEYBOARD_OPEN_RATIO = 0.75;
export const REORDER_DELAY_MS = 60;
export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
export const YOUTUBE_EMBED_BASE = 'https://www.youtube-nocookie.com/embed/';
export const REORDER_ROW_PX = 48;
/** Pause before asking for the seat again after a "slow down". */
export const REJOIN_RETRY_MS = 5_000;
/** Streaks earn points from the second song in a row, so they show from there. */
export const STREAK_SHOWN_FROM = 2;
/** Last rank on the podium. A tie can put more people there. */
export const PODIUM_LAST_RANK = 3;
/** How long to wait for the server's answer before the player may try again. */
export const REPLY_TIMEOUT_MS = 8_000;
/** How long a problem stays on screen during a game. */
export const ERROR_SHOW_MS = 6_000;
/** How long a reaction stays beside the player's name. */
export const REACTION_SHOW_MS = 2_500;
/** Below this visible height, with the keyboard open, reactions and Skip make room for the blanks and the guess box. */
export const COMPACT_HEIGHT_PX = 400;
/** Width of one blank, gap included, in em. A little generous, so wide hint letters still fit. */
export const MASK_CELL_EM = 0.92;
/** The space between two words, in em. */
export const WORD_GAP_EM = 0.9;
/** Width of one written character of a plain title, in em. */
export const TITLE_CELL_EM = 0.68;
/** Bytes of randomness in a clientId when crypto.randomUUID is missing (plain http). */
export const CLIENT_ID_BYTES = 16;
