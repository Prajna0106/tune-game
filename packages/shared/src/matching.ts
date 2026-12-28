import type { MatchResult } from './types';

/** Clean per docs/ARCHITECTURE.md "Checking a guess". Strips only U+0300..U+036F so Hindi vowel signs survive. */
export function cleanText(_text: string): string {
  throw new Error('not implemented');
}

export function levenshtein(_a: string, _b: string): number {
  throw new Error('not implemented');
}

/** Allowed edit distance for an answer of this many characters (spaces removed). */
export function editLimit(_answerLength: number): number {
  throw new Error('not implemented');
}

/** Compare one cleaned guess with one cleaned answer. Numbers must match exactly. */
export function compareGuess(_guess: string, _answer: string): MatchResult {
  throw new Error('not implemented');
}

/** Clean both sides, compare with the title and every alias, return the best result. */
export function checkGuess(_guess: string, _target: { title: string; aliases: string[] }): MatchResult {
  throw new Error('not implemented');
}
