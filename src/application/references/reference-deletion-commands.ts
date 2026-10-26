import { err, ok, type Result } from '../../domain/result';
import type { ReferenceDeleteRequest } from '../../shared/references/contract';
import { storageFailure } from '../storage-failure';
import type { TransactionRunner } from '../transaction-runner';
import { recordNotFound, type ReferenceDeletionFailure } from './failures';
import type { ReferenceDeletionWriter, ReferenceUsageReader } from './ports';

/**
 * Deletes a catalog record that nothing links to. Tier 2 although the rest of `references` is
 * Tier 3: "only when unused" is a business rule beyond name validation (`docs/rules/backend.md` §2).
 */
export class ReferenceDeletionCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly usage: ReferenceUsageReader<Transaction>,
    private readonly records: ReferenceDeletionWriter<Transaction>,
  ) {}

  /**
   * Fails with `CATALOG_RECORD_NOT_FOUND` for a missing id or an id of another kind, and with
   * `CATALOG_RECORD_IN_USE` (carrying the links) while anything links to the record. Both checks
   * run before the first write: a returned failure does not roll the transaction back.
   */
  public delete(request: ReferenceDeleteRequest): Promise<Result<void, ReferenceDeletionFailure>> {
    return this.transactions.run<void, ReferenceDeletionFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (!this.records.exists(transaction, request)) {
          return err(recordNotFound(request.kind, request.id));
        }
        const links = this.usage.linksOf(transaction, request);
        if (links.length > 0) {
          return err({
            code: 'CATALOG_RECORD_IN_USE',
            message:
              'Запис використовується, тому його не можна видалити. Його можна деактивувати.',
            recordType: request.kind,
            recordId: request.id,
            links,
          });
        }
        this.records.delete(transaction, request);
        return ok(undefined);
      },
    });
  }
}
