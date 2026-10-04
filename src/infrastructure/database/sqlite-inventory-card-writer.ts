import type BetterSqlite3 from 'better-sqlite3';
import type { InventoryCardRecord, InventoryCardWriter } from '../../application/ports/inventory-card-writer';
import type { ServiceMovement, ServiceOverride } from '../../domain/inventory-service-term';
import { readServiceMovements } from './sqlite-inventory-service-inputs';

function writeCategory(transaction: BetterSqlite3.Database, id: string, categoryId: string | null): void {
  transaction.prepare('DELETE FROM inventory_item_categories WHERE inventory_item_id = ?').run(id);
  if (categoryId !== null) {
    transaction
      .prepare('INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES (?, ?)')
      .run(id, categoryId);
  }
}

export class SqliteInventoryCardWriter implements InventoryCardWriter<BetterSqlite3.Database> {
  public inventoryNumberTaken(
    transaction: BetterSqlite3.Database,
    input: { readonly inventoryNumber: string; readonly exceptId: string | null },
  ): boolean {
    return (
      transaction
        .prepare('SELECT 1 FROM inventory_items WHERE inventory_number = ? AND id IS NOT ?')
        .get(input.inventoryNumber, input.exceptId) !== undefined
    );
  }

  public insert(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string },
  ): void {
    const { card } = input;
    transaction
      .prepare(
        `INSERT INTO inventory_items (
           id, inventory_number, name, unit, unit_price_minor,
           book_id, sheet, is_active, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        input.id,
        card.inventoryNumber,
        card.name,
        card.unit,
        card.unitPriceMinor,
        card.bookId,
        card.sheet,
        input.timestamp,
        input.timestamp,
      );
    writeCategory(transaction, input.id, card.categoryId);
  }

  public update(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string },
  ): boolean {
    const { card } = input;
    const result = transaction
      .prepare(
        `UPDATE inventory_items
         SET inventory_number = ?, name = ?, unit = ?, unit_price_minor = ?,
             book_id = ?, sheet = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        card.inventoryNumber,
        card.name,
        card.unit,
        card.unitPriceMinor,
        card.bookId,
        card.sheet,
        input.timestamp,
        input.id,
      );
    if (result.changes === 0) {
      return false;
    }
    writeCategory(transaction, input.id, card.categoryId);
    return true;
  }

  public readServiceMovements(transaction: BetterSqlite3.Database, id: string): readonly ServiceMovement[] {
    return readServiceMovements(transaction, [id]).get(id) ?? [];
  }

  public saveServiceOverride(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly override: ServiceOverride | null },
  ): void {
    if (input.override === null) {
      transaction.prepare('DELETE FROM inventory_item_service_overrides WHERE inventory_item_id = ?').run(input.id);
      return;
    }
    transaction
      .prepare(
        `INSERT INTO inventory_item_service_overrides (inventory_item_id, period_start_date, served_since_date)
         VALUES (?, ?, ?)
         ON CONFLICT (inventory_item_id) DO UPDATE SET
           period_start_date = excluded.period_start_date,
           served_since_date = excluded.served_since_date`,
      )
      .run(input.id, input.override.periodStart, input.override.servedSince);
  }
}
