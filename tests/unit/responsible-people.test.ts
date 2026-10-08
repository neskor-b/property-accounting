import { describe, expect, it } from 'vitest';
import { normalizeAttributeName, planAttributeValues } from '../../src/domain/responsible-people/responsible-people';

describe('normalizeAttributeName', () => {
  it.each(['', '  ', 'я'.repeat(201)])('rejects %j', (name) => {
    expect(normalizeAttributeName(name)).toEqual({
      ok: false,
      error: {
        code: 'PERSON_ATTRIBUTE_NAME_REQUIRED',
        message: 'Назва реквізиту має містити від 1 до 200 символів',
      },
    });
  });

  it('trims and folds the name', () => {
    expect(normalizeAttributeName(' Звання ')).toEqual({
      ok: true,
      value: { name: 'Звання', folded: 'звання' },
    });
  });

  it('accepts exactly 200 characters', () => {
    expect(normalizeAttributeName('я'.repeat(200))).toMatchObject({ ok: true });
  });
});

describe('planAttributeValues', () => {
  const attributes = [
    { id: 'rank', isActive: true },
    { id: 'post', isActive: true },
    { id: 'old', isActive: false },
  ];

  it('upserts trimmed values', () => {
    expect(
      planAttributeValues({
        requested: [
          { attributeId: 'rank', value: ' солдат ' },
          { attributeId: 'post', value: 'водій' },
        ],
        attributes,
      }),
    ).toEqual({
      ok: true,
      value: {
        upserts: [
          { attributeId: 'rank', value: 'солдат' },
          { attributeId: 'post', value: 'водій' },
        ],
        removals: [],
      },
    });
  });

  it('removes an empty or blank value', () => {
    expect(
      planAttributeValues({
        requested: [
          { attributeId: 'rank', value: '' },
          { attributeId: 'post', value: '   ' },
        ],
        attributes,
      }),
    ).toEqual({ ok: true, value: { upserts: [], removals: ['rank', 'post'] } });
  });

  it('removes an active attribute absent from the request', () => {
    expect(
      planAttributeValues({ requested: [{ attributeId: 'rank', value: 'солдат' }], attributes }),
    ).toEqual({
      ok: true,
      value: { upserts: [{ attributeId: 'rank', value: 'солдат' }], removals: ['post'] },
    });
  });

  it('rejects an unknown attribute', () => {
    expect(
      planAttributeValues({ requested: [{ attributeId: 'missing', value: 'x' }], attributes }),
    ).toEqual({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND', message: 'Реквізит не знайдено' },
    });
  });

  it('rejects a value for an inactive attribute', () => {
    expect(
      planAttributeValues({ requested: [{ attributeId: 'old', value: 'x' }], attributes }),
    ).toEqual({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_INACTIVE', message: 'Реквізит деактивовано' },
    });
  });

  it('rejects a value over 500 characters', () => {
    expect(
      planAttributeValues({
        requested: [{ attributeId: 'rank', value: 'я'.repeat(501) }],
        attributes,
      }),
    ).toEqual({
      ok: false,
      error: {
        code: 'PERSON_ATTRIBUTE_VALUE_TOO_LONG',
        message: 'Значення реквізиту має містити не більше 500 символів',
      },
    });
  });

  it('never touches inactive attributes', () => {
    const plan = planAttributeValues({ requested: [], attributes });
    expect(plan).toEqual({ ok: true, value: { upserts: [], removals: ['rank', 'post'] } });
  });
});
