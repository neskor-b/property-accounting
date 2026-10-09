import { describe, expect, it } from 'vitest';
import { InflectorError, type Inflector } from '../../src/application/document-templates/ports';
import { InflectTemplateValues } from '../../src/application/document-templates/inflect-template-values';
import type { GrammaticalGender } from '../../src/domain/inflection';

type NameCall = Parameters<Inflector['inflectName']>[0];

function fakeInflector(options: { detected?: GrammaticalGender | null; failWith?: Error } = {}) {
  const nameCalls: NameCall[] = [];
  let detectCalls = 0;
  const inflector: Inflector = {
    async detectGender() {
      detectCalls += 1;
      return options.detected ?? null;
    },
    async inflectName(input) {
      if (options.failWith) throw options.failWith;
      nameCalls.push(input);
      const suffix = input.grammaticalCase === 'GENITIVE' ? 'а' : 'у';
      const mark = (part: string | null) => (part === null ? null : `${part}${suffix}`);
      return {
        familyName: mark(input.familyName) ?? '',
        givenName: mark(input.givenName),
        patronymicName: mark(input.patronymicName),
      };
    },
  };
  return { inflector, nameCalls, detectCalls: () => detectCalls };
}

async function inflectOne(input: {
  fake?: ReturnType<typeof fakeInflector>;
  text: string;
  grammaticalCase?: 'NOMINATIVE' | 'GENITIVE' | 'DATIVE';
  as: 'PERSON_NAME' | 'PHRASE';
  gender?: GrammaticalGender | null;
}) {
  const fake = input.fake ?? fakeInflector();
  const result = await new InflectTemplateValues(fake.inflector).inflect([
    {
      text: input.text,
      grammaticalCase: input.grammaticalCase ?? 'DATIVE',
      as: input.as,
      gender: input.gender ?? null,
    },
  ]);
  if (!result.ok) throw new Error(`unexpected failure ${result.error.code}`);
  return { value: result.value[0], fake };
}

describe('InflectTemplateValues', () => {
  it('returns nominative unchanged without calling the inflector', async () => {
    const { value, fake } = await inflectOne({
      text: 'Нескорожений Богдан',
      grammaticalCase: 'NOMINATIVE',
      as: 'PERSON_NAME',
    });
    expect(value).toEqual({ text: 'Нескорожений Богдан', warning: null });
    expect(fake.nameCalls).toEqual([]);
    expect(fake.detectCalls()).toBe(0);
  });

  it('keeps empty text empty without a warning', async () => {
    const { value } = await inflectOne({ text: '  ', as: 'PERSON_NAME' });
    expect(value).toEqual({ text: '  ', warning: null });
  });

  it('inflects family name with initials as masculine and warns', async () => {
    const { value, fake } = await inflectOne({ text: 'Нескорожений Б.С.', as: 'PERSON_NAME' });
    expect(value).toEqual({ text: 'Нескороженийу Б.С.', warning: 'GENDER_UNKNOWN' });
    expect(fake.nameCalls).toEqual([
      {
        gender: 'MASCULINE',
        grammaticalCase: 'DATIVE',
        familyName: 'Нескорожений',
        givenName: null,
        patronymicName: null,
      },
    ]);
  });

  it('does not recognize four words', async () => {
    const { value, fake } = await inflectOne({ text: 'один два три чотири', as: 'PERSON_NAME' });
    expect(value).toEqual({ text: 'один два три чотири', warning: 'NAME_NOT_RECOGNIZED' });
    expect(fake.nameCalls).toEqual([]);
  });

  it('does not throw for a name in given-family order', async () => {
    const { value } = await inflectOne({ text: 'Богдан НЕСКОРОЖЕНИЙ', as: 'PERSON_NAME' });
    expect(value.warning).toBe('GENDER_UNKNOWN');
    expect(value.text).toBe('Богдану НЕСКОРОЖЕНИЙУ');
  });

  it('lets an explicit gender win over detection and drops the warning', async () => {
    const fake = fakeInflector({ detected: 'MASCULINE' });
    const { value } = await inflectOne({
      fake,
      text: 'Іваненко О.П.',
      as: 'PERSON_NAME',
      gender: 'FEMININE',
    });
    expect(value.warning).toBeNull();
    expect(fake.nameCalls[0].gender).toBe('FEMININE');
    expect(fake.detectCalls()).toBe(0);
  });

  it('uses the detected gender when none is given', async () => {
    const fake = fakeInflector({ detected: 'FEMININE' });
    const { value } = await inflectOne({
      fake,
      text: 'Іваненко Олена Петрівна',
      as: 'PERSON_NAME',
    });
    expect(value.warning).toBeNull();
    expect(fake.nameCalls[0]).toMatchObject({
      gender: 'FEMININE',
      givenName: 'Олена',
      patronymicName: 'Петрівна',
    });
  });

  it('ignores the gender for a phrase', async () => {
    const { fake } = await inflectOne({ text: 'солдат', as: 'PHRASE', gender: 'FEMININE' });
    expect(fake.nameCalls.map((call) => call.gender)).toEqual(['MASCULINE']);
  });

  it('inflects each word of a phrase as a masculine family name and keeps fixed tokens', async () => {
    const { value, fake } = await inflectOne({ text: 'ст. старший солдат 3070', as: 'PHRASE' });
    expect(value).toEqual({ text: 'ст. старшийу солдату 3070', warning: null });
    expect(
      fake.nameCalls.map((call) => [call.familyName, call.givenName, call.patronymicName]),
    ).toEqual([
      ['старший', null, null],
      ['солдат', null, null],
    ]);
  });

  it('keeps letter case and spacing', async () => {
    const { value } = await inflectOne({ text: 'Старший  СОЛДАТ', as: 'PHRASE' });
    expect(value.text).toBe('Старшийу  СОЛДАТУ');
  });

  it('keeps item order', async () => {
    const result = await new InflectTemplateValues(fakeInflector().inflector).inflect([
      { text: 'один', grammaticalCase: 'GENITIVE', as: 'PHRASE', gender: null },
      { text: 'два', grammaticalCase: 'NOMINATIVE', as: 'PHRASE', gender: null },
      { text: 'три', grammaticalCase: 'DATIVE', as: 'PHRASE', gender: null },
    ]);
    expect(result).toEqual({
      ok: true,
      value: [
        { text: 'одина', warning: null },
        { text: 'два', warning: null },
        { text: 'триу', warning: null },
      ],
    });
  });

  it('turns an InflectorError into INFLECTION_FAILED', async () => {
    const result = await new InflectTemplateValues(
      fakeInflector({ failWith: new InflectorError() }).inflector,
    ).inflect([{ text: 'солдат', grammaticalCase: 'DATIVE', as: 'PHRASE', gender: null }]);
    expect(result).toEqual({
      ok: false,
      error: { code: 'INFLECTION_FAILED', message: 'Не вдалося відмінити значення' },
    });
  });

  it('does not hide a programming error behind INFLECTION_FAILED', async () => {
    await expect(
      new InflectTemplateValues(
        fakeInflector({ failWith: new TypeError('bug') }).inflector,
      ).inflect([{ text: 'солдат', grammaticalCase: 'DATIVE', as: 'PHRASE', gender: null }]),
    ).rejects.toThrow(TypeError);
  });
});
