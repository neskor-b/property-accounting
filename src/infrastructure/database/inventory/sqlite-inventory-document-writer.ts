import type BetterSqlite3 from 'better-sqlite3';
import type {
  InventoryDocumentLink,
  InventoryDocumentWriter,
} from '../../../application/inventory/ports';

/** SQLite `InventoryDocumentWriter`. */
export class SqliteInventoryDocumentWriter implements InventoryDocumentWriter<BetterSqlite3.Database> {
  public inventoryExists(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): boolean {
    return (
      transaction.prepare('SELECT 1 FROM inventory_items WHERE id = ?').get(input.id) !== undefined
    );
  }

  public documentExists(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): boolean {
    return transaction.prepare('SELECT 1 FROM documents WHERE id = ?').get(input.id) !== undefined;
  }

  public attach(transaction: BetterSqlite3.Database, input: InventoryDocumentLink): void {
    transaction
      .prepare(
        `INSERT INTO inventory_document_links (inventory_item_id, document_id)
         VALUES (?, ?) ON CONFLICT (inventory_item_id, document_id) DO NOTHING`,
      )
      .run(input.inventoryItemId, input.documentId);
  }

  public detach(transaction: BetterSqlite3.Database, input: InventoryDocumentLink): void {
    transaction
      .prepare(
        'DELETE FROM inventory_document_links WHERE inventory_item_id = ? AND document_id = ?',
      )
      .run(input.inventoryItemId, input.documentId);
  }
}
