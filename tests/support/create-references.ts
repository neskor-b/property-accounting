import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { ReferenceCommands } from '../../src/application/references/reference-commands';
import { ReferenceQueries } from '../../src/application/references/reference-queries';
import { SqliteReferenceStore } from '../../src/infrastructure/database/references/sqlite-reference-store';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

/**
 * The production wiring of the `references` feature over a real database: the store (also the
 * `ReferenceQuery` other features check chosen values with), its commands and its queries.
 */
export function createReferences(sqlite: BetterSqlite3.Database): {
  readonly store: SqliteReferenceStore;
  readonly commands: ReferenceCommands;
  readonly queries: ReferenceQueries;
} {
  const store = new SqliteReferenceStore(sqlite, {
    createId: randomUUID,
    now: () => new Date().toISOString(),
  });
  return {
    store,
    commands: new ReferenceCommands(new SqliteTransactionRunner(sqlite), store),
    queries: new ReferenceQueries(store),
  };
}
