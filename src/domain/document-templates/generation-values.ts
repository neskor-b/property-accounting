import { err, ok, type Result } from '../result';
import type { TemplateLayout, ValueKind } from './layout';

export type GenerationValues = {
  fields: Readonly<Record<string, string>>;
  lists: Readonly<Record<string, readonly Readonly<Record<string, string>>[]>>;
};

export type GenerationValuesError = {
  code: 'GENERATION_VALUES_INVALID';
  message: string;
  keys: readonly string[];
};

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth[month - 1];
}

function validValue(kind: ValueKind, value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (value === '') return true;
  if (kind === 'DATE') return isCalendarDate(value);
  if (kind === 'NUMBER') return /^-?\d+([.,]\d+)?$/.test(value);
  return true;
}

export function validateGenerationValues(
  layout: TemplateLayout,
  values: GenerationValues,
): Result<GenerationValues, GenerationValuesError> {
  const invalidKeys: string[] = [];
  const fields = new Map(layout.fields.map((field) => [field.key, field]));
  const lists = new Map(layout.lists.map((list) => [list.key, list]));

  for (const [key, value] of Object.entries(values.fields)) {
    const field = fields.get(key);
    if (!field || !validValue(field.kind, value)) invalidKeys.push(key);
  }
  for (const [listKey, rows] of Object.entries(values.lists)) {
    const list = lists.get(listKey);
    if (!list) {
      invalidKeys.push(listKey);
      continue;
    }
    const columns = new Map(list.columns.map((column) => [column.key, column]));
    for (const row of rows) {
      for (const [key, value] of Object.entries(row)) {
        const column = columns.get(key);
        if (!column || column.autoNumber || !validValue(column.kind, value)) invalidKeys.push(key);
      }
    }
  }

  return invalidKeys.length === 0
    ? ok(values)
    : err({ code: 'GENERATION_VALUES_INVALID', message: 'Значення для формування документа містять помилки', keys: invalidKeys });
}

function renderValue(kind: ValueKind, value: string | undefined): string {
  if (!value) return '';
  if (kind === 'DATE') {
    const [year, month, day] = value.split('-');
    return `${day}.${month}.${year}`;
  }
  return value;
}

export function buildRenderData(layout: TemplateLayout, values: GenerationValues): Record<string, unknown> {
  return Object.fromEntries([
    ...layout.fields.map((field) => [field.key, renderValue(field.kind, values.fields[field.key])]),
    ...layout.lists.map((list) => [list.key, (values.lists[list.key] ?? []).map((row, index) =>
      Object.fromEntries(list.columns.map((column) => [
        column.key,
        column.autoNumber ? `${index + 1}.` : renderValue(column.kind, row[column.key]),
      ])))]),
  ]);
}

export function discardUnknownValues(
  layout: TemplateLayout,
  values: GenerationValues,
): { values: GenerationValues; discardedLabels: readonly string[] } {
  const discardedLabels = new Set<string>();
  const fieldKeys = new Set(layout.fields.map((field) => field.key));
  const lists = new Map(layout.lists.map((list) => [list.key, list]));
  const fields = Object.fromEntries(Object.entries(values.fields).filter(([key]) => {
    if (fieldKeys.has(key)) return true;
    discardedLabels.add(key);
    return false;
  }));
  const retainedLists = Object.fromEntries(Object.entries(values.lists).flatMap(([key, rows]) => {
    const list = lists.get(key);
    if (!list) {
      discardedLabels.add(key);
      return [];
    }
    const columns = new Set(list.columns.filter((column) => !column.autoNumber).map((column) => column.key));
    return [[key, rows.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => {
      if (columns.has(column)) return true;
      discardedLabels.add(column);
      return false;
    })))]];
  }));
  return { values: { fields, lists: retainedLists }, discardedLabels: [...discardedLabels] };
}
