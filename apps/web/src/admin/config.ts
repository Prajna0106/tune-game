/** Values used only by the admin page. */
export const DEFAULT_SERVER_URL = 'http://localhost:3001';
export const ADMIN_TOKEN_KEY = 'tune.admin.token';
/** docs/MUSIC.md: give each pack at least 50 songs so games do not repeat. */
export const PACK_TARGET_SONGS = 50;
export const START_DECIMALS = 1;
export const START_STEP_SECONDS = 0.1;
/** A clip this much under 30 seconds still passes, as on the server: file lengths are rounded. */
export const CLIP_TOLERANCE_SECONDS = 0.1;
export const BYTES_PER_MB = 1024 * 1024;
export const MS_PER_MINUTE = 60_000;
