import type BetterSqlite3 from 'better-sqlite3';
import type {
  OperationReferenceKind,
  ReferenceState,
  ReferenceStates,
} from '../../../application/operations/ports';

type Database = BetterSqlite3.Database;

const referenceTables: Readonly<
  Record<OperationReferenceKind, { readonly table: string; readonly hasActivity: boolean }>
> = {
  INVENTORY_ITEM: { table: 'inventory_items', hasActivity: true },
  LOCATION: { table: 'locations', hasActivity: true },
  RESPONSIBLE_PERSON: { table: 'responsible_people', hasActivity: true },
  DOCUMENT: { table: 'documents', hasActivity: false },
};

/** SQLite `ReferenceStates`; a document has no activity, so it is `MISSING` or `ACTIVE`. */
export class SqliteReferenceStates implements ReferenceStates<Database> {
  public state(
    transaction: Database,
    reference: { readonly kind: OperationReferenceKind; readonly id: string },
  ): ReferenceState {
    // `table` is a literal from `referenceTables`, never user input.
    const { table, hasActivity } = referenceTables[reference.kind];
    if (
      transaction.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(reference.id) === undefined
    ) {
      return 'MISSING';
    }
    if (!hasActivity) {
      return 'ACTIVE';
    }
    const active = transaction
      .prepare(`SELECT 1 FROM ${table} WHERE id = ? AND is_active = 1`)
      .get(reference.id);
    return active === undefined ? 'INACTIVE' : 'ACTIVE';
  }
}
