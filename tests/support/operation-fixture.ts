import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { OperationCommands } from '../../src/application/operations/operation-commands';
import { SqliteBalanceProjection } from '../../src/infrastructure/database/operations/sqlite-balance-projection';
import { SqliteBasisDocumentLinks } from '../../src/infrastructure/database/operations/sqlite-basis-document-links';
import { SqliteOperationJournal } from '../../src/infrastructure/database/operations/sqlite-operation-journal';
import { SqliteReferenceStates } from '../../src/infrastructure/database/operations/sqlite-reference-states';
import { OperationQueries } from '../../src/application/operations/operation-queries';
import { SqliteOperationReader } from '../../src/infrastructure/database/operations/sqlite-operation-reader';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { SqliteOperationTypeReader } from '../../src/infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteDocumentTypeReader } from '../../src/infrastructure/database/document-types/sqlite-document-type-reader';

type Fixture = {
  readonly sqlite: BetterSqlite3.Database;
  readonly system: { readonly createId: () => string; readonly now: () => string };
};
/** Supplies the SQLite handle and deterministic journal clock for operation fixtures. */
export function createOperationFixture(
  sqlite: BetterSqlite3.Database,
  system: Fixture['system'] = { createId: randomUUID, now: () => new Date().toISOString() },
): Fixture {
  return { sqlite, system };
}
/** Builds the real command with optional operation-id/calendar clock overrides. */
export function createOperationCommands(
  fixture: Fixture,
  clock?: { readonly createId: () => string; readonly today: () => string },
): OperationCommands<BetterSqlite3.Database> {
  return new OperationCommands({
    transactions: new SqliteTransactionRunner(fixture.sqlite),
    journal: new SqliteOperationJournal(fixture.system),
    balances: new SqliteBalanceProjection(),
    references: new SqliteReferenceStates(),
    basisLinks: new SqliteBasisDocumentLinks(),
    operationTypes: new SqliteOperationTypeReader(fixture.sqlite),
    documentTypes: new SqliteDocumentTypeReader(fixture.sqlite),
    system: { ...fixture.system, today: () => '2026-08-13', ...clock },
  });
}
/** Reads balance consistency without writing or opening a command transaction. */
export function checkFixtureBalances(fixture: Fixture) {
  return new OperationQueries(new SqliteOperationReader(fixture.sqlite)).checkBalances();
}
