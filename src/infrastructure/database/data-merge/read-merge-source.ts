import type BetterSqlite3 from 'better-sqlite3';
import type {
  MergeRow,
  MergeSource,
  SourceId,
  SqlValue,
} from '../../../domain/data-merge/merge-model';
import { mergeRegistry } from './merge-registry';

/**
 * Reads every merged table of an open database into a `MergeSource`: all rows
 * of every aggregate root and child table, nothing else. BLOB columns become
 * plain `Uint8Array`. Reads through the given connection, so inside an open
 * transaction it sees that transaction's state.
 */
export function readMergeSource(sqlite: BetterSqlite3.Database, id: SourceId): MergeSource {
  const tables: Record<string, readonly MergeRow[]> = {};
  for (const aggregate of mergeRegistry.aggregates) {
    for (const table of [aggregate.root, ...aggregate.children.map((link) => link.table)]) {
      const rows = sqlite.prepare(`SELECT * FROM ${quoteIdentifier(table)}`).all() as Record<
        string,
        unknown
      >[];
      tables[table] = rows.map(toMergeRow);
    }
  }
  return { id, tables };
}

export function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

function toMergeRow(row: Record<string, unknown>): MergeRow {
  return Object.fromEntries(
    Object.entries(row).map(([column, value]) => [column, toSqlValue(value)]),
  );
}

function toSqlValue(value: unknown): SqlValue {
  if (value instanceof Uint8Array) {
    return new Uint8Array(value);
  }
  if (typeof value === 'bigint') {
    throw new Error('Integers beyond the safe range are not expected in the merged tables');
  }
  return value as string | number | null;
}
