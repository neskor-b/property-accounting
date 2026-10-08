import type BetterSqlite3 from 'better-sqlite3';
import type { RecordTagKind } from '../../../application/record-tags/ports';

/**
 * Table and column names for a tag kind, from a closed list, never from user input. Shared by the
 * reader and the writer.
 */
export function recordTagTable(kind: RecordTagKind): {
  readonly table: 'document_tags' | 'operation_tags';
  readonly ownerColumn: 'document_id' | 'operation_id';
  readonly ownerTable: 'documents' | 'operations';
} {
  return kind === 'DOCUMENT'
    ? { table: 'document_tags', ownerColumn: 'document_id', ownerTable: 'documents' }
    : { table: 'operation_tags', ownerColumn: 'operation_id', ownerTable: 'operations' };
}

/**
 * Reads the labels of the given records, in stored order. Records without labels are absent from
 * the map. Not wrapped in `readOrStorageFailure`: it only runs inside another adapter's read, which
 * owns that wrapper; a SQLite error propagates to it.
 */
export function readTagsByRecord(
  sqlite: BetterSqlite3.Database,
  kind: RecordTagKind,
  recordIds: readonly string[],
): Map<string, readonly string[]> {
  const byRecord = new Map<string, string[]>();
  if (recordIds.length === 0) {
    return byRecord;
  }
  const { table, ownerColumn } = recordTagTable(kind);
  const rows = sqlite
    .prepare(
      `SELECT ${ownerColumn} AS recordId, label
       FROM ${table}
       WHERE ${ownerColumn} IN (${recordIds.map(() => '?').join(', ')})
       ORDER BY ${ownerColumn}, sort_order`,
    )
    .all(...recordIds) as { readonly recordId: string; readonly label: string }[];
  for (const row of rows) {
    const existing = byRecord.get(row.recordId);
    if (existing) {
      existing.push(row.label);
      continue;
    }
    byRecord.set(row.recordId, [row.label]);
  }
  return byRecord;
}

/** The labels of one record in stored order; empty when it has none. Same error contract as `readTagsByRecord`. */
export function readTagsForRecord(
  sqlite: BetterSqlite3.Database,
  kind: RecordTagKind,
  recordId: string,
): readonly string[] {
  return readTagsByRecord(sqlite, kind, [recordId]).get(recordId) ?? [];
}
