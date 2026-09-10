import type { Result } from '../../domain/result';

export interface TransactionRunner<Transaction> {
  run<Value, Failure>(input: {
    readonly work: (transaction: Transaction) => Result<Value, Failure>;
    readonly persistenceFailure: Failure;
  }): Promise<Result<Value, Failure>>;
}
