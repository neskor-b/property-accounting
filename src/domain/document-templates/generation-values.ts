import { err, ok, type Result } from '../result';
import type { TemplateForm } from './template-form';

export type GenerationValues = {
  fields: Readonly<Record<string, string>>;
  lists: Readonly<Record<string, readonly Readonly<Record<string, string>>[]>>;
};

export type GenerationValuesError = {
  code: 'GENERATION_VALUES_INVALID';
  message: string;
  keys: readonly string[];
};

const own = (record: object, key: string): boolean => Object.hasOwn(record, key);
const valueOf = (record: Readonly<Record<string, string>>, key: string): string =>
  own(record, key) ? record[key] : '';

export function validateGenerationValues(
  form: TemplateForm,
  values: GenerationValues,
): Result<GenerationValues, GenerationValuesError> {
  const invalidKeys: string[] = [];
  const fields = new Set(form.fields);
  const lists = new Map(form.lists.map((list) => [list.name, new Set(list.columns)]));

  for (const [key, value] of Object.entries(values.fields)) {
    if (!fields.has(key) || typeof value !== 'string') invalidKeys.push(key);
  }
  for (const [key, rows] of Object.entries(values.lists)) {
    const columns = lists.get(key);
    if (!columns || !Array.isArray(rows)) {
      invalidKeys.push(key);
      continue;
    }
    for (const row of rows) {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) {
        invalidKeys.push(key);
        continue;
      }
      for (const [column, value] of Object.entries(row)) {
        if (!columns.has(column) || typeof value !== 'string') invalidKeys.push(column);
      }
    }
  }

  return invalidKeys.length === 0
    ? ok(values)
    : err({
        code: 'GENERATION_VALUES_INVALID',
        message: 'Значення для формування документа містять помилки',
        keys: invalidKeys,
      });
}

export function buildRenderData(
  form: TemplateForm,
  values: GenerationValues,
): Record<string, unknown> {
  return Object.fromEntries([
    ...form.fields.map((field) => [field, valueOf(values.fields, field)]),
    ...form.lists.map((list) => [
      list.name,
      (own(values.lists, list.name) ? values.lists[list.name] : []).map((row) =>
        Object.fromEntries(list.columns.map((column) => [column, valueOf(row, column)])),
      ),
    ]),
  ]);
}

export function discardUnknownValues(
  form: TemplateForm,
  values: GenerationValues,
): { values: GenerationValues; discardedLabels: readonly string[] } {
  const discarded = new Set<string>();
  const fields = new Set(form.fields);
  const lists = new Map(form.lists.map((list) => [list.name, new Set(list.columns)]));
  const keptFields = Object.fromEntries(
    Object.entries(values.fields).filter(([key]) => {
      if (fields.has(key)) return true;
      discarded.add(key);
      return false;
    }),
  );
  const keptLists = Object.fromEntries(
    Object.entries(values.lists).flatMap(([name, rows]) => {
      const columns = lists.get(name);
      if (!columns) {
        discarded.add(name);
        return [];
      }
      return [
        [
          name,
          rows.map((row) =>
            Object.fromEntries(
              Object.entries(row).filter(([column]) => {
                if (columns.has(column)) return true;
                discarded.add(column);
                return false;
              }),
            ),
          ),
        ],
      ];
    }),
  );
  return { values: { fields: keptFields, lists: keptLists }, discardedLabels: [...discarded] };
}
