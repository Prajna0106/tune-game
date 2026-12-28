import type { PlayerReportReason, REACTION_EMOJIS, SongReportReason } from '@tune/shared';

type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

const REACTION_LABELS: Record<ReactionEmoji, string> = {
  '🔥': 'Fire',
  '😂': 'Laughing',
  '👏': 'Clapping',
  '😮': 'Surprised',
  '❤️': 'Heart',
  '🎶': 'Music',
};

export function reactionLabel(emoji: string): string {
  return (REACTION_LABELS as Record<string, string>)[emoji] ?? 'Reaction';
}

export const PLAYER_REASON_LABELS: Record<PlayerReportReason, string> = {
  abuse: 'Rude or hurtful messages',
  name: 'Offensive name',
  cheating: 'Cheating',
  other: 'Something else',
};

export const SONG_REASON_LABELS: Record<SongReportReason, string> = {
  clip: 'The clip is broken or wrong',
  details: 'The title, artist or year is wrong',
  rights: 'I own this song and did not agree to it',
  other: 'Something else',
};

/** Pack ids are short slugs. "film-songs" reads as "Film songs"; "2010s" stays as it is. */
export function packLabel(id: string): string {
  const words = id.replace(/[-_\s]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : id;
}

export function countOf(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
