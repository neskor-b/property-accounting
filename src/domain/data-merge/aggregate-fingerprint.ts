import type { MergeRow, MergeRows, SqlValue } from './merge-model';

/**
 * Canonical text of an aggregate's rows, used to tell whether two versions are
 * the same. Independent of row order and column order; values keep their type
 * (the number 1, the text '1', `NULL` and a BLOB never compare equal); every
 * column takes part, including `updated_at`. The text is not a hash.
 */
export function fingerprintAggregate(rows: MergeRows): string {
  const tables = Object.keys(rows)
    .sort()
    .map((table) => [table, rows[table]!.map(canonicalRow).sort()] as const);
  return JSON.stringify(tables);
}

function canonicalRow(row: MergeRow): string {
  const cells = Object.keys(row)
    .sort()
    .map((column) => [column, canonicalValue(row[column]!)] as const);
  return JSON.stringify(cells);
}

function canonicalValue(value: SqlValue): readonly [string, string | number | null] {
  if (value === null) {
    return ['null', null];
  }
  if (typeof value === 'string') {
    return ['text', value];
  }
  if (typeof value === 'number') {
    return ['number', value];
  }
  return ['blob', Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('')];
}
