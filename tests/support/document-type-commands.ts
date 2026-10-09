import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { DocumentTypeCommands } from '../../src/application/document-types/document-type-commands';
import { SqliteDocumentTypeWriter } from '../../src/infrastructure/database/document-types/sqlite-document-type-writer';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

/** The real document-type commands over the given database. */
export function createDocumentTypeCommands(
  sqlite: BetterSqlite3.Database,
): DocumentTypeCommands<BetterSqlite3.Database> {
  return new DocumentTypeCommands(
    new SqliteTransactionRunner(sqlite),
    new SqliteDocumentTypeWriter(),
    { createId: randomUUID },
  );
}
