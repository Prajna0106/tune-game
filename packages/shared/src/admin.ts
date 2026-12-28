import { z } from 'zod';
import { ADMIN_SOURCE_EXTENSIONS } from './constants';
import { cleanText } from './matching';
import type { CatalogEntry } from './schemas';
import type { PlayerReportReason, SongReportReason } from './types';

/** Admin HTTP API. Paths and errors are listed in docs/ADMIN.md. These types are never sent to players. */
export const AdminLoginSchema = z.object({ password: z.string().min(1).max(200) }).strict();
export type AdminLoginResponse = { token: string; expiresAt: number };

const text = (max: number) => z.string().trim().min(1).max(max);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** What an admin edits. The server owns id, source and clipKey. */
export const AdminSongInputSchema = z
  .object({
    title: text(200),
    aliases: z.array(text(200)).max(50),
    artists: z.array(text(200)).min(1).max(20),
    language: text(40),
    year: z.number().int().min(1900).max(2100),
    packs: z.array(text(40)).max(20),
    clipStart: z.number().min(0).max(36_000),
    artworkUrl: z.string().url().startsWith('https://').max(500).nullable(),
    youtubeId: z.string().regex(YOUTUBE_ID).nullable(),
    disabled: z.boolean(),
    rights: z
      .object({
        holder: text(200),
        reference: text(200),
        expiresOn: z
          .string()
          .regex(ISO_DATE)
          .refine((d) => !Number.isNaN(Date.parse(d)), { message: 'not a real date' })
          .optional(),
      })
      .strict(),
  })
  .strict()
  .refine((s) => [s.title, ...s.aliases].some((t) => cleanText(t) !== ''), {
    path: ['aliases'],
    message: 'This title has no letters or numbers to guess. Add an alias.',
  });
export type AdminSongInput = z.infer<typeof AdminSongInputSchema>;
/** Kept apart from the full edit, so a song with an old, invalid field can still be stopped at once. */
export const AdminSongDisabledSchema = z.object({ disabled: z.boolean() }).strict();
export const AdminSourceQuerySchema = z.object({ ext: z.enum(ADMIN_SOURCE_EXTENSIONS) });

export type AdminSong = CatalogEntry & {
  /** A clip has been cut */
  hasClip: boolean;
  /** Rights have ended */
  expired: boolean;
};
export type AdminSongsResponse = { songs: AdminSong[] };

export type Report = {
  id: string;
  at: number;
  roomCode: string;
  resolved: boolean;
  /** Player name or song title, as it was at that moment */
  subject: string;
} & (
  | { kind: 'player'; reason: PlayerReportReason; songId: null }
  | { kind: 'song'; reason: SongReportReason; songId: string }
);
export type AdminReportsResponse = { reports: Report[] };

export type AdminErrorCode =
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'INVALID'
  | 'NOT_FOUND'
  | 'NO_SOURCE'
  | 'CLIP_FAILED'
  | 'INTERNAL';
export type AdminError = { error: AdminErrorCode; message: string };
