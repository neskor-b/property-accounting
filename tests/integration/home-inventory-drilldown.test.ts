import { afterEach, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteHomeReader } from '../../src/infrastructure/database/home/sqlite-home-reader';
import { createInventory, inventoryExportRows, searchInventory } from '../support/create-inventory';
import type { InventorySearchRequest } from '../../src/shared/inventory/contract';

let database: DatabaseContext | undefined;
afterEach(() => database?.close());

it('matches every home group to the exact positive-balance selection and export', async () => {
  database = openDatabase(':memory:');
  const sqlite = database.sqlite;
  sqlite.exec(`
    INSERT INTO locations (id, name) VALUES ('a', 'А'), ('b', 'Б');
    INSERT INTO responsible_people (id, name) VALUES ('p', 'Петро');
    INSERT INTO inventory_sources (id, name, is_active) VALUES ('old', 'Старе', 0);
    INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
    VALUES ('partial', 'P', 'Часткове', 'шт.', 1), ('zero-price', 'Z', 'Без ціни', 'шт.', 0), ('empty', 'E', 'Порожнє', 'шт.', 100);
    INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES ('partial', 'old');
    INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
    VALUES ('partial', 'a', 'p', NULL, 333), ('partial', 'a', 'p', '2026-10-01', 333),
           ('partial', 'b', NULL, '2026-10-02', 334), ('zero-price', 'b', NULL, NULL, 1000),
           ('zero-price', 'a', NULL, NULL, 0);
  `);
  const home = await new SqliteHomeReader(sqlite).getOverview();
  if (!home.ok) throw new Error(home.error.code);
  const inventory = createInventory(sqlite);
  for (const distribution of home.value.distributions) {
    for (const group of distribution.groups) {
      const fields: Partial<InventorySearchRequest> =
        distribution.dimension === 'SERVICE'
          ? { balanceServiceState: group.key as 'STORED' | 'IN_SERVICE' }
          : {
              [{
                SOURCE: 'sourceId',
                CATEGORY: 'categoryId',
                BOOK: 'bookId',
                LOCATION: 'locationId',
                PERSON: 'personId',
              }[distribution.dimension]]: group.referenceId,
            };
      const filters = {
        query: '',
        state: 'ALL' as const,
        positiveBalanceOnly: true as const,
        ...fields,
      };
      const page = await searchInventory(inventory, filters);
      expect(page.total, `${distribution.dimension}/${group.key}`).toBe(group.positionCount);
      expect(
        inventoryExportRows(inventory, filters)
          .map(({ id }) => id)
          .sort(),
      ).toEqual(page.items.map(({ id }) => id).sort());
    }
  }
  const locations = home.value.distributions.find(({ dimension }) => dimension === 'LOCATION');
  for (const location of locations?.groups ?? []) {
    expect(location.children?.length).toBeGreaterThan(0);
    for (const person of location.children ?? []) {
      const filters = {
        query: '',
        state: 'ALL' as const,
        positiveBalanceOnly: true as const,
        locationId: location.referenceId ?? undefined,
        personId: person.referenceId,
      };
      const page = await searchInventory(inventory, filters);
      expect(page.total).toBe(person.positionCount);
      expect(
        inventoryExportRows(inventory, filters)
          .map(({ id }) => id)
          .sort(),
      ).toEqual(page.items.map(({ id }) => id).sort());
    }
  }
  expect(
    (
      await searchInventory(inventory, {
        query: '',
        state: 'ALL',
        positiveBalanceOnly: true,
        locationId: 'a',
        personId: null,
      })
    ).total,
  ).toBe(0);
  expect(
    (
      await searchInventory(inventory, {
        query: '',
        state: 'ALL',
        positiveBalanceOnly: true,
        locationId: 'b',
        balanceServiceState: 'STORED',
      })
    ).items.map(({ id }) => id),
  ).toEqual(['zero-price']);
});
