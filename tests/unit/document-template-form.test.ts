import { describe, expect, it } from 'vitest';
import {
  templateFieldKinds,
  hasTemplateField,
  fillsFromOperationLine,
} from '../../src/domain/document-templates/field-kind';
import { templateFieldKindSchema } from '../../src/shared/document-templates/contract';
import {
  buildTemplateForm,
  type TemplateForm,
  type TemplateTag,
} from '../../src/domain/document-templates/template-form';

const field = (name: string): TemplateTag => ({ kind: 'FIELD', name, raw: name, children: [] });
const list = (name: string, children: readonly TemplateTag[]): TemplateTag => ({
  kind: 'LIST',
  name,
  raw: `#${name}`,
  children,
});
const unsupported = (name: string, raw: string): TemplateTag => ({
  kind: 'UNSUPPORTED',
  name,
  raw,
  children: [],
});

describe('buildTemplateForm', () => {
  it('builds a field', () => {
    expect(buildTemplateForm([field('ПІБ')])).toEqual({
      ok: true,
      value: { fields: ['ПІБ'], lists: [] },
    });
  });

  it('builds a list with columns in first-appearance order', () => {
    expect(
      buildTemplateForm([list('Позиції', [field('Назва'), field('Кількість'), field('Назва')])]),
    ).toEqual({
      ok: true,
      value: { fields: [], lists: [{ name: 'Позиції', columns: ['Назва', 'Кількість'] }] },
    });
  });

  it('merges a list used in a table and in paragraphs', () => {
    expect(
      buildTemplateForm([list('Позиції', [field('Назва')]), list('Позиції', [field('Кількість')])]),
    ).toEqual({
      ok: true,
      value: { fields: [], lists: [{ name: 'Позиції', columns: ['Назва', 'Кількість'] }] },
    });
  });

  it('keeps field order by first appearance', () => {
    expect(buildTemplateForm([field('Б'), field('А'), field('Б')])).toEqual({
      ok: true,
      value: { fields: ['Б', 'А'], lists: [] },
    });
  });

  it('rejects a nested list', () => {
    expect(
      buildTemplateForm([list('Зовнішній', [list('Внутрішній', [field('Назва')])])]),
    ).toMatchObject({
      ok: false,
      error: { issues: [{ tag: '#Внутрішній', problem: 'NESTED_LIST' }] },
    });
  });

  it('rejects inverted and raw tags', () => {
    expect(buildTemplateForm([unsupported('x', '^x'), unsupported('xml', '@xml')])).toMatchObject({
      ok: false,
      error: {
        issues: [
          { tag: '^x', problem: 'UNSUPPORTED_TAG' },
          { tag: '@xml', problem: 'UNSUPPORTED_TAG' },
        ],
      },
    });
  });

  it('explains why the current-scope tag is unsupported', () => {
    expect(buildTemplateForm([unsupported('.', '.')])).toMatchObject({
      ok: false,
      error: {
        issues: [
          {
            tag: '.',
            problem: 'UNSUPPORTED_TAG',
            explanation: 'Мітка {.} посилається на весь поточний контекст і не підтримується',
          },
        ],
      },
    });
  });

  it('explains why a current-scope loop is unsupported', () => {
    expect(buildTemplateForm([unsupported('.', '#.')])).toMatchObject({
      ok: false,
      error: {
        issues: [
          {
            tag: '#.',
            problem: 'UNSUPPORTED_TAG',
            explanation: 'Мітка {#.} посилається на весь поточний контекст і не підтримується',
          },
        ],
      },
    });
  });

  it('rejects a name used as field and list', () => {
    expect(buildTemplateForm([field('Рядки'), list('Рядки', [field('Назва')])])).toMatchObject({
      ok: false,
      error: { issues: [{ problem: 'NAME_USED_AS_FIELD_AND_LIST' }] },
    });
  });

  it('rejects a document without tags', () => {
    expect(buildTemplateForm([])).toMatchObject({
      ok: false,
      error: { issues: [{ problem: 'NO_TAGS' }] },
    });
  });

  it('reports every problem', () => {
    const result = buildTemplateForm([
      field('Збіг'),
      list('Збіг', [list('Вкладений', [])]),
      unsupported('x', '^x'),
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.error.issues.map((issue) => issue.problem)).toEqual([
        'NAME_USED_AS_FIELD_AND_LIST',
        'NESTED_LIST',
        'UNSUPPORTED_TAG',
      ]);
  });

  it('reports unsupported and deeper nested tags inside an invalid nested list', () => {
    const result = buildTemplateForm([
      list('Зовнішній', [list('Вкладений', [unsupported('xml', '@xml'), list('Глибше', [])])]),
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.error.issues.map((issue) => issue.problem)).toEqual([
        'NESTED_LIST',
        'UNSUPPORTED_TAG',
        'NESTED_LIST',
      ]);
  });
});

describe('hasTemplateField', () => {
  const form: TemplateForm = { fields: ['ПІБ'], lists: [{ name: 'Позиції', columns: ['Назва'] }] };

  it('finds a field and a list column by address', () => {
    expect(hasTemplateField(form, { list: null, name: 'ПІБ' })).toBe(true);
    expect(hasTemplateField(form, { list: 'Позиції', name: 'Назва' })).toBe(true);
  });

  it('does not mix fields, columns and lists', () => {
    expect(hasTemplateField(form, { list: null, name: 'Назва' })).toBe(false);
    expect(hasTemplateField(form, { list: 'Позиції', name: 'ПІБ' })).toBe(false);
    expect(hasTemplateField(form, { list: 'Інше', name: 'Назва' })).toBe(false);
  });
});

describe('templateFieldKinds', () => {
  it('matches the kinds accepted at the IPC boundary', () => {
    expect(templateFieldKindSchema.options).toEqual([...templateFieldKinds]);
  });

  it('keeps the nomenclature kind and adds the inventory number kind beside it', () => {
    expect(templateFieldKinds).toContain('INVENTORY_NOMENCLATURE_NUMBER');
    expect(templateFieldKinds).toContain('INVENTORY_NUMBER');
    expect(fillsFromOperationLine('INVENTORY_NUMBER')).toBe(true);
  });
});

describe('fillsFromOperationLine', () => {
  it('fills inventory and operation quantity kinds from an operation line only', () => {
    expect(
      (
        [
          'INVENTORY_NAME',
          'INVENTORY_SERVICE_START',
          'INVENTORY_SERVICE_TERM',
          'OPERATION_QUANTITY',
          'LOCATION',
          'TEXT',
        ] as const
      ).map(fillsFromOperationLine),
    ).toEqual([true, true, true, true, false, false]);
  });
});
