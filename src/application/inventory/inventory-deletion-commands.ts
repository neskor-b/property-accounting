import { err, ok, type Result } from '../../domain/result';
import { storageFailure } from '../storage-failure';
import type { TransactionRunner } from '../transaction-runner';
import { inventoryCardNotFound, type InventoryFailure } from './failures';
import type { InventoryDeletionWriter, InventoryUsageReader } from './ports';

/** Deletes an unused active or archived card and its owned attributes in one transaction. */
export class InventoryDeletionCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly usage: InventoryUsageReader<Transaction>,
    private readonly cards: InventoryDeletionWriter<Transaction>,
  ) {}

  /** Checks current references before any write; a refusal leaves all persisted records intact. */
  public delete(input: { readonly id: string }): Promise<Result<void, InventoryFailure>> {
    return this.transactions.run<void, InventoryFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.cards.exists(transaction, input)) {
          return err(inventoryCardNotFound(input.id));
        }
        const links = this.usage.linksOf(transaction, input);
        if (links.length > 0) {
          return err({
            code: 'INVENTORY_ITEM_IN_USE',
            message: 'Картка майна використовується, тому її не можна видалити.',
            inventoryItemId: input.id,
            links,
          });
        }
        this.cards.delete(transaction, input);
        return ok(undefined);
      },
    });
  }
}
