import { err, ok, type Result } from '../../../domain/result';
import { describeServiceState } from '../../../domain/inventory-service-term';
import type { InventoryError } from '../../ports/catalog-repositories';
import type { InventoryCardWriter } from '../../ports/inventory-card-writer';
import type { TransactionRunner } from '../../ports/transaction-runner';
import { inventoryCardNotFound, inventoryStorageFailure } from './inventory-failures';
import type { InventoryClock } from './manage-inventory';

const serviceNotStarted: InventoryError = {
  code: 'INVENTORY_SERVICE_NOT_STARTED',
  message: 'Експлуатацію цієї картки не розпочато',
};

/**
 * Corrects a mistaken start: the card returns to storage, or loses its state when withdrawn.
 * A start of an earlier period is not this card's start any more, so it is refused, not deleted.
 */
export class CancelInventoryService<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly writer: InventoryCardWriter<Transaction>,
    private readonly clock: Pick<InventoryClock, 'today'>,
  ) {}

  public execute(id: string): Promise<Result<void, InventoryError>> {
    return this.transactions.run<void, InventoryError>({
      persistenceFailure: inventoryStorageFailure,
      work: (transaction) => {
        if (this.writer.readInventoryNumber(transaction, id) === null) {
          return err(inventoryCardNotFound(id));
        }
        const state = describeServiceState({
          movements: this.writer.readServiceMovements(transaction, id),
          start: this.writer.readServiceStart(transaction, id),
          today: this.clock.today(),
        });
        if (state.kind !== 'IN_SERVICE' && state.kind !== 'WITHDRAWN') {
          return err(serviceNotStarted);
        }
        return this.writer.deleteServiceStart(transaction, id) ? ok(undefined) : err(serviceNotStarted);
      },
    });
  }
}
