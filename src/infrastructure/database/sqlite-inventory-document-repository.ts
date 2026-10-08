import type BetterSqlite3 from 'better-sqlite3';
import type {
  InventoryDocumentLink,
  InventoryDocumentRepository,
} from '../../application/ports/inventory-document-repository';

export class SqliteInventoryDocumentRepository implements InventoryDocumentRepository<BetterSqlite3.Database> {
  public inventoryExists(transaction: BetterSqlite3.Database, id: string): boolean {
    return transaction.prepare('SELECT 1 FROM inventory_items WHERE id = ?').get(id) !== undefined;
  }

  public documentExists(transaction: BetterSqlite3.Database, id: string): boolean {
    return transaction.prepare('SELECT 1 FROM documents WHERE id = ?').get(id) !== undefined;
  }

  public attach(transaction: BetterSqlite3.Database, link: InventoryDocumentLink): void {
    transaction
      .prepare(
        `
      INSERT INTO inventory_document_links (inventory_item_id, document_id)
      VALUES (?, ?) ON CONFLICT (inventory_item_id, document_id) DO NOTHING
    `,
      )
      .run(link.inventoryItemId, link.documentId);
  }

  public detach(transaction: BetterSqlite3.Database, link: InventoryDocumentLink): void {
    transaction
      .prepare(
        'DELETE FROM inventory_document_links WHERE inventory_item_id = ? AND document_id = ?',
      )
      .run(link.inventoryItemId, link.documentId);
  }
}
