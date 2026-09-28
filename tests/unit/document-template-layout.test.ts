import { describe, expect, it } from 'vitest';
import {
  emptyLayout,
  parseLayout,
  validateLayout,
  type DocumentStructure,
  type LayoutRule,
  type TemplateLayout,
} from '../../src/domain/document-templates';

const structure: DocumentStructure = {
  paragraphs: [
    ...Array.from({ length: 3 }, () => ({ textLength: 3, location: { kind: 'BODY' as const } })),
    ...Array.from({ length: 9 }, (_, index) => ({
      textLength: 3,
      location: { kind: 'TABLE_CELL' as const, table: 0, row: Math.floor(index / 3), cell: index % 3 },
    })),
  ],
  tables: [{ rows: Array.from({ length: 3 }, (_, row) => ({
    cells: Array.from({ length: 3 }, (_, cell) => ({ paragraphs: [3 + row * 3 + cell] })),
  })) }],
};

function actLayout(): TemplateLayout {
  return {
    formatVersion: 1,
    fields: [{ key: 'f1', label: 'Дата', kind: 'DATE', source: { kind: 'MANUAL' } }],
    lists: [{ key: 'l1', label: 'Майно', columns: [
      { key: 'c1', label: '№', kind: 'TEXT', source: { kind: 'MANUAL' }, autoNumber: true },
      { key: 'c2', label: 'Назва', kind: 'TEXT', source: { kind: 'MANUAL' }, autoNumber: false },
      { key: 'c3', label: 'Кількість', kind: 'NUMBER', source: { kind: 'MANUAL' }, autoNumber: false },
    ] }],
    marks: [
      { at: { paragraph: 1, start: 0, end: 1 }, target: { field: 'f1' } },
      { at: { paragraph: 9, start: 0, end: 3 }, target: { list: 'l1', column: 'c1' } },
    ],
    repeats: [
      { kind: 'TABLE_ROW', list: 'l1', table: 0, row: 2, removeRows: [] },
      { kind: 'PARAGRAPHS', list: 'l1', firstParagraph: 0, lastParagraph: 0, removeParagraphs: [] },
    ],
  };
}

function rules(layout: TemplateLayout, document = structure): LayoutRule[] {
  const result = validateLayout(layout, document);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.error.violations.map((violation) => violation.rule);
}

