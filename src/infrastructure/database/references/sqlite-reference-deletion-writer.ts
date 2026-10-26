import type BetterSqlite3 from 'better-sqlite3';
import type { ReferenceDeletionWriter } from '../../../application/references/ports';
import type { CatalogRecordKind } from '../../../shared/references/contract';
import { catalogForeignKeys, catalogTables } from './reference-foreign-keys';

/**
 * Physical deletion of a catalog record and of the rows that belong to it alone (`OWN` keys of
 * `catalogForeignKeys`). Runs in the command's transaction; never checks usage.
 */
export class SqliteReferenceDeletionWriter implements ReferenceDeletionWriter<BetterSqlite3.Database> {
  public exists(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: CatalogRecordKind; readonly id: string },
  ): boolean {
    return (
      transaction
        .prepare(`SELECT 1 FROM ${catalogTables[input.kind]} WHERE id = ?`)
        .get(input.id) !== undefined
    );
  }

  public delete(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: CatalogRecordKind; readonly id: string },
  ): void {
    for (const { table, column } of catalogForeignKeys[input.kind].filter(
      ({ role }) => role === 'OWN',
    )) {
      transaction.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(input.id);
    }
    transaction.prepare(`DELETE FROM ${catalogTables[input.kind]} WHERE id = ?`).run(input.id);
  }
}
