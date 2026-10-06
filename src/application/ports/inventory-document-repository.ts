export type InventoryDocumentLink = {
  readonly inventoryItemId: string;
  readonly documentId: string;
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
