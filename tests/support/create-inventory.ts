import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { InventoryCommands } from '../../src/application/inventory/inventory-commands';
import { InventoryDocumentCommands } from '../../src/application/inventory/inventory-document-commands';
import { InventoryQueries } from '../../src/application/inventory/inventory-queries';
import type { InventoryFilters } from '../../src/application/inventory/ports';
import { SqliteInventoryCardWriter } from '../../src/infrastructure/database/inventory/sqlite-inventory-card-writer';
import { SqliteInventoryDocumentWriter } from '../../src/infrastructure/database/inventory/sqlite-inventory-document-writer';
import { SqliteInventoryReader } from '../../src/infrastructure/database/inventory/sqlite-inventory-reader';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { localCalendarDate } from '../../src/infrastructure/local-calendar-date';
import type { InventorySearchRequest } from '../../src/shared/inventory/contract';

/** The production wiring of the `inventory` feature over a real database. */
export function createInventory(
  sqlite: BetterSqlite3.Database,
  system: {
    readonly createId: () => string;
    readonly now: () => string;
    readonly today: () => string;
  } = { createId: randomUUID, now: () => new Date().toISOString(), today: localCalendarDate },
) {
  const reader = new SqliteInventoryReader(sqlite, system);
  const documentWriter = new SqliteInventoryDocumentWriter();
  const transactions = new SqliteTransactionRunner(sqlite);
  return {
    reader,
    commands: new InventoryCommands(
      transactions,
      new SqliteInventoryCardWriter(),
      documentWriter,
      reader,
      system,
    ),
    documents: new InventoryDocumentCommands(transactions, documentWriter),
    queries: new InventoryQueries(reader),
  };
}

export type TestInventory = ReturnType<typeof createInventory>;

/** The page `queries.search` returns; a failed read fails the test. */
export async function searchInventory(inventory: TestInventory, query: InventorySearchRequest) {
  const result = await inventory.queries.search(query);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

/** The card, `null` when unknown; a failed read fails the test. */
export async function inventoryCard(inventory: TestInventory, id: string) {
  const result = await inventory.queries.getCard(id);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

/** The export rows of the filtered selection; a failed read fails the test. */
export function inventoryExportRows(inventory: TestInventory, filters: InventoryFilters) {
  const result = inventory.reader.listForExport(filters);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}
