import { err, ok, type Result } from '../../../domain/result';
import type { InventoryDocumentLink, InventoryDocumentLinkError, InventoryDocumentRepository } from '../../ports/inventory-document-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

/** Manual document associations are metadata; they never create an accounting movement. */
export class ManageInventoryDocuments<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: InventoryDocumentRepository<Transaction>,
  ) {}

  public attach(link: InventoryDocumentLink): Promise<Result<void, InventoryDocumentLinkError>> {
    return this.changeLink(link, (transaction) => this.repository.attach(transaction, link));
  }

  public detach(link: InventoryDocumentLink): Promise<Result<void, InventoryDocumentLinkError>> {
    return this.changeLink(link, (transaction) => this.repository.detach(transaction, link));
  }

  private changeLink(
    link: InventoryDocumentLink,
    write: (transaction: Transaction) => void,
  ): Promise<Result<void, InventoryDocumentLinkError>> {
    return this.transactions.run<void, InventoryDocumentLinkError>({
      persistenceFailure: { code: 'STORAGE_FAILURE', message: 'Не вдалося змінити зв’язок документа з майном' },
      work: (transaction) => {
        if (!this.repository.inventoryExists(transaction, link.inventoryItemId)) {
          return err({ code: 'CATALOG_RECORD_NOT_FOUND', message: 'Картку майна не знайдено' });
        }
        if (!this.repository.documentExists(transaction, link.documentId)) {
          return err({ code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' });
        }
        write(transaction);
        return ok(undefined);
      },
    });
  }
}
