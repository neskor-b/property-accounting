import type BetterSqlite3 from 'better-sqlite3';
import type { ReferenceDeletionWriter } from '../../../application/references/ports';
import type { ReferenceKind } from '../../../shared/references/contract';
import { referenceForeignKeys, referenceTables } from './reference-foreign-keys';

/**
 * Physical deletion of a catalog record and of the rows that belong to it alone (`OWN` keys of
 * `referenceForeignKeys`). Runs in the command's transaction; never checks usage.
 */
export class SqliteReferenceDeletionWriter implements ReferenceDeletionWriter<BetterSqlite3.Database> {
  public exists(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: ReferenceKind; readonly id: string },
  ): boolean {
    return (
      transaction
        .prepare(`SELECT 1 FROM ${referenceTables[input.kind]} WHERE id = ?`)
        .get(input.id) !== undefined
    );
  }

  public delete(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: ReferenceKind; readonly id: string },
  ): void {
    for (const { table, column } of referenceForeignKeys[input.kind].filter(
      ({ role }) => role === 'OWN',
    )) {
      transaction.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(input.id);
    }
    transaction.prepare(`DELETE FROM ${referenceTables[input.kind]} WHERE id = ?`).run(input.id);
  }
}
