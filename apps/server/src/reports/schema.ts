import { PLAYER_REPORT_REASONS, SONG_REPORT_REASONS, type Report } from '@tune/shared';
import { z } from 'zod';

const base = {
  id: z.string().min(1),
  at: z.number().int(),
  roomCode: z.string(),
  subject: z.string(),
  resolved: z.boolean(),
};

/** Checks what comes back from the file or the database. */
export const ReportSchema: z.ZodType<Report> = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('player'), reason: z.enum(PLAYER_REPORT_REASONS), songId: z.null() }),
  z.object({ ...base, kind: z.literal('song'), reason: z.enum(SONG_REPORT_REASONS), songId: z.string().min(1) }),
]);
