import { describe, expect, it } from 'vitest';
import { computeTemplateValues, validateComputations } from './computed-field';
import type { TemplateFieldKindSetting } from './field-kind';

const form = {
  fields: ['Разом', 'Позицій'],
  lists: [{ name: 'Майно', columns: ['Назва', 'Кількість', 'Ціна', 'Вартість'] }],
};
const kinds: TemplateFieldKindSetting[] = [
  {
    list: 'Майно',
    name: 'Вартість',
    kind: 'COMPUTED',
    computation: {
      operation: 'PRODUCT',
      list: 'Майно',
      left: 'Кількість',
      right: 'Ціна',
      format: 'MONEY',
    },
  },
  {
    list: null,
    name: 'Разом',
    kind: 'COMPUTED',
    computation: {
      operation: 'SUM_PRODUCT',
      list: 'Майно',
      left: 'Кількість',
      right: 'Ціна',
      format: 'MONEY',
    },
  },
  {
    list: null,
    name: 'Позицій',
    kind: 'COMPUTED',
    computation: { operation: 'COUNT', list: 'Майно', format: 'NUMBER' },
  },
];
const calculate = (rows: Record<string, string>[]) =>
  computeTemplateValues({
    form,
    fieldKinds: kinds,
    values: { fields: { Разом: '999' }, lists: { Майно: rows } },
  });

describe('computed template values', () => {
  it('bounds independent row products without summing their unused total', () => {
    const result = computeTemplateValues({
      form,
      fieldKinds: [kinds[0]],
      values: {
        fields: {},
        lists: {
          Майно: [
            { Кількість: '5000000000000', Ціна: '1' },
            { Кількість: '5000000000000', Ціна: '1' },
          ],
        },
      },
    });
    expect(result.issues).toEqual([]);
    expect(result.values.lists.Майно[0].Вартість).toBe(result.values.lists.Майно[1].Вартість);
  });
  it('rounds each money product before summing and ignores submitted results and empty rows', () => {
    const result = calculate([
      { Назва: 'A', Кількість: '0,5', Ціна: '0,01', Вартість: '999' },
      { Назва: 'B', Кількість: '0,5', Ціна: '0,01' },
      { Вартість: '999' },
    ]);
    expect(result.issues).toEqual([]);
    expect(result.values.fields).toEqual({ Разом: '0,02', Позицій: '2' });
    expect(result.values.lists.Майно.map((row) => row.Вартість)).toEqual(['0,01', '0,01', '']);
  });
  it('returns zero for an empty list and treats numeric zero as filled', () => {
    expect(calculate([]).values.fields.Разом).toBe('0,00');
    expect(calculate([{ Кількість: '0', Ціна: '0' }]).values.fields.Позицій).toBe('1');
  });
  it('accepts grouped Ukrainian numbers and rounds negative halves away from zero', () => {
    const result = calculate([{ Кількість: '-0.5', Ціна: '1 000,01' }]);
    expect(result.issues).toEqual([]);
    expect(result.values.fields.Разом).toBe('-500,01');
  });
  it('identifies missing and invalid source cells instead of silently adding zero', () => {
    for (const text of ['', 'abc', '1,2,3', '1 2', '1.2345']) {
      const result = calculate([{ Назва: 'A', Кількість: text, Ціна: '10' }]);
      expect(result.issues[0]).toMatchObject({ list: 'Майно', rowIndex: 0, name: 'Кількість' });
    }
  });
  it('rejects overflow without throwing', () => {
    expect(
      calculate([{ Кількість: '9007199254740991', Ціна: '9007199254740991' }]).issues.length,
    ).toBeGreaterThan(0);
  });
  it('sums quantities with three decimals exactly', () => {
    const result = computeTemplateValues({
      form,
      fieldKinds: [
        {
          list: null,
          name: 'Разом',
          kind: 'COMPUTED',
          computation: { operation: 'SUM', list: 'Майно', column: 'Кількість', format: 'QUANTITY' },
        },
      ],
      values: { fields: {}, lists: { Майно: [{ Кількість: '0,1' }, { Кількість: '0,2' }] } },
    });
    expect(result.values.fields.Разом).toBe('0,3');
  });
  it('rejects computed dependencies, unknown columns and mismatched scopes', () => {
    for (const computation of [
      { operation: 'SUM', list: 'Майно', column: 'Вартість', format: 'MONEY' },
      { operation: 'SUM', list: 'Майно', column: 'Немає', format: 'NUMBER' },
      { operation: 'PRODUCT', list: 'Майно', left: 'Кількість', right: 'Ціна', format: 'MONEY' },
    ] as const) {
      expect(
        validateComputations({
          form,
          fieldKinds: [
            ...kinds.filter((k) => k.name !== 'Разом'),
            { list: null, name: 'Разом', kind: 'COMPUTED', computation },
          ],
        }).ok,
      ).toBe(false);
    }
    expect(validateComputations({ form, fieldKinds: kinds }).ok).toBe(true);
  });
});
