import { describe, expect, it } from 'vitest';
import { ShevchenkoInflector } from '../../src/infrastructure/inflection/shevchenko-inflector';

const inflector = new ShevchenkoInflector();
const nescorozhenyi = {
  familyName: 'Нескорожений',
  givenName: 'Богдан',
  patronymicName: 'Святославович',
};

describe('ShevchenkoInflector', () => {
  it('detects a masculine gender from the given and patronymic names', async () => {
    expect(
      await inflector.detectGender({ givenName: 'Богдан', patronymicName: 'Святославович' }),
    ).toBe('MASCULINE');
  });

  it('detects a feminine gender', async () => {
    expect(await inflector.detectGender({ givenName: 'Олена', patronymicName: 'Петрівна' })).toBe(
      'FEMININE',
    );
  });

  it('reports an unknown gender without calling the library when there are no names', async () => {
    expect(await inflector.detectGender({ givenName: null, patronymicName: null })).toBeNull();
  });

  it.each([
    [
      'GENITIVE',
      { familyName: 'Нескороженого', givenName: 'Богдана', patronymicName: 'Святославовича' },
    ],
    [
      'DATIVE',
      { familyName: 'Нескороженому', givenName: 'Богдану', patronymicName: 'Святославовичу' },
    ],
    [
      'ACCUSATIVE',
      { familyName: 'Нескороженого', givenName: 'Богдана', patronymicName: 'Святославовича' },
    ],
    [
      'ABLATIVE',
      { familyName: 'Нескороженим', givenName: 'Богданом', patronymicName: 'Святославовичем' },
    ],
    [
      'LOCATIVE',
      { familyName: 'Нескороженому', givenName: 'Богданові', patronymicName: 'Святославовичу' },
    ],
    [
      'VOCATIVE',
      { familyName: 'Нескорожений', givenName: 'Богдане', patronymicName: 'Святославовичу' },
    ],
  ] as const)('inflects a masculine full name in %s', async (grammaticalCase, expected) => {
    expect(
      await inflector.inflectName({ ...nescorozhenyi, gender: 'MASCULINE', grammaticalCase }),
    ).toEqual(expected);
  });

  it('inflects a feminine full name in the dative', async () => {
    const name = await inflector.inflectName({
      familyName: 'Іваненко',
      givenName: 'Олена',
      patronymicName: 'Петрівна',
      gender: 'FEMININE',
      grammaticalCase: 'DATIVE',
    });
    expect(name).toEqual({
      familyName: 'Іваненко',
      givenName: 'Олені',
      patronymicName: 'Петрівні',
    });
  });

  it('inflects a lone family name and leaves the absent parts null', async () => {
    const name = await inflector.inflectName({
      familyName: 'Нескорожений',
      givenName: null,
      patronymicName: null,
      gender: 'MASCULINE',
      grammaticalCase: 'DATIVE',
    });
    expect(name).toEqual({ familyName: 'Нескороженому', givenName: null, patronymicName: null });
  });

  it.each([
    ['старший', 'старшому'],
    ['солдат', 'солдату'],
  ])('inflects the word %s as a masculine family name in the dative', async (word, expected) => {
    const name = await inflector.inflectName({
      familyName: word,
      givenName: null,
      patronymicName: null,
      gender: 'MASCULINE',
      grammaticalCase: 'DATIVE',
    });
    expect(name.familyName).toBe(expected);
  });
});
