export type InventoryDocumentLink = {
  readonly inventoryItemId: string;
  readonly documentId: string;
};

/** One document attached to several inventory cards as one business operation. */
export type InventoryDocumentMultiLink = {
  readonly documentId: string;
  readonly inventoryItemIds: readonly string[];
};

export type InventoryDocumentLinkError = {
  readonly code: 'CATALOG_RECORD_NOT_FOUND' | 'DOCUMENT_NOT_FOUND' | 'STORAGE_FAILURE';
  readonly message: string;
};

export interface InventoryDocumentRepository<Transaction> {
  inventoryExists(transaction: Transaction, id: string): boolean;
  documentExists(transaction: Transaction, id: string): boolean;
  attach(transaction: Transaction, link: InventoryDocumentLink): void;
  detach(transaction: Transaction, link: InventoryDocumentLink): void;
}
