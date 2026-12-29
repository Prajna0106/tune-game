import { z } from 'zod';
import {
  AVATAR_COUNT,
  CHAT_MAX_LENGTH,
  MAX_PACKS,
  MAX_PLAYERS_LIMIT,
  MAX_TURNS_PER_PLAYER,
  MIN_PLAYERS,
  MIN_TURNS_PER_PLAYER,
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
  PLAYER_REPORT_REASONS,
  REACTION_EMOJIS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROUND_TIME_OPTIONS_MS,
  SONG_COUNT_OPTIONS,
  SONG_REPORT_REASONS,
} from './constants';

const literalUnion = <T extends readonly number[]>(values: T) =>
  z.number().refine((n): n is T[number] => values.includes(n), { message: 'not an allowed option' });

export const NameSchema = z.string().trim().min(NAME_MIN_LENGTH).max(NAME_MAX_LENGTH);
export const AvatarSchema = z.number().int().min(0).max(AVATAR_COUNT - 1);
export const RoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_CODE_LENGTH)
  .refine((c) => [...c].every((ch) => ROOM_CODE_ALPHABET.includes(ch)), { message: 'bad room code' });
export const SessionTokenSchema = z.string().min(16).max(200);
export const IdSchema = z.string().min(1).max(64);
/** Random id kept in the browser, so a removed player cannot come straight back. Never sent to other players. */
export const ClientIdSchema = z.string().min(16).max(64);

export const SettingsSchema = z.object({
  maxPlayers: z.number().int().min(MIN_PLAYERS).max(MAX_PLAYERS_LIMIT),
  songCount: literalUnion(SONG_COUNT_OPTIONS),
  turnsPerPlayer: z.number().int().min(MIN_TURNS_PER_PLAYER).max(MAX_TURNS_PER_PLAYER),
  roundTimeMs: literalUnion(ROUND_TIME_OPTIONS_MS),
  hints: z.boolean(),
  guessMode: z.enum(['title', 'titleArtist']),
  packs: z.array(z.string().min(1).max(40)).max(MAX_PACKS),
  mode: z.enum(['auto', 'dj']),
});
export const PartialSettingsSchema = SettingsSchema.partial().strict();

export const ClockPingSchema = z.object({ sentAt: z.number().finite() });
export const RoomCreateSchema = z.object({
  name: NameSchema,
  avatar: AvatarSchema,
  clientId: ClientIdSchema.optional(),
});
export const RoomJoinSchema = z.object({
  code: RoomCodeSchema,
  name: NameSchema,
  avatar: AvatarSchema,
  sessionToken: SessionTokenSchema.optional(),
  clientId: ClientIdSchema.optional(),
});
export const RoomKickSchema = z.object({ playerId: IdSchema });
export const VoteKickSchema = z.object({ playerId: IdSchema });
export const ReportSendSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('player'), playerId: IdSchema, reason: z.enum(PLAYER_REPORT_REASONS) }),
  z.object({ kind: z.literal('song'), songId: IdSchema, reason: z.enum(SONG_REPORT_REASONS) }),
]);
export const DjPickSchema = z.object({ choice: z.union([z.literal(0), z.literal(1), z.literal(2)]) });
export const ClipReadySchema = z.object({ roundId: IdSchema });
export const ClipFailedSchema = z.object({ roundId: IdSchema });
// The server trims and checks length again. Length is checked here before any work is done.
export const ChatSendSchema = z.object({ text: z.string().max(CHAT_MAX_LENGTH * 4) });
export const ReactionSendSchema = z.object({ emoji: z.enum(REACTION_EMOJIS) });
export const VoteSkipSchema = z.object({ roundId: IdSchema });
export const EmptySchema = z.undefined().or(z.null()).or(z.object({}).strict());

/** Catalogue entry as stored in catalog/songs.json or Postgres. */
export const CatalogEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  aliases: z.array(z.string()).default([]),
  artists: z.array(z.string().min(1)).min(1),
  language: z.string().min(1),
  year: z.number().int(),
  packs: z.array(z.string()).default([]),
  /** null until an audio file has been uploaded on the admin page. */
  source: z.string().min(1).nullable(),
  clipStart: z.number().min(0),
  clipKey: z.string().min(8).optional(),
  artworkUrl: z.string().url().nullable().optional(),
  youtubeId: z.string().nullable().optional(),
  disabled: z.boolean().optional(),
  rights: z.object({
    holder: z.string().min(1),
    reference: z.string().min(1),
    expiresOn: z.string().optional(),
  }),
});
export type CatalogEntry = z.infer<typeof CatalogEntrySchema>;
export const CatalogFileSchema = z.array(CatalogEntrySchema);

/** Schema for each client event payload, keyed by event name. */
export const clientEventSchemas = {
  'clock:ping': ClockPingSchema,
  'room:create': RoomCreateSchema,
  'room:join': RoomJoinSchema,
  'room:leave': EmptySchema,
  'room:settings': PartialSettingsSchema,
  'room:kick': RoomKickSchema,
  'room:voteKick': VoteKickSchema,
  'report:send': ReportSendSchema,
  'game:start': EmptySchema,
  'dj:pick': DjPickSchema,
  'clip:ready': ClipReadySchema,
  'clip:failed': ClipFailedSchema,
  'chat:send': ChatSendSchema,
  'reaction:send': ReactionSendSchema,
  'round:voteSkip': VoteSkipSchema,
  'game:again': EmptySchema,
} as const;
