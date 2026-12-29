import { describe, expect, it } from 'vitest';
import { checkGuess, cleanText, compareGuess, editLimit, levenshtein, matchArtist, mentionsArtist } from './matching';

describe('checkGuess table', () => {
  it.each([
    ['Tum Hi Ho', 'tum hi ho', 'correct'],
    ['Tum Hi Ho', 'TumHiHo!', 'correct'],
    ['Tum Hi Ho', 'tum hi hoo', 'correct'],
    ['Tum Hi Ho', 'tum he hoo', 'close'],
    ['Tum Hi Ho', 'kal ho naa ho', 'wrong'],
    ['तुम ही हो', 'तुम ही हो', 'correct'],
    ['Hello', 'helo', 'correct'],
    ['Hello', 'hell', 'correct'],
    ['Hello', 'yellow', 'close'],
    ['Fire', 'fore', 'wrong'],
    ['Summer of 69', 'summer of 68', 'wrong'],
    ['Summer of 69', 'sumer of 69', 'correct'],
    ['Déjà Vu', 'deja vu', 'correct'],
    ['Example (feat. Someone)', 'example', 'correct'],
  ])('%s / %s = %s', (title, guess, expected) => {
    expect(checkGuess(guess, { title, aliases: [] })).toBe(expected);
  });
});

describe('cleanText', () => {
  it('cuts feat, from and bracket sections', () => {
    expect(cleanText('Song (From the film X)')).toBe('song');
    expect(cleanText('Song [Remastered 2011]')).toBe('song');
    expect(cleanText('Song (feat. A & B)')).toBe('song');
  });
  it('turns & into and', () => expect(cleanText('Rock & Roll')).toBe('rock and roll'));
  it('keeps Hindi vowel signs and strips only U+0300..U+036F', () => {
    expect(cleanText('तुम')).toBe('तुम');
    expect(cleanText('ही')).toBe('ही');
    expect(cleanText('e\u0301')).toBe('e');
  });
  it('collapses spaces and punctuation', () => expect(cleanText('  A!!   b, c ')).toBe('a b c'));
  it('can clean to empty', () => expect(cleanText('!!! ???')).toBe(''));
});

describe('pieces', () => {
  it('levenshtein', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
  });
  it('editLimit boundaries', () => {
    expect([0, 4, 5, 8, 9, 20].map(editLimit)).toEqual([0, 0, 1, 1, 2, 2]);
  });
  it('compareGuess is wrong for empty sides', () => {
    expect(compareGuess('', 'abc')).toBe('wrong');
    expect(compareGuess('abc', '')).toBe('wrong');
  });
});

describe('aliases and edge cases', () => {
  const target = { title: 'Kyun', aliases: ['Kyon', 'Kyu'] };
  it('alias matches', () => expect(checkGuess('kyon', target)).toBe('correct'));
  it('takes the best result across title and aliases', () => {
    const t = { title: 'Completely Different', aliases: ['Hello there'] };
    expect(checkGuess('hello thre', t)).toBe('correct');
    expect(checkGuess('hello txxxe', { title: 'Zzzzzzzzz', aliases: ['Hello there'] })).toBe('close');
  });
  it('answer that cleans to empty never matches', () => {
    expect(checkGuess('!!!', { title: '???', aliases: [] })).toBe('wrong');
    expect(checkGuess('', { title: 'abc', aliases: [] })).toBe('wrong');
  });
  it('numbers must match exactly', () => {
    expect(checkGuess('summer of 6', { title: 'Summer of 69', aliases: [] })).toBe('wrong');
    expect(checkGuess('summer of 69', { title: 'Summer of 69', aliases: [] })).toBe('correct');
  });
  it('Hindi vowel sign difference is a real difference', () => {
    expect(compareGuess('तम', 'तुम')).toBe('wrong'); // 2-3 chars: no typos allowed
  });
});

describe('matchArtist', () => {
  it('mentionsArtist finds a whole name, or one longer word of it, inside a message', () => {
    const artists = ['Arijit Singh', 'U2', 'मोहित चौहान'];
    for (const text of ['it is Arijit!', "singh's best", 'surely u2, no?', 'ये मोहित है', '(arijit)']) {
      expect(mentionsArtist(text, artists), text).toBe(true);
    }
    for (const text of ['arijitesque', 'no idea', 'you too', '']) expect(mentionsArtist(text, artists), text).toBe(false);
    expect(mentionsArtist('all of the sia songs', ['Sia'])).toBe(true);
    expect(mentionsArtist('the one', ['Abc Def'])).toBe(false); // short words alone give nothing away
    expect(mentionsArtist('anything', ['???'])).toBe(false);
  });

  it('finds any listed artist with the title typo rules', () => {
    const artists = ['Arijit Singh', 'Mithoon'];
    expect(matchArtist('arijit sing', artists)).toBe('Arijit Singh');
    expect(matchArtist('MITHOON!', artists)).toBe('Mithoon');
    expect(matchArtist('someone else', artists)).toBeNull();
    expect(matchArtist('', artists)).toBeNull();
  });
});