describe('document template layout', () => {
  it('accepts the act layout', () => {
    expect(validateLayout(actLayout(), structure)).toEqual({ ok: true, value: actLayout() });
    expect(emptyLayout()).toEqual({ formatVersion: 1, fields: [], lists: [], marks: [], repeats: [] });
  });

  it('rejects RANGE_OUTSIDE_PARAGRAPH', () => {
    const layout = actLayout();
    layout.marks[0].at.end = 4;
    expect(rules(layout)).toContain('RANGE_OUTSIDE_PARAGRAPH');
  });

  it('rejects EMPTY_RANGE', () => {
    const layout = actLayout();
    layout.marks[0].at.end = 0;
    expect(rules(layout)).toContain('EMPTY_RANGE');
  });

  it('accepts zero-length mark only in an empty paragraph', () => {
    const layout = actLayout();
    layout.marks[0].at = { paragraph: 1, start: 0, end: 0 };
    const document: DocumentStructure = { ...structure, paragraphs: structure.paragraphs.map((paragraph, index) => index === 1 ? { ...paragraph, textLength: 0 } : paragraph) };
    expect(validateLayout(layout, document).ok).toBe(true);
    layout.marks[0].at = { paragraph: 1, start: 1, end: 1 };
    expect(rules(layout, document)).toContain('RANGE_OUTSIDE_PARAGRAPH');
  });

  it('rejects MARKS_OVERLAP', () => {
    const layout = actLayout();
    layout.marks.push({ at: { paragraph: 1, start: 0, end: 2 }, target: { field: 'f1' } });
    expect(rules(layout)).toContain('MARKS_OVERLAP');
  });

  it('rejects DUPLICATE_KEY', () => {
    const layout = actLayout();
    layout.fields.push({ key: 'c1', label: 'Повтор', kind: 'TEXT', source: { kind: 'MANUAL' } });
    expect(rules(layout)).toContain('DUPLICATE_KEY');
  });

  it('rejects EMPTY_LABEL', () => {
    const layout = actLayout();
    layout.fields[0].label = '  ';
    expect(rules(layout)).toContain('EMPTY_LABEL');
  });

  it('rejects UNKNOWN_TARGET', () => {
    const layout = actLayout();
    layout.marks[0].target = { field: 'missing' };
    expect(rules(layout)).toContain('UNKNOWN_TARGET');
  });

  it('rejects COLUMN_OUTSIDE_ITS_REPEAT', () => {
    const layout = actLayout();
    layout.marks.push({ at: { paragraph: 2, start: 0, end: 1 }, target: { list: 'l1', column: 'c2' } });
    expect(rules(layout)).toContain('COLUMN_OUTSIDE_ITS_REPEAT');
  });

  it('rejects FIELD_INSIDE_REPEAT', () => {
    const layout = actLayout();
    layout.marks[0].at.paragraph = 0;
    expect(rules(layout)).toContain('FIELD_INSIDE_REPEAT');
  });

  it('rejects REPEATS_OVERLAP', () => {
    const layout = actLayout();
    layout.repeats.push({ kind: 'PARAGRAPHS', list: 'l1', firstParagraph: 0, lastParagraph: 1, removeParagraphs: [] });
    expect(rules(layout)).toContain('REPEATS_OVERLAP');
  });

  it('rejects REPEAT_OUT_OF_RANGE', () => {
    const layout = actLayout();
    layout.repeats[0] = { kind: 'TABLE_ROW', list: 'l1', table: 0, row: 3, removeRows: [] };
    expect(rules(layout)).toContain('REPEAT_OUT_OF_RANGE');
  });

  it('rejects EXAMPLE_ROW_REMOVED', () => {
    const layout = actLayout();
    layout.repeats[0] = { kind: 'TABLE_ROW', list: 'l1', table: 0, row: 2, removeRows: [2] };
    expect(rules(layout)).toContain('EXAMPLE_ROW_REMOVED');
  });

  it('rejects REMOVED_ROW_FROM_OTHER_TABLE', () => {
    const layout = actLayout();
    layout.repeats[0] = { kind: 'TABLE_ROW', list: 'l1', table: 0, row: 2, removeRows: [3] };
    expect(rules(layout)).toContain('REMOVED_ROW_FROM_OTHER_TABLE');
  });

  it('rejects a removed row used by another table-row repeat', () => {
    const layout = actLayout();
    layout.repeats.push(
      { kind: 'TABLE_ROW', list: 'l1', table: 0, row: 0, removeRows: [1] },
      { kind: 'TABLE_ROW', list: 'l1', table: 0, row: 1, removeRows: [] },
    );
    expect(rules(layout)).toContain('EXAMPLE_ROW_REMOVED');
  });

  it('rejects a removed paragraph used by another paragraph repeat', () => {
    const layout = actLayout();
    layout.fields = [];
    layout.marks.shift();
    layout.repeats.push(
      { kind: 'PARAGRAPHS', list: 'l1', firstParagraph: 1, lastParagraph: 1, removeParagraphs: [2] },
      { kind: 'PARAGRAPHS', list: 'l1', firstParagraph: 2, lastParagraph: 2, removeParagraphs: [] },
    );
    expect(rules(layout)).toContain('EXAMPLE_ROW_REMOVED');
  });

  it('rejects a removed row containing a paragraph repeat', () => {
    const layout = actLayout();
    layout.repeats.push(
      { kind: 'TABLE_ROW', list: 'l1', table: 0, row: 0, removeRows: [1] },
      { kind: 'PARAGRAPHS', list: 'l1', firstParagraph: 6, lastParagraph: 6, removeParagraphs: [] },
    );
    expect(rules(layout)).toContain('EXAMPLE_ROW_REMOVED');
  });

  it('rejects a removed paragraph in a table-row repeat', () => {
    const layout = actLayout();
    layout.repeats[1] = { kind: 'PARAGRAPHS', list: 'l1', firstParagraph: 0, lastParagraph: 0, removeParagraphs: [6] };
    layout.repeats.push({ kind: 'TABLE_ROW', list: 'l1', table: 0, row: 1, removeRows: [] });
    expect(rules(layout)).toContain('EXAMPLE_ROW_REMOVED');
  });

  it('rejects MULTIPLE_AUTO_NUMBER_COLUMNS', () => {
    const layout = actLayout();
    layout.lists[0].columns[1].autoNumber = true;
    expect(rules(layout)).toContain('MULTIPLE_AUTO_NUMBER_COLUMNS');
  });

  it('rejects LIST_WITHOUT_REPEAT', () => {
    const layout = actLayout();
    layout.lists.push({ key: 'l2', label: 'Другий список', columns: [] });
    expect(rules(layout)).toContain('LIST_WITHOUT_REPEAT');
  });

  it('rejects AUTO_NUMBER_COLUMN_MARKED_NOWHERE', () => {
    const layout = actLayout();
    layout.marks.pop();
    expect(rules(layout)).toContain('AUTO_NUMBER_COLUMN_MARKED_NOWHERE');
  });

  it('parseLayout rejects unknown formatVersion', () => {
    expect(parseLayout('{"formatVersion":2,"fields":[],"lists":[],"marks":[],"repeats":[]}')).toMatchObject({ ok: false, error: { code: 'TEMPLATE_LAYOUT_INVALID' } });
  });

  it('parseLayout rejects malformed json', () => {
    expect(parseLayout('{')).toMatchObject({ ok: false, error: { code: 'TEMPLATE_LAYOUT_INVALID' } });
  });

  it('parseLayout rejects malformed nested structure', () => {
    expect(parseLayout('{"formatVersion":1,"fields":[{"key":"f1"}],"lists":[],"marks":[],"repeats":[]}').ok).toBe(false);
  });

  it('validateLayout reports every violation, not the first', () => {
    const layout = actLayout();
    layout.fields[0].label = '';
    layout.marks[0].at.end = 0;
    expect(rules(layout)).toEqual(['EMPTY_LABEL', 'EMPTY_RANGE']);
  });
});
