import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { ManageInventory } from '../../src/application/use-cases/inventory/manage-inventory';
import { SqliteInventoryRepository, SqliteReferenceRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteInventoryCardWriter } from '../../src/infrastructure/database/sqlite-inventory-card-writer';
import { SqliteInventoryDocumentRepository } from '../../src/infrastructure/database/sqlite-inventory-document-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

/** The production wiring of `ManageInventory` over a real database. */
export function createManageInventory(sqlite: BetterSqlite3.Database): ManageInventory<BetterSqlite3.Database> {
  return new ManageInventory(
    new SqliteTransactionRunner(sqlite),
    new SqliteInventoryCardWriter(),
    new SqliteInventoryRepository(sqlite),
    new SqliteReferenceRepository(sqlite),
    { createId: randomUUID, now: () => new Date().toISOString(), today: () => new Intl.DateTimeFormat('sv-SE').format(new Date()) },
    new SqliteInventoryDocumentRepository(),
  );
}
