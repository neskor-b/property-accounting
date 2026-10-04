import { err, ok, type Result } from '../../../domain/result';
import {
  currentServicePeriod,
  describeServiceState,
  serviceStartRefusal,
  validateServedSince,
} from '../../../domain/inventory-service-term';
import type { InventoryError, InventoryFilters, InventoryRepository } from '../../ports/catalog-repositories';
import type { InventoryCardWriter } from '../../ports/inventory-card-writer';
import type { TransactionRunner } from '../../ports/transaction-runner';
import { inventoryCardNotFound, inventoryStorageFailure } from './inventory-failures';
import { normalizeInventoryFilters } from './inventory-filters';
import type { InventoryClock } from './manage-inventory';

/** A listed set of cards, or the whole selection the list screen shows for these filters. */
export type ServiceStartTarget =
  | { readonly kind: 'IDS'; readonly ids: readonly string[] }
  | { readonly kind: 'FILTER'; readonly filters: InventoryFilters };

export type ServiceStartSkip = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly reason: 'ZERO_BALANCE' | 'ALREADY_IN_SERVICE';
};

export type ServiceStartReport = {
  readonly startedIds: readonly string[];
  readonly skipped: readonly ServiceStartSkip[];
};

type PlannedStart = { readonly id: string; readonly periodStart: string };

/**
 * Starts service for every stored card of the target in one transaction; a card that cannot
 * be started is a line of the report, not a failure. An unknown card fails the whole action.
 */
export class StartInventoryService<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly writer: InventoryCardWriter<Transaction>,
    private readonly repository: Pick<InventoryRepository, 'listForExport'>,
    private readonly clock: Pick<InventoryClock, 'today'>,
  ) {}

  public async execute(input: {
    readonly target: ServiceStartTarget;
    readonly servedSince: string;
  }): Promise<Result<ServiceStartReport, InventoryError>> {
    const today = this.clock.today();
    const servedSince = validateServedSince({ servedSince: input.servedSince, today });
    if (!servedSince.ok) {
      return servedSince;
    }
    const ids = await this.targetIds(input.target);
    return this.transactions.run<ServiceStartReport, InventoryError>({
      persistenceFailure: inventoryStorageFailure,
      work: (transaction) => {
        // A returned failure still commits the transaction, so every card is checked before
        // the first write: an unknown card must leave no card started.
        const planned: PlannedStart[] = [];
        const skipped: ServiceStartSkip[] = [];
        for (const id of ids) {
          const inventoryNumber = this.writer.readInventoryNumber(transaction, id);
          if (inventoryNumber === null) {
            return err(inventoryCardNotFound(id));
          }
          const movements = this.writer.readServiceMovements(transaction, id);
          const start = this.writer.readServiceStart(transaction, id);
          const refusal = serviceStartRefusal(describeServiceState({ movements, start, today }));
          if (refusal !== null) {
            skipped.push({ inventoryItemId: id, inventoryNumber, reason: refusal });
            continue;
          }
          // A stored card always has an open period; without one the state would not be STORED.
          const period = currentServicePeriod(movements);
          if (!period) {
            throw new Error('A stored inventory card has no service period');
          }
          planned.push({ id, periodStart: period.start });
        }
        for (const { id, periodStart } of planned) {
          this.writer.saveServiceStart(transaction, { id, start: { periodStart, servedSince: servedSince.value } });
        }
        return ok({ startedIds: planned.map(({ id }) => id), skipped });
      },
    });
  }

  private async targetIds(target: ServiceStartTarget): Promise<readonly string[]> {
    if (target.kind === 'IDS') {
      return [...new Set(target.ids)];
    }
    const rows = await this.repository.listForExport(normalizeInventoryFilters(target.filters));
    return rows.map((row) => row.id);
  }
}
