import type BetterSqlite3 from 'better-sqlite3';
import type { RecordTagTarget, RecordTagWriter } from '../../../application/record-tags/ports';
import { foldTagLabel, type TagLabel } from '../../../domain/record-tags/tags';
import { recordTagTable } from './sqlite-record-tag-reader';

/** SQLite `RecordTagWriter`: SQL only, runs inside the caller's transaction. */
export class SqliteRecordTagWriter implements RecordTagWriter<BetterSqlite3.Database> {
  public targetExists(
    transaction: BetterSqlite3.Database,
    input: { readonly target: RecordTagTarget },
  ): boolean {
    const { ownerTable } = recordTagTable(input.target.kind);
    return (
      transaction.prepare(`SELECT 1 FROM ${ownerTable} WHERE id = ?`).get(input.target.recordId) !==
      undefined
    );
  }

  public replaceTags(
    transaction: BetterSqlite3.Database,
    input: { readonly target: RecordTagTarget; readonly labels: readonly TagLabel[] },
  ): void {
    const { table, ownerColumn } = recordTagTable(input.target.kind);
    transaction.prepare(`DELETE FROM ${table} WHERE ${ownerColumn} = ?`).run(input.target.recordId);
    const insert = transaction.prepare(
      `INSERT INTO ${table} (${ownerColumn}, label, label_folded, sort_order)
       VALUES (?, ?, ?, ?)`,
    );
    input.labels.forEach((label, index) => {
      insert.run(input.target.recordId, label, foldTagLabel(label), index);
    });
  }
}
