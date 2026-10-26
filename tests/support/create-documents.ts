import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { localCalendarDate } from '../../src/infrastructure/local-calendar-date';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { createDocumentsModule, type DocumentsModule } from '../../src/main/modules/documents';

/** The production wiring of the `documents` feature over a real database, with an optional clock. */
export function createDocuments(
  sqlite: BetterSqlite3.Database,
  system: {
    readonly createId: () => string;
    readonly now: () => string;
    readonly today: () => string;
  } = { createId: randomUUID, now: () => new Date().toISOString(), today: localCalendarDate },
): DocumentsModule {
  return createDocumentsModule({
    sqlite,
    transactions: new SqliteTransactionRunner(sqlite),
    system,
  });
}
