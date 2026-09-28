import { err, ok, type Result } from '../result';

export type ValueSource = { kind: 'MANUAL' };
export type ValueKind = 'TEXT' | 'MULTILINE_TEXT' | 'DATE' | 'NUMBER';
export type TemplateField = { key: string; label: string; kind: ValueKind; source: ValueSource };
export type ListColumn = { key: string; label: string; kind: ValueKind; source: ValueSource; autoNumber: boolean };
export type TemplateList = { key: string; label: string; columns: ListColumn[] };
export type TextAddress = { paragraph: number; start: number; end: number };
export type FieldMark = { at: TextAddress; target: { field: string } | { list: string; column: string } };
export type Repeat =
  | { kind: 'TABLE_ROW'; list: string; table: number; row: number; removeRows: number[] }
  | { kind: 'PARAGRAPHS'; list: string; firstParagraph: number; lastParagraph: number; removeParagraphs: number[] };
export type TemplateLayout = {
  formatVersion: 1;
  fields: TemplateField[];
  lists: TemplateList[];
  marks: FieldMark[];
  repeats: Repeat[];
};

export type LayoutRule =
  | 'RANGE_OUTSIDE_PARAGRAPH'
  | 'EMPTY_RANGE'
  | 'MARKS_OVERLAP'
  | 'DUPLICATE_KEY'
  | 'EMPTY_LABEL'
  | 'UNKNOWN_TARGET'
  | 'COLUMN_OUTSIDE_ITS_REPEAT'
  | 'FIELD_INSIDE_REPEAT'
  | 'REPEATS_OVERLAP'
  | 'REPEAT_OUT_OF_RANGE'
  | 'EXAMPLE_ROW_REMOVED'
  | 'REMOVED_ROW_FROM_OTHER_TABLE'
  | 'MULTIPLE_AUTO_NUMBER_COLUMNS'
  | 'LIST_WITHOUT_REPEAT'
  | 'AUTO_NUMBER_COLUMN_MARKED_NOWHERE';

export type LayoutViolation = { rule: LayoutRule; field?: string; list?: string; paragraph?: number };
export type LayoutFormatError = {
  code: 'TEMPLATE_LAYOUT_INVALID';
  message: string;
  violations: readonly LayoutViolation[];
};

export type ParagraphLocation =
  | { kind: 'BODY' }
  | { kind: 'TABLE_CELL'; table: number; row: number; cell: number }
  | { kind: 'TEXT_BOX' };
export type DocumentStructure = {
  paragraphs: readonly { textLength: number; location: ParagraphLocation }[];
  tables: readonly { rows: readonly { cells: readonly { paragraphs: readonly number[] }[] }[] }[];
};

export function emptyLayout(): TemplateLayout {
  return { formatVersion: 1, fields: [], lists: [], marks: [], repeats: [] };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function shape(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return record(value) && Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function text(value: unknown): value is string {
  return typeof value === 'string';
}

function index(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function valueKind(value: unknown): value is ValueKind {
  return value === 'TEXT' || value === 'MULTILINE_TEXT' || value === 'DATE' || value === 'NUMBER';
}

function source(value: unknown): value is ValueSource {
  return shape(value, ['kind']) && value.kind === 'MANUAL';
}

function field(value: unknown): value is TemplateField {
  return shape(value, ['key', 'label', 'kind', 'source']) && text(value.key) && text(value.label)
    && valueKind(value.kind) && source(value.source);
}

function column(value: unknown): value is ListColumn {
  return shape(value, ['key', 'label', 'kind', 'source', 'autoNumber']) && text(value.key)
    && text(value.label) && valueKind(value.kind) && source(value.source)
    && typeof value.autoNumber === 'boolean';
}

function list(value: unknown): value is TemplateList {
  return shape(value, ['key', 'label', 'columns']) && text(value.key) && text(value.label)
    && Array.isArray(value.columns) && value.columns.every(column);
}

function address(value: unknown): value is TextAddress {
  return shape(value, ['paragraph', 'start', 'end']) && index(value.paragraph)
    && index(value.start) && index(value.end);
}

function mark(value: unknown): value is FieldMark {
  if (!shape(value, ['at', 'target']) || !address(value.at)) return false;
  return (shape(value.target, ['field']) && text(value.target.field))
    || (shape(value.target, ['list', 'column']) && text(value.target.list) && text(value.target.column));
}

function repeat(value: unknown): value is Repeat {
  if (!record(value) || !text(value.list)) return false;
  if (value.kind === 'TABLE_ROW') {
    return shape(value, ['kind', 'list', 'table', 'row', 'removeRows'])
      && index(value.table) && index(value.row) && Array.isArray(value.removeRows)
      && value.removeRows.every(index);
  }
  return value.kind === 'PARAGRAPHS'
    && shape(value, ['kind', 'list', 'firstParagraph', 'lastParagraph', 'removeParagraphs'])
    && index(value.firstParagraph) && index(value.lastParagraph)
    && Array.isArray(value.removeParagraphs) && value.removeParagraphs.every(index);
}

export function parseLayout(json: string): Result<TemplateLayout, LayoutFormatError> {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return err({ code: 'TEMPLATE_LAYOUT_INVALID', message: 'Некоректний JSON розмітки шаблону', violations: [] });
  }
  if (!shape(value, ['formatVersion', 'fields', 'lists', 'marks', 'repeats'])
    || value.formatVersion !== 1
    || !Array.isArray(value.fields) || !value.fields.every(field)
    || !Array.isArray(value.lists) || !value.lists.every(list)
    || !Array.isArray(value.marks) || !value.marks.every(mark)
    || !Array.isArray(value.repeats) || !value.repeats.every(repeat)) {
    return err({ code: 'TEMPLATE_LAYOUT_INVALID', message: 'Невідомий або пошкоджений формат розмітки шаблону', violations: [] });
  }
  return ok(value as TemplateLayout);
}
