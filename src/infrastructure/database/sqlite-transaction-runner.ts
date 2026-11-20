import type BetterSqlite3 from 'better-sqlite3';
import type { TransactionRunner } from '../../application/transaction-runner';
import { err, type Result } from '../../domain/result';
import { isStorageFailure } from './read-or-storage-failure';

/** Carries a failed `Result` out of the SQLite transaction callback: throwing is how it rolls back. */
class RolledBack<Failure> {
  public constructor(public readonly failure: Result<never, Failure>) {}
}

/**
 * Runs one application-owned business operation in an immediate SQLite transaction. A returned
 * failure rolls back every write the work made, so a failed operation leaves no partial state;
 * only a returned value commits.
 */
export class SqliteTransactionRunner implements TransactionRunner<BetterSqlite3.Database> {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async run<Value, Failure>(input: {
    readonly work: (transaction: BetterSqlite3.Database) => Result<Value, Failure>;
    readonly persistenceFailure: Failure;
  }): Promise<Result<Value, Failure>> {
    try {
      return this.sqlite
        .transaction(() => {
          const result = input.work(this.sqlite);
          if (!result.ok) {
            throw new RolledBack(result);
          }
          return result;
        })
        .immediate();
    } catch (error) {
      if (error instanceof RolledBack) {
        return error.failure as Result<never, Failure>;
      }
      if (isStorageFailure(error, this.sqlite)) {
        return err(input.persistenceFailure);
      }
      throw error;
    }
  }
}
