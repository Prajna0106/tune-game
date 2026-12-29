import {
  AdminSongInputSchema,
  type AdminSong,
  type AdminSongInput,
} from '@tune/shared';
import { PACK_TARGET_SONGS } from './config';

// ---- List

export const SONG_FILTERS = ['all', 'noClip', 'disabled', 'expired'] as const;
export type SongFilter = (typeof SONG_FILTERS)[number];
export const FILTER_LABELS: Readonly<Record<SongFilter, string>> = {
  all: 'All',
  noClip: 'No clip',
  disabled: 'Disabled',
  expired: 'Rights expired',
};

export function matchesFilter(song: AdminSong, filter: SongFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'noClip':
      return !song.hasClip;
    case 'disabled':
      return song.disabled === true;
    case 'expired':
      return song.expired;
  }
}

/** Every word typed must appear somewhere in the song's text. */
export function matchesSearch(song: AdminSong, search: string): boolean {
  const text = [song.id, song.title, ...song.aliases, ...song.artists, song.language, String(song.year), ...song.packs]
    .join('\n')
    .normalize('NFC')
    .toLowerCase();
  return search.normalize('NFC').toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** The game can use this song now. */
export function isPlayable(song: AdminSong): boolean {
  return song.hasClip && !song.expired && song.disabled !== true;
}

export type PackSummary = { pack: string; playable: number; total: number; short: boolean };

/** Smallest packs first, because those need songs. */
export function packSummaries(songs: readonly AdminSong[]): PackSummary[] {
  const packs = new Map<string, { playable: number; total: number }>();
  for (const song of songs) {
    for (const pack of new Set(song.packs)) {
      const entry = packs.get(pack) ?? { playable: 0, total: 0 };
      entry.total += 1;
      if (isPlayable(song)) entry.playable += 1;
      packs.set(pack, entry);
    }
  }
  return [...packs]
    .map(([pack, n]) => ({ pack, ...n, short: n.playable < PACK_TARGET_SONGS }))
    .sort((a, b) => a.playable - b.playable || a.pack.localeCompare(b.pack));
}

// ---- Form

/** What the form holds while someone types: text exactly as typed. */
export type SongDraft = {
  title: string;
  aliases: string;
  artists: string;
  language: string;
  year: string;
  packs: string;
  clipStart: string;
  artworkUrl: string;
  youtubeId: string;
  holder: string;
  reference: string;
  expiresOn: string;
  disabled: boolean;
};
export type SongField = Exclude<keyof SongDraft, 'disabled'>;
export type FieldErrors = Partial<Record<SongField, string>>;

export const EMPTY_DRAFT: SongDraft = {
  title: '',
  aliases: '',
  artists: '',
  language: '',
  year: '',
  packs: '',
  clipStart: '0',
  artworkUrl: '',
  youtubeId: '',
  holder: '',
  reference: '',
  expiresOn: '',
  disabled: false,
};

const lines = (text: string): string[] => splitClean(text, '\n');
const splitClean = (text: string, separator: string): string[] => [
  ...new Set(
    text
      .split(separator)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];
/** An empty box is a missing number, not 0. */
const toNumber = (text: string): number => (text.trim() === '' ? Number.NaN : Number(text));

export const packsOf = (text: string): string[] => splitClean(text, ',');

export function togglePack(text: string, pack: string): string {
  const packs = packsOf(text);
  return (packs.includes(pack) ? packs.filter((p) => p !== pack) : [...packs, pack]).join(', ');
}

export function draftFromSong(song: AdminSong): SongDraft {
  return {
    title: song.title,
    aliases: song.aliases.join('\n'),
    artists: song.artists.join('\n'),
    language: song.language,
    year: String(song.year),
    packs: song.packs.join(', '),
    clipStart: String(song.clipStart),
    artworkUrl: song.artworkUrl ?? '',
    youtubeId: song.youtubeId ?? '',
    holder: song.rights.holder,
    reference: song.rights.reference,
    expiresOn: song.rights.expiresOn ?? '',
    disabled: song.disabled ?? false,
  };
}

export function sameDraft(a: SongDraft, b: SongDraft): boolean {
  return (Object.keys(a) as (keyof SongDraft)[]).every((key) => a[key] === b[key]);
}

type SchemaResult = ReturnType<typeof AdminSongInputSchema.safeParse>;
type Issue = NonNullable<SchemaResult['error']>['issues'][number];

const RIGHTS_FIELDS: Readonly<Record<string, SongField>> = {
  holder: 'holder',
  reference: 'reference',
  expiresOn: 'expiresOn',
};

function fieldOf(path: Issue['path']): SongField {
  const [first, second] = path;
  if (first === 'rights') return RIGHTS_FIELDS[String(second)] ?? 'holder';
  return String(first) as SongField;
}

const MISSING: Readonly<Record<SongField, string>> = {
  title: 'Enter the title.',
  aliases: 'Enter one alias on each line.',
  artists: 'Enter at least one artist.',
  language: 'Enter the language.',
  year: 'Enter the year as a number, such as 2012.',
  packs: 'Enter pack names, separated by commas.',
  clipStart: 'Enter the start in seconds, 0 or more.',
  artworkUrl: 'Enter a full address that starts with https://, or leave it empty.',
  youtubeId: 'Enter the 11 characters after "v=" in the YouTube address, or leave it empty.',
  holder: 'Enter who holds the rights.',
  reference: 'Enter the contract or licence reference.',
  expiresOn: 'Enter a real date, or leave it empty.',
};
const LISTS: readonly SongField[] = ['aliases', 'artists', 'packs'];

function messageFor(field: SongField, issue: Issue): string {
  if (issue.code === 'custom' && field === 'aliases') return issue.message;
  if (field === 'year' && (issue.code === 'too_small' || issue.code === 'too_big')) {
    return `Enter a year ${issue.code === 'too_small' ? `from ${String(issue.minimum)}` : `up to ${String(issue.maximum)}`}.`;
  }
  if (issue.code === 'too_big') {
    const max = String(issue.maximum);
    if (field === 'clipStart') return `Enter a start of ${max} seconds or less.`;
    if (LISTS.includes(field)) {
      return issue.path.length > 1 ? `Use up to ${max} characters for each one.` : `Enter up to ${max}.`;
    }
    return `Use up to ${max} characters.`;
  }
  return MISSING[field];
}

export type DraftCheck = { ok: true; input: AdminSongInput } | { ok: false; errors: FieldErrors };

export function checkDraft(draft: SongDraft): DraftCheck {
  const expiresOn = draft.expiresOn.trim();
  const result = AdminSongInputSchema.safeParse({
    title: draft.title,
    aliases: lines(draft.aliases),
    artists: lines(draft.artists),
    language: draft.language,
    year: toNumber(draft.year),
    packs: packsOf(draft.packs),
    clipStart: toNumber(draft.clipStart),
    artworkUrl: draft.artworkUrl.trim() || null,
    youtubeId: draft.youtubeId.trim() || null,
    disabled: draft.disabled,
    rights: { holder: draft.holder, reference: draft.reference, ...(expiresOn ? { expiresOn } : {}) },
  });
  if (result.success) return { ok: true, input: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = fieldOf(issue.path);
    errors[field] ??= messageFor(field, issue);
  }
  return { ok: false, errors };
}
