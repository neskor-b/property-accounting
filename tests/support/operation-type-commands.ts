import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { OperationTypeCommands } from '../../src/application/operation-types/operation-type-commands';
import { SqliteOperationTypeWriter } from '../../src/infrastructure/database/operation-types/sqlite-operation-type-writer';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

/** The real operation-type commands over the given database. */
export function createOperationTypeCommands(
  sqlite: BetterSqlite3.Database,
): OperationTypeCommands<BetterSqlite3.Database> {
  return new OperationTypeCommands(
    new SqliteTransactionRunner(sqlite),
    new SqliteOperationTypeWriter(),
    { createId: randomUUID },
  );
}
