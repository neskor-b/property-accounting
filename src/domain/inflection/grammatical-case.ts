export const grammaticalCases = [
  'NOMINATIVE',
  'GENITIVE',
  'DATIVE',
  'ACCUSATIVE',
  'ABLATIVE',
  'LOCATIVE',
  'VOCATIVE',
] as const;

export type GrammaticalCase = (typeof grammaticalCases)[number];

/** Nominative is the dictionary form: nothing to inflect. */
export type IndirectCase = Exclude<GrammaticalCase, 'NOMINATIVE'>;

export type GrammaticalGender = 'MASCULINE' | 'FEMININE';
