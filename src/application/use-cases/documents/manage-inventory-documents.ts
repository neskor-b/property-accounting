import { err, ok, type Result } from '../../../domain/result';
import type {
  InventoryDocumentLink,
  InventoryDocumentLinkError,
  InventoryDocumentRepository,
  InventoryDocumentMultiLink,
} from '../../ports/inventory-document-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

const LINK_PERSISTENCE_FAILURE: InventoryDocumentLinkError = { code: 'STORAGE_FAILURE', message: 'Не вдалося змінити зв’язок документа з майном' };
const INVENTORY_NOT_FOUND: InventoryDocumentLinkError = { code: 'CATALOG_RECORD_NOT_FOUND', message: 'Картку майна не знайдено' };
const DOCUMENT_NOT_FOUND: InventoryDocumentLinkError = { code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' };

/** Manual document associations are metadata; they never create an accounting movement. */
export class ManageInventoryDocuments<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: InventoryDocumentRepository<Transaction>,
  ) {}

  public attach(link: InventoryDocumentLink): Promise<Result<void, InventoryDocumentLinkError>> {
    return this.changeLink(link, (transaction) => this.repository.attach(transaction, link));
  }

  /**
   * Every endpoint is checked before the first write: the transaction runner commits even when
   * the work returns a refusal, so a late refusal would leave the earlier links in place.
   */
  public attachMany(input: InventoryDocumentMultiLink): Promise<Result<void, InventoryDocumentLinkError>> {
    return this.transactions.run<void, InventoryDocumentLinkError>({
      persistenceFailure: LINK_PERSISTENCE_FAILURE,
      work: (transaction) => {
        if (input.inventoryItemIds.some((id) => !this.repository.inventoryExists(transaction, id))) {
          return err(INVENTORY_NOT_FOUND);
        }
        if (!this.repository.documentExists(transaction, input.documentId)) {
          return err(DOCUMENT_NOT_FOUND);
        }
        for (const inventoryItemId of new Set(input.inventoryItemIds)) {
          this.repository.attach(transaction, { inventoryItemId, documentId: input.documentId });
        }
        return ok(undefined);
      },
    });
  }

  public detach(link: InventoryDocumentLink): Promise<Result<void, InventoryDocumentLinkError>> {
    return this.changeLink(link, (transaction) => this.repository.detach(transaction, link));
  }

  private changeLink(
    link: InventoryDocumentLink,
    write: (transaction: Transaction) => void,
  ): Promise<Result<void, InventoryDocumentLinkError>> {
    return this.transactions.run<void, InventoryDocumentLinkError>({
      persistenceFailure: LINK_PERSISTENCE_FAILURE,
      work: (transaction) => {
        if (!this.repository.inventoryExists(transaction, link.inventoryItemId)) {
          return err(INVENTORY_NOT_FOUND);
        }
        if (!this.repository.documentExists(transaction, link.documentId)) {
          return err(DOCUMENT_NOT_FOUND);
        }
        write(transaction);
        return ok(undefined);
      },
    });
  }
}
