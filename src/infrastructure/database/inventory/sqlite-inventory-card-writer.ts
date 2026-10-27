import type BetterSqlite3 from 'better-sqlite3';
import type {
  CardReferenceKind,
  InventoryCardEnrichment,
  InventoryCardRecord,
  InventoryCardWriter,
  InventoryDeletionWriter,
  StoredInventoryCard,
} from '../../../application/inventory/ports';
import { inventoryForeignKeys } from './inventory-foreign-keys';

function writeCategory(
  transaction: BetterSqlite3.Database,
  id: string,
  categoryId: string | null,
): void {
  transaction.prepare('DELETE FROM inventory_item_categories WHERE inventory_item_id = ?').run(id);
  if (categoryId !== null) {
    transaction
      .prepare(
        'INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES (?, ?)',
      )
      .run(id, categoryId);
  }
}

function writeSource(
  transaction: BetterSqlite3.Database,
  id: string,
  sourceId: string | null,
): void {
  transaction.prepare('DELETE FROM inventory_item_sources WHERE inventory_item_id = ?').run(id);
  if (sourceId !== null) {
    transaction
      .prepare('INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES (?, ?)')
      .run(id, sourceId);
  }
}

const referenceTables = {
  ACCOUNTING_BOOK: 'accounting_books',
  INVENTORY_CATEGORY: 'inventory_categories',
  INVENTORY_SOURCE: 'inventory_sources',
} as const satisfies Record<CardReferenceKind, string>;

/** Writes a card's own attributes and deletes unused cards; the caller owns checks and transactions. */
export class SqliteInventoryCardWriter
  implements
    InventoryCardWriter<BetterSqlite3.Database>,
    InventoryDeletionWriter<BetterSqlite3.Database>
{
  public exists(transaction: BetterSqlite3.Database, input: { readonly id: string }): boolean {
    return (
      transaction.prepare('SELECT 1 FROM inventory_items WHERE id = ?').get(input.id) !== undefined
    );
  }

  public delete(transaction: BetterSqlite3.Database, input: { readonly id: string }): void {
    for (const relation of inventoryForeignKeys) {
      if (relation.role === 'OWNED') {
        transaction
          .prepare(`DELETE FROM ${relation.table} WHERE ${relation.column} = ?`)
          .run(input.id);
      }
    }
    transaction.prepare('DELETE FROM inventory_items WHERE id = ?').run(input.id);
  }

  public nomenclatureNumberTaken(
    transaction: BetterSqlite3.Database,
    input: { readonly nomenclatureNumber: string; readonly exceptId: string | null },
  ): boolean {
    return (
      transaction
        .prepare('SELECT 1 FROM inventory_items WHERE nomenclature_number = ? AND id IS NOT ?')
        .get(input.nomenclatureNumber, input.exceptId) !== undefined
    );
  }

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
           id, nomenclature_number, inventory_number, name, unit, unit_price_minor,
           book_id, sheet, is_active, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        input.id,
        card.nomenclatureNumber,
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
    writeSource(transaction, input.id, card.sourceId);
  }

  public update(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string },
  ): boolean {
    const { card } = input;
    const result = transaction
      .prepare(
        `UPDATE inventory_items
         SET nomenclature_number = ?, inventory_number = ?, name = ?, unit = ?, unit_price_minor = ?,
             book_id = ?, sheet = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        card.nomenclatureNumber,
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
    writeSource(transaction, input.id, card.sourceId);
    return true;
  }

  public findCard(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): StoredInventoryCard | null {
    const row = transaction
      .prepare(
        `SELECT
           inventory_items.is_active AS isActive,
           inventory_items.inventory_number AS inventoryNumber,
           inventory_items.sheet AS sheet,
           inventory_items.book_id AS bookId,
           (SELECT category_id FROM inventory_item_categories
             WHERE inventory_item_id = inventory_items.id) AS categoryId,
           (SELECT source_id FROM inventory_item_sources
             WHERE inventory_item_id = inventory_items.id) AS sourceId,
           (SELECT COALESCE(SUM(quantity_milli), 0) FROM balances
             WHERE inventory_item_id = inventory_items.id) AS totalQuantityMilli
         FROM inventory_items
         WHERE inventory_items.id = ?`,
      )
      .get(input.id) as (Omit<StoredInventoryCard, 'isActive'> & { isActive: number }) | undefined;
    return row === undefined ? null : { ...row, isActive: row.isActive === 1 };
  }

  public enrich(
    transaction: BetterSqlite3.Database,
    input: { readonly enrichment: InventoryCardEnrichment; readonly timestamp: string },
  ): void {
    const { enrichment } = input;
    transaction
      .prepare(
        `UPDATE inventory_items
         SET inventory_number = COALESCE(?, inventory_number), sheet = COALESCE(?, sheet),
             book_id = COALESCE(?, book_id), updated_at = ?
         WHERE id = ?`,
      )
      .run(
        enrichment.inventoryNumber,
        enrichment.sheet,
        enrichment.bookId,
        input.timestamp,
        enrichment.cardId,
      );
    if (enrichment.categoryId !== null) {
      writeCategory(transaction, enrichment.cardId, enrichment.categoryId);
    }
    if (enrichment.sourceId !== null) {
      writeSource(transaction, enrichment.cardId, enrichment.sourceId);
    }
  }

  public findReference(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: CardReferenceKind; readonly id: string },
  ): { readonly isActive: boolean } | null {
    const row = transaction
      .prepare(`SELECT is_active AS isActive FROM ${referenceTables[input.kind]} WHERE id = ?`)
      .get(input.id) as { isActive: number } | undefined;
    return row ? { isActive: row.isActive === 1 } : null;
  }

  public archive(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly timestamp: string },
  ): boolean {
    return (
      transaction
        .prepare('UPDATE inventory_items SET is_active = 0, updated_at = ? WHERE id = ?')
        .run(input.timestamp, input.id).changes > 0
    );
  }
}
