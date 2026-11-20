import type { Result } from '../domain/result';

/**
 * Runs one business operation in one transaction. `work` returning a failure rolls back every
 * write it made and the failure is returned as is; only a returned value commits. A storage
 * exception rolls back too and returns `persistenceFailure`.
 */
export interface TransactionRunner<Transaction> {
  run<Value, Failure>(input: {
    readonly work: (transaction: Transaction) => Result<Value, Failure>;
    readonly persistenceFailure: Failure;
  }): Promise<Result<Value, Failure>>;
}
