import {
  ARTIST_WORD_MIN_LENGTH,
  IGNORABLE_MARK_RANGE,
  MATCH_CLOSE_MIN_LENGTH,
  MATCH_LIMIT_LONG,
  MATCH_LIMIT_MEDIUM,
  MATCH_LIMIT_SHORT,
  MATCH_MEDIUM_MAX,
  MATCH_SHORT_MAX,
} from './constants';
import type { MatchResult } from './types';

const IGNORABLE_MARKS = new RegExp(
  `[\\u${IGNORABLE_MARK_RANGE[0].toString(16).padStart(4, '0')}-\\u${IGNORABLE_MARK_RANGE[1]
    .toString(16)
    .padStart(4, '0')}]`,
  'gu',
);
const CUT_SECTIONS = /\(\s*(?:feat|ft|featuring|from)\b[^)]*\)|\[[^\]]*\]/gu;
const NOT_ALLOWED = /[^\p{L}\p{M}\p{N}\s]/gu;

/** Clean per docs/ARCHITECTURE.md "Checking a guess". Strips only U+0300..U+036F so Hindi vowel signs survive. */
export function cleanText(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(IGNORABLE_MARKS, '')
    .normalize('NFC')
    .replace(CUT_SECTIONS, ' ')
    .replace(/&/g, ' and ')
    .replace(NOT_ALLOWED, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  if (x.length === 0) return y.length;
  if (y.length === 0) return x.length;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      cur[j] = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = cur;
  }
  return prev[y.length] ?? 0;
}

/** Allowed edit distance for an answer of this many characters (spaces removed). */
export function editLimit(answerLength: number): number {
  if (answerLength <= MATCH_SHORT_MAX) return MATCH_LIMIT_SHORT;
  if (answerLength <= MATCH_MEDIUM_MAX) return MATCH_LIMIT_MEDIUM;
  return MATCH_LIMIT_LONG;
}

function numbersIn(text: string): string[] {
  return text.match(/\p{N}+/gu) ?? [];
}

/** Compare one cleaned guess with one cleaned answer. Numbers must match exactly. */
export function compareGuess(guess: string, answer: string): MatchResult {
  const g = guess.replace(/\s+/gu, '');
  const a = answer.replace(/\s+/gu, '');
  if (g === '' || a === '') return 'wrong';
  const answerNumbers = numbersIn(a);
  if (answerNumbers.length > 0 && answerNumbers.join(',') !== numbersIn(g).join(',')) return 'wrong';
  const length = Array.from(a).length;
  const limit = editLimit(length);
  const distance = levenshtein(g, a);
  if (distance <= limit) return 'correct';
  if (distance === limit + 1 && length >= MATCH_CLOSE_MIN_LENGTH) return 'close';
  return 'wrong';
}

const RANK: Record<MatchResult, number> = { wrong: 0, close: 1, correct: 2 };

/** The artist this text names, or null. Same typo rules as titles; close does not count. */
export function matchArtist(guess: string, artists: readonly string[]): string | null {
  return artists.find((name) => checkGuess(guess, { title: name, aliases: [] }) === 'correct') ?? null;
}

/** Cleaned text, once as it is and once with punctuation read as a space, so "Vale's" also gives "vale". */
function cleanedForms(text: string): string[] {
  return [text, text.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')].map(cleanText);
}

/** True if the text holds the whole name of an artist, or any longer word of one. Used to keep it out of open chat. */
export function mentionsArtist(text: string, artists: readonly string[]): boolean {
  const forms = cleanedForms(text);
  const words = new Set(forms.flatMap((form) => form.split(' ')));
  return artists.flatMap(cleanedForms).some(
    (name) =>
      name !== '' &&
      (forms.some((form) => ` ${form} `.includes(` ${name} `)) ||
        name.split(' ').some((word) => Array.from(word).length >= ARTIST_WORD_MIN_LENGTH && words.has(word))),
  );
}

/** Clean both sides, compare with the title and every alias, return the best result. */
export function checkGuess(guess: string, target: { title: string; aliases: string[] }): MatchResult {
  const g = cleanText(guess);
  let best: MatchResult = 'wrong';
  for (const answer of [target.title, ...target.aliases]) {
    const result = compareGuess(g, cleanText(answer));
    if (RANK[result] > RANK[best]) best = result;
    if (best === 'correct') break;
  }
  return best;
}
