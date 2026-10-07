import { err, ok, type Result } from '../../../domain/result';
import type {
  ServiceDateTransitionError,
  ServiceDateTransitionReceipt,
  ServiceDateTransitionRepository,
} from '../../ports/service-date-transition';
import type { TransactionRunner } from '../../ports/transaction-runner';

class TransitionAborted extends Error {
  public constructor(public readonly failure: ServiceDateTransitionError) {
    super(failure.message);
  }
}
/** Runs the isolated candidate transition atomically; typed refusals roll back all candidate writes. */
export class TransitionServiceDateShares<Transaction> {
  public constructor(
    private readonly runner: TransactionRunner<Transaction>,
    private readonly repository: ServiceDateTransitionRepository<Transaction>,
  ) {}
  public async execute(): Promise<
    Result<ServiceDateTransitionReceipt, ServiceDateTransitionError>
  > {
    try {
      return await this.runner.run({
        persistenceFailure: {
          code: 'TRANSITION_STORAGE_FAILURE',
          message: 'Не вдалося виконати перехід резервної копії',
        } as ServiceDateTransitionError,
        work: (transaction) => {
          const inspected = this.repository.inspect(transaction);
          if (!inspected.ok) return inspected;
          if (inspected.value === 'LEGACY') {
            const converted = this.repository.convert(transaction);
            if (!converted.ok) throw new TransitionAborted(converted.error);
          }
          const verified = this.repository.verify(transaction);
          if (!verified.ok) throw new TransitionAborted(verified.error);
          return ok({
            ...verified.value,
            status: inspected.value === 'CURRENT' ? 'ALREADY_CURRENT' : 'CONVERTED',
          });
        },
      });
    } catch (error) {
      if (error instanceof TransitionAborted) return err(error.failure);
      throw error;
    }
  }
}
