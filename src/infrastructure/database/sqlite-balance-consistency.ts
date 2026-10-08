import type BetterSqlite3 from 'better-sqlite3';
import type { BalanceConsistencyRepository } from '../../application/ports/operation-repository';
import { replayPostedOperations } from '../../domain/operations/balance-stages';
import { ok } from '../../domain/result';
import { SqliteBalanceProjection } from './operations/sqlite-balance-projection';
import { SqliteOperationJournal } from './operations/sqlite-operation-journal';
import { readOrStorageFailure } from './read-or-storage-failure';

/** Read-only balance health for legacy home/data consumers until their query migration. */
export class SqliteBalanceConsistency implements BalanceConsistencyRepository {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}
  public async checkBalances() {
    const read = readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const operations = new SqliteOperationJournal({
          createId: () => {
            throw new Error('Balance check cannot create ids');
          },
        }).readPostedChronologically(this.sqlite);
        const replayed = replayPostedOperations(operations);
        if (!replayed.ok) return replayed;
        return ok({
          wasConsistent: new SqliteBalanceProjection().matches(this.sqlite, replayed.value),
          operationCount: operations.length,
          balanceCount: replayed.value.length,
        });
      },
    });
    return read.ok ? read.value : read;
  }
}
