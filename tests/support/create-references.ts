import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { ReferenceDeletionCommands } from '../../src/application/references/reference-deletion-commands';
import { ReferenceCommands } from '../../src/application/references/reference-commands';
import { ReferenceQueries } from '../../src/application/references/reference-queries';
import { SqliteReferenceDeletionWriter } from '../../src/infrastructure/database/references/sqlite-reference-deletion-writer';
import { SqliteReferenceStore } from '../../src/infrastructure/database/references/sqlite-reference-store';
import { SqliteReferenceUsageReader } from '../../src/infrastructure/database/references/sqlite-reference-usage-reader';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

/**
 * The production wiring of the `references` feature over a real database: the store (also the
 * `ReferenceQuery` other features check chosen values with), its commands, its queries, and the
 * usage reader with the deletion use case built on it.
 */
export function createReferences(sqlite: BetterSqlite3.Database): {
  readonly store: SqliteReferenceStore;
  readonly commands: ReferenceCommands;
  readonly queries: ReferenceQueries;
  readonly deletion: ReferenceDeletionCommands;
  readonly usage: SqliteReferenceUsageReader;
} {
  const store = new SqliteReferenceStore(sqlite, {
    createId: randomUUID,
    now: () => new Date().toISOString(),
  });
  const transactions = new SqliteTransactionRunner(sqlite);
  const usage = new SqliteReferenceUsageReader(sqlite);
  return {
    store,
    commands: new ReferenceCommands(transactions, store),
    queries: new ReferenceQueries(store),
    deletion: new ReferenceDeletionCommands(
      transactions,
      usage,
      new SqliteReferenceDeletionWriter(),
    ),
    usage,
  };
}
