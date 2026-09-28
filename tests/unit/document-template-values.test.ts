import { describe, expect, it } from 'vitest';
import {
  buildRenderData,
  discardUnknownValues,
  validateGenerationValues,
  type GenerationValues,
  type TemplateLayout,
} from '../../src/domain/document-templates';

const layout: TemplateLayout = {
  formatVersion: 1,
  fields: [
    { key: 'date', label: 'Дата', kind: 'DATE', source: { kind: 'MANUAL' } },
    { key: 'note', label: 'Примітка', kind: 'MULTILINE_TEXT', source: { kind: 'MANUAL' } },
    { key: 'total', label: 'Сума', kind: 'NUMBER', source: { kind: 'MANUAL' } },
  ],
  lists: [{
    key: 'items', label: 'Майно', columns: [
      { key: 'position', label: '№', kind: 'TEXT', source: { kind: 'MANUAL' }, autoNumber: true },
      { key: 'name', label: 'Назва', kind: 'TEXT', source: { kind: 'MANUAL' }, autoNumber: false },
      { key: 'received', label: 'Дата отримання', kind: 'DATE', source: { kind: 'MANUAL' }, autoNumber: false },
      { key: 'quantity', label: 'Кількість', kind: 'NUMBER', source: { kind: 'MANUAL' }, autoNumber: false },
    ],
  }],
  marks: [], repeats: [],
};

function values(fields: Record<string, string> = {}, rows: readonly Record<string, string>[] = []): GenerationValues {
  return { fields, lists: { items: rows } };
}

describe('document template generation values', () => {
  it('formats calendar dates as dd.mm.yyyy in fields and list rows', () => {
    expect(buildRenderData(layout, values({ date: '2026-10-10' }, [{ received: '2026-02-28' }]))).toMatchObject({
      date: '10.10.2026', items: [{ received: '28.02.2026' }],
    });
  });

  it('numbers list rows from 1 with a dot', () => {
    expect(buildRenderData(layout, values({}, [{ name: 'А' }, { name: 'Б' }]))).toMatchObject({
      items: [{ position: '1.' }, { position: '2.' }],
    });
  });

  it('fills missing fields, lists, and list columns with empty values', () => {
    expect(buildRenderData(layout, { fields: {}, lists: { items: [{}] } })).toEqual({
      date: '', note: '', total: '',
      items: [{ position: '1.', name: '', received: '', quantity: '' }],
    });
    expect(buildRenderData(layout, { fields: {}, lists: {} })).toMatchObject({ items: [] });
  });

  it('rejects unknown field, list, and column keys', () => {
    const result = validateGenerationValues(layout, {
      fields: { oldField: 'x' }, lists: { oldList: [], items: [{ oldColumn: 'x' }] },
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'GENERATION_VALUES_INVALID' } });
    if (!result.ok) expect(result.error.keys).toEqual(['oldField', 'oldList', 'oldColumn']);
  });

  it('rejects a value for an auto-numbered column', () => {
    const result = validateGenerationValues(layout, values({}, [{ position: '' }]));
    expect(result).toMatchObject({ ok: false, error: { keys: ['position'] } });
  });

  it('rejects non-calendar dates and malformed numbers', () => {
    const result = validateGenerationValues(layout, values(
      { date: '2026-02-30', total: '1e3' }, [{ received: '2025-13-01', quantity: '1 000' }],
    ));
    expect(result).toMatchObject({ ok: false, error: { keys: ['date', 'total', 'received', 'quantity'] } });
  });

  it('rejects runtime non-string field values for text and number kinds', () => {
    const malformed = { fields: { note: 42, total: 123 }, lists: {} } as unknown as GenerationValues;
    expect(validateGenerationValues(layout, malformed)).toMatchObject({
      ok: false, error: { keys: ['note', 'total'] },
    });
  });

  it('rejects runtime non-string list column values for text and number kinds', () => {
    const malformed = { fields: {}, lists: { items: [{ name: 42, quantity: 123 }] } } as unknown as GenerationValues;
    expect(validateGenerationValues(layout, malformed)).toMatchObject({
      ok: false, error: { keys: ['name', 'quantity'] },
    });
  });

  it('accepts empty strings for every editable kind and preserves number text', () => {
    const input = values({ date: '', note: '', total: '-001,50' }, [{ name: '', received: '', quantity: '' }]);
    expect(validateGenerationValues(layout, input)).toEqual({ ok: true, value: input });
    expect(buildRenderData(layout, input)).toMatchObject({ total: '-001,50', items: [{ quantity: '' }] });
  });

  it('keeps known values and names dropped field, list, and column keys', () => {
    expect(discardUnknownValues(layout, {
      fields: { date: '2026-10-10', removedField: 'x' },
      lists: { items: [{ name: 'Стіл', removedColumn: 'y' }], removedList: [{ old: 'z' }] },
    })).toEqual({
      values: { fields: { date: '2026-10-10' }, lists: { items: [{ name: 'Стіл' }] } },
      discardedLabels: ['removedField', 'removedColumn', 'removedList'],
    });
  });

  it('reports a removed column once across multiple saved rows', () => {
    expect(discardUnknownValues(layout, values({}, [
      { name: 'А', removedColumn: 'x' }, { name: 'Б', removedColumn: 'y' },
    ])).discardedLabels).toEqual(['removedColumn']);
  });

  it('accepts leap day only in leap years', () => {
    expect(validateGenerationValues(layout, values({ date: '2024-02-29' })).ok).toBe(true);
    expect(validateGenerationValues(layout, values({ date: '2100-02-29' }))).toMatchObject({
      ok: false, error: { keys: ['date'] },
    });
  });
});
