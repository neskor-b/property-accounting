import { err, ok, type Result } from '../../domain/result';
import type { InventoryDocumentLinkRequest } from '../../shared/inventory/contract';
import type { TransactionRunner } from '../ports/transaction-runner';
import { storageFailure } from '../storage-failure';
import type { InventoryFailure } from './failures';
import type { InventoryDocumentWriter } from './ports';

const INVENTORY_NOT_FOUND: InventoryFailure = {
  code: 'CATALOG_RECORD_NOT_FOUND',
  message: 'Картку майна не знайдено',
};
const DOCUMENT_NOT_FOUND: InventoryFailure = {
  code: 'DOCUMENT_NOT_FOUND',
  message: 'Документ не знайдено',
};

/** Manual document associations are metadata; they never create an accounting movement. */
export class InventoryDocumentCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly links: InventoryDocumentWriter<Transaction>,
  ) {}

  /** Attaching an already attached pair succeeds without a change. */
  public attach(request: InventoryDocumentLinkRequest): Promise<Result<void, InventoryFailure>> {
    return this.changeLink(request, (transaction) => this.links.attach(transaction, request));
  }

  public detach(request: InventoryDocumentLinkRequest): Promise<Result<void, InventoryFailure>> {
    return this.changeLink(request, (transaction) => this.links.detach(transaction, request));
  }

  private changeLink(
    link: InventoryDocumentLinkRequest,
    write: (transaction: Transaction) => void,
  ): Promise<Result<void, InventoryFailure>> {
    return this.transactions.run<void, InventoryFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.links.inventoryExists(transaction, { id: link.inventoryItemId })) {
          return err(INVENTORY_NOT_FOUND);
        }
        if (!this.links.documentExists(transaction, { id: link.documentId })) {
          return err(DOCUMENT_NOT_FOUND);
        }
        write(transaction);
        return ok(undefined);
      },
    });
  }
}
