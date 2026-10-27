import type BetterSqlite3 from 'better-sqlite3';
import {
  inventoryCardNotFound,
  type InventoryFailure,
} from '../../../application/inventory/failures';
import type { InventoryUsageReader } from '../../../application/inventory/ports';
import { err, ok, type Result } from '../../../domain/result';
import type { InventoryUsageDto, InventoryUsageLinkDto } from '../../../shared/inventory/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';
import { inventoryForeignKeys } from './inventory-foreign-keys';

/** Reads current card references; usage maps storage failures and reports missing cards explicitly. */
export class SqliteInventoryUsageReader implements InventoryUsageReader<BetterSqlite3.Database> {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public usage(input: { readonly id: string }): Result<InventoryUsageDto, InventoryFailure> {
    const result = readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const exists = this.sqlite
          .prepare('SELECT 1 FROM inventory_items WHERE id = ?')
          .get(input.id);
        return exists === undefined ? null : { links: this.linksOf(this.sqlite, input) };
      },
    });
    if (!result.ok) return result;
    return result.value === null ? err(inventoryCardNotFound(input.id)) : ok(result.value);
  }

  /** Uses the supplied transaction, letting storage exceptions reach its runner. */
  public linksOf(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): readonly InventoryUsageLinkDto[] {
    const links: InventoryUsageLinkDto[] = [];
    for (const relation of inventoryForeignKeys) {
      if (relation.role !== 'BLOCK') continue;
      if (relation.code === 'OPERATION') {
        const row = transaction
          .prepare(
            `
          SELECT COUNT(*) AS count, COALESCE(SUM(state = 'DRAFT'), 0) AS draftCount
          FROM (
            SELECT DISTINCT operation.id, operation.state
            FROM ${relation.table} link
            JOIN operations operation ON operation.id = link.operation_id
            WHERE link.${relation.column} = ?
          )
        `,
          )
          .get(input.id) as { count: number; draftCount: number };
        if (row.count > 0) links.push({ code: relation.code, ...row });
      } else {
        const row = transaction
          .prepare(`SELECT COUNT(*) AS count FROM ${relation.table} WHERE ${relation.column} = ?`)
          .get(input.id) as { count: number };
        if (row.count > 0) links.push({ code: relation.code, count: row.count });
      }
    }
    return links;
  }
}
