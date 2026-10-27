import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { InventoryAsOfQueries } from '../../src/application/inventory/inventory-as-of';
import type { InventoryFilters } from '../../src/application/inventory/ports';
import { SqliteInventoryAsOfReader } from '../../src/infrastructure/database/inventory/sqlite-inventory-as-of-reader';
import { createInventory, searchInventory, type TestInventory } from '../support/create-inventory';
import { seedConfiguration } from '../support/seed-configuration';
import type {
  InventoryFilterDimension,
  InventoryFilterOptionsDto,
  InventorySearchRequest,
} from '../../src/shared/inventory/contract';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

/**
 * Five cards: `A` holds two shares in two places; `B` has no category and a share in storage
 * since 2026-10-01; `C` names a book, category and source together; `D` has no book and no
 * balance; `E` is archived and would otherwise look like `A`.
 */
function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  sqlite.exec(`
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад'), ('loc-2', 'Підрозділ');
    INSERT INTO responsible_people (id, name) VALUES ('p-1', 'Бачурний'), ('p-2', 'Гнатюк');
    INSERT INTO accounting_books (id, name) VALUES ('b1', 'Книга 1'), ('b2', 'Книга 2');
    INSERT INTO inventory_categories (id, name) VALUES ('c1', 'Категорія 1');
    INSERT INTO inventory_sources (id, name) VALUES ('s1', 'Джерело 1');
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor, book_id, is_active)
    VALUES
      ('A', 'N-A', 'Майно А', 'шт.', 100, 'b1', 1),
      ('B', 'N-B', 'Майно Б', 'шт.', 100, 'b1', 1),
      ('C', 'N-C', 'Майно В', 'шт.', 100, 'b2', 1),
      ('D', 'N-D', 'Майно Г', 'шт.', 100, NULL, 1),
      ('E', 'N-E', 'Майно Д', 'шт.', 100, 'b1', 0);
    INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('A', 'c1'), ('C', 'c1');
    INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES ('C', 's1');
    INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
    VALUES
      ('A', 'loc-1', 'p-1', NULL, 1000),
      ('A', 'loc-2', 'p-2', NULL, 1000),
      ('B', 'loc-1', NULL, '2026-10-01', 1000),
      ('C', 'loc-2', 'p-1', NULL, 1000),
      ('E', 'loc-1', 'p-1', NULL, 1000);
  `);
  return { sqlite, inventory: createInventory(sqlite) };
}

