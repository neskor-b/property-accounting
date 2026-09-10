import type BetterSqlite3 from 'better-sqlite3';
import type {
  RecordTagRepository,
  RecordTagTarget,
} from '../../application/ports/record-tag-repository';
import { foldTagLabel, type TagLabel } from '../../domain/tags';
import { recordTagTable } from './sqlite-record-tag-queries';

export class SqliteRecordTagRepository
  implements RecordTagRepository<BetterSqlite3.Database>
{
  public targetExists(input: {
    readonly transaction: BetterSqlite3.Database;
    readonly target: RecordTagTarget;
  }): boolean {
    const { ownerTable } = recordTagTable(input.target.kind);
    return (
      input.transaction
        .prepare(`SELECT 1 FROM ${ownerTable} WHERE id = ?`)
        .get(input.target.recordId) !== undefined
    );
  }

  public replaceTags(input: {
    readonly transaction: BetterSqlite3.Database;
    readonly target: RecordTagTarget;
    readonly labels: readonly TagLabel[];
  }): void {
    const { table, ownerColumn } = recordTagTable(input.target.kind);
    input.transaction
      .prepare(`DELETE FROM ${table} WHERE ${ownerColumn} = ?`)
      .run(input.target.recordId);
    const insert = input.transaction.prepare(
      `INSERT INTO ${table} (${ownerColumn}, label, label_folded, sort_order)
       VALUES (?, ?, ?, ?)`,
    );
    input.labels.forEach((label, index) => {
      insert.run(input.target.recordId, label, foldTagLabel(label), index);
    });
  }
}
