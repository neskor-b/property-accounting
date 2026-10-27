import { afterEach, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteHomeReader } from '../../src/infrastructure/database/home/sqlite-home-reader';
import { createInventory, inventoryExportRows, searchInventory } from '../support/create-inventory';
import type { HomeDistributionDimension } from '../../src/shared/home/contract';
import type { InventorySearchRequest } from '../../src/shared/inventory/contract';

let database: DatabaseContext | undefined;
afterEach(() => database?.close());

type DimensionSelection = {
  readonly dimension: HomeDistributionDimension;
  readonly key: string;
  readonly referenceId: string | null;
};

function dimensionFilter(selection: DimensionSelection): Partial<InventorySearchRequest> {
  switch (selection.dimension) {
    case 'SOURCE':
      return { sourceId: selection.referenceId };
    case 'CATEGORY':
      return { categoryId: selection.referenceId };
    case 'BOOK':
      return { bookId: selection.referenceId };
    case 'LOCATION':
      return { locationId: selection.referenceId ?? undefined };
    case 'PERSON':
      return { personId: selection.referenceId };
    case 'SERVICE':
      return { balanceServiceState: selection.key as 'STORED' | 'IN_SERVICE' };
  }
}

function inventoryFilters(selections: readonly DimensionSelection[]): InventorySearchRequest {
  return selections.reduce<InventorySearchRequest>(
    (filters, selection) => ({ ...filters, ...dimensionFilter(selection) }),
    { query: '', state: 'ALL', positiveBalanceOnly: true },
  );
}

it('matches every home group to the exact positive-balance selection and export', async () => {
  database = openDatabase(':memory:');
  const sqlite = database.sqlite;
  sqlite.exec(`
    INSERT INTO locations (id, name) VALUES ('a', 'А'), ('b', 'Б');
    INSERT INTO responsible_people (id, name) VALUES ('p', 'Петро');
    INSERT INTO inventory_sources (id, name, is_active) VALUES ('old', 'Старе', 0);
    INSERT INTO inventory_categories (id, name) VALUES ('category-a', 'Категорія А');
    INSERT INTO accounting_books (id, name) VALUES ('book-a', 'Книга А');
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor, book_id)
    VALUES ('partial', 'P', 'Часткове', 'шт.', 1, 'book-a'), ('zero-price', 'Z', 'Без ціни', 'шт.', 0, NULL), ('empty', 'E', 'Порожнє', 'шт.', 100, NULL);
    INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES ('partial', 'old');
    INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('partial', 'category-a');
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
      const filters = { ...inventoryFilters([]), ...fields } satisfies InventorySearchRequest;
      const page = await searchInventory(inventory, filters);
      expect(page.total, `${distribution.dimension}/${group.key}`).toBe(group.positionCount);
      expect(
        inventoryExportRows(inventory, filters)
          .map(({ id }) => id)
          .sort(),
      ).toEqual(page.items.map(({ id }) => id).sort());
    }
  }
  const reader = new SqliteHomeReader(sqlite);
  const dimensions = home.value.distributions.map(({ dimension }) => dimension);
  for (const primaryDimension of dimensions) {
    const distribution = home.value.distributions.find(
      ({ dimension }) => dimension === primaryDimension,
    );
    for (const secondaryDimension of dimensions) {
      if (primaryDimension === secondaryDimension) continue;
      const relationships = await reader.getRelationships({
        primaryDimension,
        secondaryDimension,
      });
      if (!relationships.ok) throw new Error(relationships.error.code);
      for (const parent of relationships.value.groups) {
        const distributionGroup = distribution?.groups.find(({ key }) => key === parent.key);
        expect(parent).toMatchObject({
          positionCount: distributionGroup?.positionCount,
          valueMinor: distributionGroup?.valueMinor,
        });
        for (const child of parent.children) {
          const filters = inventoryFilters([
            {
              dimension: primaryDimension,
              key: parent.key,
              referenceId: parent.referenceId,
            },
            {
              dimension: secondaryDimension,
              key: child.key,
              referenceId: child.referenceId,
            },
          ]);
          const page = await searchInventory(inventory, filters);
          const exportedIds = inventoryExportRows(inventory, filters).map(({ id }) => id);
          expect(
            page.total,
            `${primaryDimension}/${parent.key}/${secondaryDimension}/${child.key}`,
          ).toBe(child.positionCount);
          expect(exportedIds.sort()).toEqual(page.items.map(({ id }) => id).sort());
        }
      }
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
