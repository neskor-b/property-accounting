import type BetterSqlite3 from 'better-sqlite3';
import type { RecordTagKind } from '../../application/ports/record-tag-repository';

/**
 * Читання відокремлене від запису (`docs/rules/backend.md` §5). Назви таблиці
 * й стовпця беруться із закритого переліку, а не з введення користувача.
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

export function readTagsForRecord(
  sqlite: BetterSqlite3.Database,
  kind: RecordTagKind,
  recordId: string,
): readonly string[] {
  return readTagsByRecord(sqlite, kind, [recordId]).get(recordId) ?? [];
}
