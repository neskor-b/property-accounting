import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import type { InventorySearchRequest } from '../../src/shared/inventory/contract';
import { createInventory, searchInventory } from '../support/create-inventory';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { operationClock } from '../support/operation-clock';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

async function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад');
    INSERT INTO accounting_books (id, name) VALUES ('book-a', 'Аа'), ('book-b', 'Бб');
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
    VALUES ('A', '3', 'Бетон', 'шт.', 500, 'book-b', '2'),
           ('B', '1', 'Ґрунт', 'шт.', 100, 'book-a', '9'),
           ('C', '2', 'апарат', 'шт.', 300, 'book-a', '1');
  `);
  const operations = createOperationCommands(createOperationFixture(sqlite), operationClock);
  for (const [cardId, quantityMilli] of [
    ['A', 1000],
    ['B', 5000],
    ['C', 2000],
  ] as const) {
    const result = await operations.post({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-01-01',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'loc-1', personId: null },
      lines: [{ inventoryItemId: cardId, quantityMilli, servedSince: null }],
    });
    if (!result.ok) throw new Error(result.error.code);
  }
  return createInventory(sqlite);
}

async function idsSortedBy(sort: InventorySearchRequest['sort']): Promise<string[]> {
  const inventory = await fixture();
  const page = await searchInventory(inventory, { query: '', sort });
  return page.items.map((item) => item.id);
}

describe('inventory list sorting', () => {
  it('defaults to the nomenclature number', async () => {
    expect(await idsSortedBy(undefined)).toEqual(['B', 'C', 'A']);
  });

  it.each([
    ['NAME', 'ASC', ['C', 'A', 'B']],
    ['NAME', 'DESC', ['B', 'A', 'C']],
    ['NUMBER', 'DESC', ['A', 'C', 'B']],
    ['BOOK', 'ASC', ['C', 'B', 'A']],
    ['QUANTITY', 'DESC', ['B', 'C', 'A']],
    ['UNIT_PRICE', 'ASC', ['B', 'C', 'A']],
    ['VALUE', 'DESC', ['C', 'B', 'A']],
  ] as const)('orders by %s %s', async (key, direction, expected) => {
    expect(await idsSortedBy({ key, direction })).toEqual(expected);
  });
});