/** `filterOptions`, unwrapped; a failed read fails the test. */
function options(inventory: TestInventory, filters: InventoryFilters): InventoryFilterOptionsDto {
  const result = inventory.reader.filterOptions(filters);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

/** The count for one value of one field, or `0` when the value is not among the options. */
function count(
  result: InventoryFilterOptionsDto,
  dimension: InventoryFilterDimension,
  referenceId: string | null,
): number {
  return result[dimension].find((option) => option.referenceId === referenceId)?.cardCount ?? 0;
}

const searchFieldOf: Record<InventoryFilterDimension, keyof InventorySearchRequest> = {
  BOOK: 'bookId',
  CATEGORY: 'categoryId',
  SOURCE: 'sourceId',
  LOCATION: 'locationId',
  PERSON: 'personId',
};

/** `filters` narrowed to one value of one field, as the equivalent list search would receive it. */
function narrowedToOption(
  filters: InventoryFilters,
  dimension: InventoryFilterDimension,
  referenceId: string | null,
): InventorySearchRequest {
  const field = searchFieldOf[dimension];
  const value = dimension === 'LOCATION' ? (referenceId ?? undefined) : referenceId;
  return { ...filters, [field]: value, limit: 200, offset: 0 } as InventorySearchRequest;
}

describe('inventory filter options', () => {
  it('a field is not narrowed by its own filter', () => {
    const { inventory } = fixture();
    const result = options(inventory, { query: '', locationId: 'loc-1' });
    expect(count(result, 'LOCATION', 'loc-1')).toBe(2);
    expect(count(result, 'LOCATION', 'loc-2')).toBe(2);
  });

  it('holder conditions meet on one share', () => {
    const { inventory } = fixture();
    const byLocation = options(inventory, { query: '', locationId: 'loc-1' });
    expect(count(byLocation, 'PERSON', 'p-1')).toBe(1);
    expect(count(byLocation, 'PERSON', null)).toBe(1);
    expect(count(byLocation, 'PERSON', 'p-2')).toBe(0);

    const byPerson = options(inventory, { query: '', personId: 'p-2' });
    expect(byPerson.LOCATION).toEqual([{ referenceId: 'loc-2', cardCount: 1 }]);
  });

  it('a card with shares in two places counts in both', () => {
    const { inventory } = fixture();
    const result = options(inventory, { query: '' });
    expect(count(result, 'LOCATION', 'loc-1')).toBe(2);
    expect(count(result, 'LOCATION', 'loc-2')).toBe(2);
  });

  it('missing reference values are counted', () => {
    const { inventory } = fixture();
    const result = options(inventory, { query: '' });
    expect(count(result, 'BOOK', null)).toBe(1);
    expect(count(result, 'CATEGORY', null)).toBe(2);
  });

  it('search, state and document narrow every field', () => {
    const { inventory } = fixture();
    const bySearch = options(inventory, { query: 'N-C' });
    for (const dimension of ['BOOK', 'CATEGORY', 'SOURCE', 'LOCATION', 'PERSON'] as const) {
      const total = bySearch[dimension].reduce((sum, option) => sum + option.cardCount, 0);
      expect(total, dimension).toBe(1);
    }

    const byState = options(inventory, { query: '', state: 'ALL' });
    expect(count(byState, 'BOOK', 'b1')).toBe(3);
  });

  it('a sheet does not narrow the book field', () => {
    const { sqlite, inventory } = fixture();
    sqlite.exec(`UPDATE inventory_items SET sheet = '7' WHERE id = 'A'`);

    const result = options(inventory, { query: '', bookId: 'b1', sheet: '7' });
    expect(count(result, 'BOOK', 'b1')).toBe(2);
    expect(count(result, 'BOOK', 'b2')).toBe(1);
    expect(count(result, 'BOOK', null)).toBe(1);
    expect(result.CATEGORY).toEqual([{ referenceId: 'c1', cardCount: 1 }]);
  });

  it('every option count equals the search total', async () => {
    const { inventory } = fixture();
    const filterVariants: Partial<InventoryFilters>[] = [
      {},
      { locationId: 'loc-1' },
      { personId: null },
      { serviceState: 'IN_SERVICE' },
      { balanceServiceState: 'STORED' },
      { positiveBalanceOnly: true },
      { state: 'ALL', categoryId: null },
    ];
    for (const variant of filterVariants) {
      const filters: InventoryFilters = { query: '', ...variant };
      const result = options(inventory, filters);
      for (const dimension of ['BOOK', 'CATEGORY', 'SOURCE', 'LOCATION', 'PERSON'] as const) {
        for (const option of result[dimension]) {
          expect(option.cardCount, `${dimension}/${String(option.referenceId)}`).toBeGreaterThan(0);
          const page = await searchInventory(
            inventory,
            narrowedToOption(filters, dimension, option.referenceId),
          );
          expect(page.total, `${dimension}/${String(option.referenceId)}`).toBe(option.cardCount);
        }
      }
    }
  });
});

describe('inventory filter options as of a date', () => {
  it('as of a date, options follow the balance on that date', () => {
    const context = openDatabase(':memory:');
    contexts.push(context);
    const { sqlite } = context;
    seedConfiguration(sqlite);
    sqlite.exec(`
      INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад'), ('loc-2', 'Підрозділ');
      INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('A', 'N-A', 'Майно А', 'шт.', 100);
    `);
    const clock = {
      createId: randomUUID,
      now: () => new Date().toISOString(),
      today: () => '2026-10-05',
    };
    const reader = new SqliteInventoryAsOfReader(sqlite, clock);

    function post(input: {
      type: string;
      date: string;
      source: { locationId: string; personId: string | null } | null;
      destination: { locationId: string; personId: string | null } | null;
      lines: { item: string; quantityMilli: number }[];
    }): void {
      const id = randomUUID();
      sqlite
        .prepare(
          `INSERT INTO operations (id, operation_type_id, state, operation_date,
             source_location_id, source_person_id, destination_location_id, destination_person_id, posted_at)
           VALUES (?, ?, 'POSTED', ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.type,
          input.date,
          input.source?.locationId ?? null,
          input.source?.personId ?? null,
          input.destination?.locationId ?? null,
          input.destination?.personId ?? null,
          `${input.date}T10:00:00.000Z`,
        );
      for (const line of input.lines) {
        sqlite
          .prepare(
            `INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli)
             VALUES (?, ?, ?, ?)`,
          )
          .run(randomUUID(), id, line.item, line.quantityMilli);
      }
    }

    post({
      type: 'opening',
      date: '2026-10-01',
      source: null,
      destination: { locationId: 'loc-1', personId: null },
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });
    post({
      type: 'issue-to-unit',
      date: '2026-10-04',
      source: { locationId: 'loc-1', personId: null },
      destination: { locationId: 'loc-2', personId: null },
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });

    const before = reader.filterOptions({ query: '' }, '2026-10-02');
    const after = reader.filterOptions({ query: '' }, '2026-10-05');
    if (!before.ok) throw new Error(before.error.code);
    if (!after.ok) throw new Error(after.error.code);

    expect(before.value.LOCATION).toEqual([{ referenceId: 'loc-1', cardCount: 1 }]);
    expect(after.value.LOCATION).toEqual([{ referenceId: 'loc-2', cardCount: 1 }]);
  });
});

describe('InventoryAsOfQueries.filterOptions', () => {
  it('an as-of request with a future date fails before any read', async () => {
    const context = openDatabase(':memory:');
    contexts.push(context);
    const reader = new SqliteInventoryAsOfReader(context.sqlite);
    const queries = new InventoryAsOfQueries(reader, () => '2026-10-05');

    const result = await queries.filterOptions({ query: '', asOf: '2026-10-06' });

    expect(result).toMatchObject({ ok: false, error: { code: 'AS_OF_DATE_IN_FUTURE' } });
  });

  it('an as-of request with a date that is not on the calendar fails before any read', async () => {
    const context = openDatabase(':memory:');
    contexts.push(context);
    const reader = new SqliteInventoryAsOfReader(context.sqlite);
    const queries = new InventoryAsOfQueries(reader, () => '2026-10-05');

    const result = await queries.filterOptions({ query: '', asOf: '2026-02-30' });

    expect(result).toMatchObject({ ok: false, error: { code: 'AS_OF_DATE_INVALID' } });
  });
});
