import { MAX_PLAYERS_LIMIT, type RankedPlayer } from '@tune/shared';

/** All sizes are pixels of the finished image. */
export const IMAGE_WIDTH = 1080;
export const IMAGE_HEIGHT = 1350;

const MARGIN = 60;
const TAPE_TOP = 180;
const LABEL_INSET = 36;
const STRIPE_HEIGHT = 104;
const REELS_HEIGHT = 170;
const ROW_MAX_HEIGHT = 100;
const ROW_INSET = 12;
const COLUMN_GAP = 20;
const RANK_SHARE = 1.05;
const AVATAR_SHARE = 0.8;
const TEXT_SHARE = 0.6;
const MIN_NAME_SIZE = 26;
/** Width of the widest digit, as a share of the text size. */
const DIGIT_SHARE = 0.65;
/** A ruled line closer than this to the bottom edge would look like a mistake. Share of a row. */
const LAST_LINE_SHARE = 0.4;

export type Box = { x: number; y: number; width: number; height: number };
export type FittedText = { text: string; size: number };
/** Width in pixels of a text at a font size. */
export type Measure = (text: string, size: number) => number;

export type RowLayout = {
  box: Box;
  rank: number;
  avatar: number;
  score: string;
  name: FittedText;
  /** Rank 1. More than one row when the first place is a tie. */
  winner: boolean;
  textSize: number;
  avatarSize: number;
  /** Middle of the row; all text is centred on it */
  middle: number;
  rankX: number;
  avatarX: number;
  nameX: number;
  /** Right edge of the score */
  scoreRight: number;
};

export type ShareLayout = {
  tape: Box;
  label: Box;
  stripe: Box;
  rows: RowLayout[];
  /** Ruled lines of the label, also where there is no player */
  lines: number[];
  reels: Box;
  songs: string;
};

function graphemes(text: string): string[] {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
}

/** Makes text smaller to fit. Below `min` it is cut between whole written characters, so Hindi stays readable. */
export function fitText(text: string, room: number, size: { max: number; min: number }, measure: Measure): FittedText {
  const width = measure(text, size.max);
  if (width <= room) return { text, size: size.max };
  const smaller = Math.floor((size.max * room) / width);
  if (smaller >= size.min && measure(text, smaller) <= room) return { text, size: smaller };
  const parts = graphemes(text);
  while (parts.length > 1) {
    parts.pop();
    const cut = `${parts.join('').trimEnd()}…`;
    if (measure(cut, size.min) <= room) return { text: cut, size: size.min };
  }
  return { text: '…', size: size.min };
}

export function shareLayout(input: {
  ranking: readonly RankedPlayer[];
  songCount: number;
  measureName: Measure;
}): ShareLayout {
  const players = input.ranking.slice(0, MAX_PLAYERS_LIMIT);
  const tape: Box = { x: MARGIN, y: TAPE_TOP, width: IMAGE_WIDTH - 2 * MARGIN, height: IMAGE_HEIGHT - TAPE_TOP - MARGIN };
  const label: Box = {
    x: tape.x + LABEL_INSET,
    y: tape.y + LABEL_INSET,
    width: tape.width - 2 * LABEL_INSET,
    height: tape.height - LABEL_INSET - REELS_HEIGHT,
  };
  const stripe: Box = { ...label, height: STRIPE_HEIGHT };
  const rowsTop = stripe.y + stripe.height;
  const space = label.y + label.height - rowsTop;
  const rowHeight = Math.min(ROW_MAX_HEIGHT, Math.floor(space / Math.max(1, players.length)));
  const textSize = Math.floor(rowHeight * TEXT_SHARE);
  const avatarSize = Math.floor(rowHeight * AVATAR_SHARE);

  const rows = players.map((p, i): RowLayout => {
    const box: Box = { x: label.x, y: rowsTop + i * rowHeight, width: label.width, height: rowHeight };
    const rankX = box.x + ROW_INSET + (textSize * RANK_SHARE) / 2;
    const avatarX = box.x + ROW_INSET + textSize * RANK_SHARE + COLUMN_GAP + avatarSize / 2;
    const nameX = avatarX + avatarSize / 2 + COLUMN_GAP;
    const scoreRight = box.x + box.width - ROW_INSET - COLUMN_GAP;
    const nameRoom = scoreRight - textSize * DIGIT_SHARE * String(p.score).length - COLUMN_GAP - nameX;
    return {
      box,
      rank: p.rank,
      avatar: p.avatar,
      score: String(p.score),
      name: fitText(p.name, nameRoom, { max: textSize, min: MIN_NAME_SIZE }, input.measureName),
      winner: p.rank === 1,
      textSize,
      avatarSize,
      middle: box.y + rowHeight / 2,
      rankX,
      avatarX,
      nameX,
      scoreRight,
    };
  });

  return {
    tape,
    label,
    stripe,
    rows,
    lines: Array.from({ length: Math.floor(space / rowHeight - LAST_LINE_SHARE) }, (_, i) => rowsTop + (i + 1) * rowHeight),
    reels: { x: tape.x, y: label.y + label.height, width: tape.width, height: REELS_HEIGHT },
    songs: input.songCount === 1 ? '1 song' : `${input.songCount} songs`,
  };
}
