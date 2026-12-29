import {
  ADMIN_LOGIN_RATE_WINDOW_MS,
  ADMIN_SOURCE_MAX_BYTES,
  type PlayerReportReason,
  type SongReportReason,
} from '@tune/shared';
import { AdminApiError, type AdminFailure } from './api';
import { CLIP_SECONDS } from './clip-start';
import { BYTES_PER_MB, MS_PER_MINUTE } from './config';

const MAX_MB = ADMIN_SOURCE_MAX_BYTES / BYTES_PER_MB;

export const MESSAGES: Readonly<Record<AdminFailure, string>> = {
  UNAUTHORIZED: 'Your login has ended. Log in again to carry on where you were.',
  RATE_LIMITED: `Too many tries. Wait ${ADMIN_LOGIN_RATE_WINDOW_MS / MS_PER_MINUTE} minutes, then log in again.`,
  INVALID: 'The server did not accept this. Check the values and try again.',
  NOT_FOUND: 'That song or report is not on the server any more. Go back and reload the list.',
  NO_SOURCE: 'There is no audio file for this song on the server. Upload the audio file, then try again.',
  CLIP_FAILED:
    `No clip could be cut from this audio file. Check that the file plays and has a full ${CLIP_SECONDS} s left after the clip start.`,
  INTERNAL: 'Something went wrong on the server. Try again, then check the server log.',
  NETWORK: 'The server did not answer. Check your connection and that the server is running, then try again.',
  ADMIN_OFF: 'The admin page is turned off on this server. Set ADMIN_PASSWORD_HASH and restart the server.',
  TOO_LARGE: `The server refused the file because it is too large. The limit is ${MAX_MB} MB.`,
  SERVER: 'Something went wrong on the server. Try again, then check the server log.',
};

export const WRONG_PASSWORD = 'Wrong password. Try again.';

export function errorMessage(err: unknown): string {
  if (!(err instanceof AdminApiError)) return MESSAGES.SERVER;
  if (err.code === 'INVALID' && err.detail) return `${MESSAGES.INVALID} It said: ${err.detail}`;
  return MESSAGES[err.code];
}

export const REPORT_REASONS: Readonly<{
  player: Record<PlayerReportReason, string>;
  song: Record<SongReportReason, string>;
}> = {
  player: { abuse: 'Abusive chat', name: 'Offensive name', cheating: 'Cheating', other: 'Something else' },
  song: { clip: 'Problem with the clip', details: 'Wrong details', rights: 'Rights complaint', other: 'Something else' },
};
