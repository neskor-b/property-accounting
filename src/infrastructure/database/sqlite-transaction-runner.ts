import type BetterSqlite3 from 'better-sqlite3';
import type { TransactionRunner } from '../../application/ports/transaction-runner';
import { err, type Result } from '../../domain/result';
import { isStorageFailure } from './read-or-storage-failure';

/** Runs one application-owned business operation in an immediate SQLite transaction. */
export class SqliteTransactionRunner implements TransactionRunner<BetterSqlite3.Database> {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async run<Value, Failure>(input: {
    readonly work: (transaction: BetterSqlite3.Database) => Result<Value, Failure>;
    readonly persistenceFailure: Failure;
  }): Promise<Result<Value, Failure>> {
    try {
      return this.sqlite.transaction(() => input.work(this.sqlite)).immediate();
    } catch (error) {
      if (isStorageFailure(error, this.sqlite)) {
        return err(input.persistenceFailure);
      }
      throw error;
    }
  }
}
