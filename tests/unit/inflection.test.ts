import { describe, expect, it } from 'vitest';
import {
  applyLetterCase,
  grammaticalCases,
  joinTokens,
  recognizePersonName,
  splitWords,
} from '../../src/domain/inflection';

describe('grammaticalCases', () => {
  it('lists the seven cases in grammar order', () => {
    expect(grammaticalCases).toEqual([
      'NOMINATIVE',
      'GENITIVE',
      'DATIVE',
      'ACCUSATIVE',
      'ABLATIVE',
      'LOCATIVE',
      'VOCATIVE',
    ]);
  });
});

describe('splitWords', () => {
  it('separates words, spaces and fixed tokens', () => {
    expect(splitWords('Нескорожений  Б.С.')).toEqual([
      { kind: 'WORD', text: 'Нескорожений' },
      { kind: 'SPACE', text: '  ' },
      { kind: 'FIXED', text: 'Б.С.' },
    ]);
  });

  it.each(['Нечуй-Левицький', "Мар'яна", 'Марʼяна', 'Мар’яна'])('keeps %s as one word', (text) => {
    expect(splitWords(text)).toEqual([{ kind: 'WORD', text }]);
  });

  it.each(['ст.', '№7', '3070', '-', '"солдат"'])('treats %s as fixed', (text) => {
    expect(splitWords(text)).toEqual([{ kind: 'FIXED', text }]);
  });

  it.each(['Нескорожений  Б.С.', 'один\tдва  три', ' початок і кінець ', ''])(
    'joins back to the same text: %j',
    (text) => {
      expect(joinTokens(splitWords(text))).toBe(text);
    },
  );
});

describe('recognizePersonName', () => {
  const recognize = (text: string) => recognizePersonName(splitWords(text));

  it('reads one word as a family name', () => {
    expect(recognize('Нескорожений')).toEqual({
      familyName: 'Нескорожений',
      givenName: null,
      patronymicName: null,
    });
  });

  it('reads two words as family and given name', () => {
    expect(recognize('Нескорожений Богдан')).toEqual({
      familyName: 'Нескорожений',
      givenName: 'Богдан',
      patronymicName: null,
    });
  });

  it('reads three words in order', () => {
    expect(recognize('Нескорожений Богдан Святославович')).toEqual({
      familyName: 'Нескорожений',
      givenName: 'Богдан',
      patronymicName: 'Святославович',
    });
  });

  it('ignores initials', () => {
    expect(recognize('Нескорожений Б.С.')).toEqual({
      familyName: 'Нескорожений',
      givenName: null,
      patronymicName: null,
    });
  });

  it('refuses four words', () => {
    expect(recognize('один два три чотири')).toBeNull();
  });

  it('refuses initials without a word', () => {
    expect(recognize('Б.С.')).toBeNull();
  });
});

describe('applyLetterCase', () => {
  it.each([
    ['НЕСКОРОЖЕНИЙ', 'нескороженому', 'НЕСКОРОЖЕНОМУ'],
    ['Старший', 'старшому', 'Старшому'],
    ['солдат', 'солдату', 'солдату'],
    ['Нечуй-Левицький', 'нечуй-левицькому', 'Нечуй-Левицькому'],
  ])('copies the case of %s onto %s', (pattern, word, expected) => {
    expect(applyLetterCase({ pattern, word })).toBe(expected);
  });
});
