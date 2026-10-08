export type TextToken = { kind: 'SPACE' | 'WORD' | 'FIXED'; text: string };

export type PersonNameParts = {
  familyName: string;
  givenName: string | null;
  patronymicName: string | null;
};

// A word is letters joined by apostrophes or hyphens; anything with digits, dots or quotes stays fixed.
const wordPattern = /^[\p{L}'ʼ’-]+$/u;
const hasLetter = /\p{L}/u;

export function splitWords(text: string): readonly TextToken[] {
  return (text.match(/\s+|\S+/gu) ?? []).map((chunk): TextToken => {
    if (/^\s/u.test(chunk)) return { kind: 'SPACE', text: chunk };
    return {
      kind: wordPattern.test(chunk) && hasLetter.test(chunk) ? 'WORD' : 'FIXED',
      text: chunk,
    };
  });
}

export function joinTokens(tokens: readonly TextToken[]): string {
  return tokens.map((token) => token.text).join('');
}

/** Initials are fixed tokens, so they never count as a name part. */
export function recognizePersonName(tokens: readonly TextToken[]): PersonNameParts | null {
  const words = tokens.filter((token) => token.kind === 'WORD').map((token) => token.text);
  if (words.length === 0 || words.length > 3) return null;
  return { familyName: words[0], givenName: words[1] ?? null, patronymicName: words[2] ?? null };
}

export function applyLetterCase(input: { pattern: string; word: string }): string {
  const patternSegments = input.pattern.split('-');
  const wordSegments = input.word.split('-');
  if (patternSegments.length === wordSegments.length && patternSegments.length > 1) {
    return wordSegments
      .map((word, index) => applyLetterCase({ pattern: patternSegments[index], word }))
      .join('-');
  }
  const letters = [...input.pattern].filter((character) => /\p{L}/u.test(character));
  const isUpper = (character: string) => character === character.toLocaleUpperCase('uk-UA');
  const lower = input.word.toLocaleLowerCase('uk-UA');
  if (letters.length > 1 && letters.every(isUpper)) return input.word.toLocaleUpperCase('uk-UA');
  if (letters.length > 0 && isUpper(letters[0]))
    return lower.charAt(0).toLocaleUpperCase('uk-UA') + lower.slice(1);
  return lower;
}
