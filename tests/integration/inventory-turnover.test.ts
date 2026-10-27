import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeInventorySearch } from '../../src/application/inventory/inventory-filters';
import { InventoryTurnoverQueries } from '../../src/application/inventory/inventory-turnover';
import type {
  InventoryTurnoverFilters,
  InventoryTurnoverPeriod,
} from '../../src/application/inventory/ports';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteInventoryAsOfReader } from '../../src/infrastructure/database/inventory/sqlite-inventory-as-of-reader';
import { SqliteInventoryTurnoverReader } from '../../src/infrastructure/database/inventory/sqlite-inventory-turnover-reader';
import type {
  InventoryFilterDimension,
  InventoryTurnoverDto,
} from '../../src/shared/inventory/contract';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

type Side = { locationId: string; personId: string | null } | null;

function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive, basis_document_required)
    VALUES ('commissioning', 'Введення в експлуатацію', 'COMMISSION', 0);
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад'), ('loc-2', 'Підрозділ');
    INSERT INTO responsible_people (id, name) VALUES ('p-1', 'Бачурний');
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
    VALUES ('A', 'N-A', 'Майно А', 'шт.', 100), ('B', 'N-B', 'Майно Б', 'шт.', 250),
           ('C', 'N-C', 'Майно В', 'шт.', 333);
  `);
  const clock = {
    createId: randomUUID,
    now: () => new Date().toISOString(),
    today: () => '2026-10-05',
  };
  const reader = new SqliteInventoryTurnoverReader(sqlite);
  const asOfReader = new SqliteInventoryAsOfReader(sqlite, clock);
  let sequence = 0;

  /** Writes a posted journal row directly: neither reader looks at `balances`. */
  function post(input: {
    type: string;
    date: string;
    source: Side;
    destination: Side;
    lines: { item: string; quantityMilli: number; servedSince?: string | null }[];
  }): void {
    const id = randomUUID();
    sequence += 1;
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
        `2026-10-01T10:00:${String(sequence).padStart(2, '0')}.000Z`,
      );
    for (const line of input.lines) {
      sqlite
        .prepare(
          `INSERT INTO operation_lines (id, operation_id, inventory_item_id, served_since, quantity_milli)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), id, line.item, line.servedSince ?? null, line.quantityMilli);
    }
  }

  const warehouse = { locationId: 'loc-1', personId: null };
  const unit = { locationId: 'loc-2', personId: 'p-1' };
  return { sqlite, reader, asOfReader, post, warehouse, unit };
}

const march = { from: '2026-03-01', to: '2026-03-31' };

function statement(
  reader: SqliteInventoryTurnoverReader,
  period: { from: string; to: string },
  filters: Partial<InventoryTurnoverFilters> = {},
) {
  const result = reader.statement({ filters: { query: '', state: 'ALL', ...filters }, period });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const holderOf = (item: InventoryTurnoverDto['items'][number] | undefined, locationId: string) =>
  item?.holders.find((holder) => holder.locationId === locationId);

function filterOptions(
  reader: SqliteInventoryTurnoverReader,
  period: InventoryTurnoverPeriod,
  filters: Partial<InventoryTurnoverFilters> = {},
) {
  const result = reader.filterOptions({
    filters: { query: '', state: 'ALL', ...filters },
    period,
  });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

/** The field a filter option narrows the statement by — the same key name the request uses. */
const turnoverFieldOf: Record<InventoryFilterDimension, keyof InventoryTurnoverFilters> = {
  BOOK: 'bookId',
  CATEGORY: 'categoryId',
  SOURCE: 'sourceId',
  LOCATION: 'locationId',
  PERSON: 'personId',
};

describe('inventory turnover statement', () => {
  it('filters the statement by source', () => {
    const { sqlite, reader, post, warehouse } = fixture();
    sqlite.exec(`
      INSERT INTO inventory_sources (id, name) VALUES ('src-1', 'Гуманітарна допомога');
      INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES ('A', 'src-1');
    `);
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [
        { item: 'A', quantityMilli: 5000 },
        { item: 'B', quantityMilli: 1000 },
      ],
    });

    const result = statement(reader, march, { sourceId: 'src-1' });

    expect(result.items.map((item) => item.inventoryItemId)).toEqual(['A']);
  });

  it('carries the inventory number of a card, null when it has none', () => {
    const { reader, post, warehouse, sqlite } = fixture();
    sqlite.prepare(`UPDATE inventory_items SET inventory_number = 'INV-A' WHERE id = 'A'`).run();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [
        { item: 'A', quantityMilli: 5000 },
        { item: 'B', quantityMilli: 1000 },
      ],
    });

    const result = statement(reader, march, {});

    expect(result.items.map((item) => [item.inventoryItemId, item.inventoryNumber])).toEqual([
      ['A', 'INV-A'],
      ['B', null],
    ]);
  });

  it('shows opening, received, issued and closing per holder with their values', () => {
    const { reader, post, warehouse, unit } = fixture();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 5000 }],
    });
    post({
      type: 'issue-to-unit',
      date: '2026-03-05',
      source: warehouse,
      destination: unit,
      lines: [{ item: 'A', quantityMilli: 2000 }],
    });

    const result = statement(reader, march);

    expect(holderOf(result.items[0], 'loc-1')).toMatchObject({
      openingMilli: 5000,
      receivedMilli: 0,
      issuedMilli: 2000,
      closingMilli: 3000,
      openingValueMinor: 500,
      receivedValueMinor: 0,
      issuedValueMinor: 200,
      closingValueMinor: 300,
      hasContradiction: false,
    });
    expect(holderOf(result.items[0], 'loc-2')).toMatchObject({
      openingMilli: 0,
      receivedMilli: 2000,
      issuedMilli: 0,
      closingMilli: 2000,
      receivedValueMinor: 200,
      closingValueMinor: 200,
      personName: 'Бачурний',
    });
    expect(result.items[0]?.figures).toMatchObject({
      openingMilli: 5000,
      receivedMilli: 2000,
      issuedMilli: 2000,
      closingMilli: 5000,
    });
    expect(result.totals).toEqual({
      positionCount: 1,
      openingValueMinor: 500,
      receivedValueMinor: 200,
      issuedValueMinor: 200,
      closingValueMinor: 500,
    });
    expect(result.hasContradiction).toBe(false);
  });

  it('gives commissioning inside a holder no turnover', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 3000 }],
    });
    post({
      type: 'commissioning',
      date: '2026-03-10',
      source: warehouse,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });

    const result = statement(reader, march);

    expect(holderOf(result.items[0], 'loc-1')).toMatchObject({
      openingMilli: 3000,
      receivedMilli: 0,
      issuedMilli: 0,
      closingMilli: 3000,
      openingValueMinor: 300,
      closingValueMinor: 300,
    });
  });

  it('puts the first and the last day in the period', () => {
    const { reader, post, warehouse } = fixture();
    for (const [date, quantityMilli] of [
      ['2026-02-28', 1000],
      ['2026-03-01', 2000],
      ['2026-03-31', 4000],
      ['2026-04-01', 8000],
    ] as const) {
      post({
        type: 'opening',
        date,
        source: null,
        destination: warehouse,
        lines: [{ item: 'A', quantityMilli }],
      });
    }

    const result = statement(reader, march);

    expect(holderOf(result.items[0], 'loc-1')).toMatchObject({
      openingMilli: 1000,
      receivedMilli: 6000,
      issuedMilli: 0,
      closingMilli: 7000,
    });
  });

  it('selects holder rows, not cards, by the place and person filters', () => {
    const { reader, post, warehouse, unit } = fixture();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 5000 }],
    });
    post({
      type: 'issue-to-unit',
      date: '2026-03-05',
      source: warehouse,
      destination: unit,
      lines: [{ item: 'A', quantityMilli: 2000 }],
    });

    const byPerson = statement(reader, march, { personId: 'p-1' });
    const byLocation = statement(reader, march, { locationId: 'loc-1' });
    const unassigned = statement(reader, march, { personId: null });

    expect(byPerson.items[0]?.holders.map((holder) => holder.locationId)).toEqual(['loc-2']);
    expect(byPerson.items[0]?.figures).toMatchObject({ receivedMilli: 2000, issuedMilli: 0 });
    expect(byLocation.items[0]?.holders.map((holder) => holder.locationId)).toEqual(['loc-1']);
    expect(byLocation.items[0]?.figures).toMatchObject({ receivedMilli: 0, issuedMilli: 2000 });
    expect(unassigned.items[0]?.holders.map((holder) => holder.locationId)).toEqual(['loc-1']);
  });

  it('leaves out a card with no figures in the period', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'opening',
      date: '2026-03-02',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });

    expect(statement(reader, march).items.map((item) => item.inventoryItemId)).toEqual(['A']);
  });

  it('keeps a negative balance as a row with no value and a contradiction mark', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'write-off',
      date: '2026-02-01',
      source: warehouse,
      destination: null,
      lines: [{ item: 'A', quantityMilli: 2000 }],
    });

    const result = statement(reader, march);

    expect(holderOf(result.items[0], 'loc-1')).toMatchObject({
      openingMilli: -2000,
      closingMilli: -2000,
      openingValueMinor: null,
      closingValueMinor: null,
      hasContradiction: true,
    });
    expect(result.items[0]?.hasContradiction).toBe(true);
    expect(result.items[0]?.figures).toMatchObject({
      openingMilli: -2000,
      openingValueMinor: 0,
      closingValueMinor: 0,
    });
    expect(result.hasContradiction).toBe(true);
    expect(result.totals.openingValueMinor).toBe(0);
  });

  it('filters cards by name and by archived state', () => {
    const { sqlite, reader, post, warehouse } = fixture();
    for (const item of ['A', 'B']) {
      post({
        type: 'opening',
        date: '2026-03-02',
        source: null,
        destination: warehouse,
        lines: [{ item, quantityMilli: 1000 }],
      });
    }
    sqlite.prepare(`UPDATE inventory_items SET is_active = 0 WHERE id = 'B'`).run();

    const ids = (filters: Partial<InventoryTurnoverFilters>) =>
      statement(reader, march, filters).items.map((item) => item.inventoryItemId);

    expect(ids({ query: 'Майно Б' })).toEqual(['B']);
    expect(ids({ state: 'ACTIVE' })).toEqual(['A']);
    expect(ids({ state: 'ARCHIVED' })).toEqual(['B']);
    expect(ids({ state: 'ALL' })).toEqual(['A', 'B']);
  });

  it('values opening and closing exactly as the as-of read does', () => {
    const { reader, asOfReader, post, warehouse, unit } = fixture();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 5000 }],
    });
    post({
      type: 'issue-to-unit',
      date: '2026-03-05',
      source: warehouse,
      destination: unit,
      lines: [{ item: 'A', quantityMilli: 2000 }],
    });
    post({
      type: 'commissioning',
      date: '2026-03-10',
      source: unit,
      destination: unit,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });

    const result = statement(reader, march);
    const asOfValue = (asOf: string, locationId: string) => {
      const page = asOfReader.search(
        normalizeInventorySearch({
          query: '',
          state: 'ALL',
          limit: 200,
          offset: 0,
          locationId,
        }),
        asOf,
      );
      if (!page.ok) throw new Error(page.error.code);
      return page.value.items[0]?.holderValueMinor;
    };

    expect(holderOf(result.items[0], 'loc-1')?.openingValueMinor).toBe(
      asOfValue('2026-02-28', 'loc-1'),
    );
    expect(holderOf(result.items[0], 'loc-1')?.closingValueMinor).toBe(
      asOfValue('2026-03-31', 'loc-1'),
    );
    expect(holderOf(result.items[0], 'loc-2')?.closingValueMinor).toBe(
      asOfValue('2026-03-31', 'loc-2'),
    );
  });

  it('values received and issued per holder on their own, apart from the allocation', () => {
    const { reader, post, warehouse, unit } = fixture();
    for (const destination of [warehouse, unit]) {
      post({
        type: 'opening',
        date: '2026-03-02',
        source: null,
        destination,
        lines: [{ item: 'C', quantityMilli: 1500 }],
      });
    }

    const result = statement(reader, march);

    expect(holderOf(result.items[0], 'loc-1')?.receivedValueMinor).toBe(500);
    expect(holderOf(result.items[0], 'loc-2')?.receivedValueMinor).toBe(500);
    expect(result.totals.receivedValueMinor).toBe(1000);
    expect(result.totals.closingValueMinor).toBe(999);
  });

  it('returns a typed failure for a journal row without lines', () => {
    const { sqlite, reader } = fixture();
    sqlite
      .prepare(
        `INSERT INTO operations (id, operation_type_id, state, operation_date, destination_location_id, posted_at)
         VALUES ('empty', 'opening', 'POSTED', '2026-03-02', 'loc-1', '2026-03-02T00:00:00.000Z')`,
      )
      .run();

    expect(reader.statement({ filters: { query: '', state: 'ALL' }, period: march })).toMatchObject(
      {
        ok: false,
        error: { code: 'INCONSISTENT_JOURNAL' },
      },
    );
  });
});

describe('filter options', () => {
  it('a holder that moved only within the period is counted', () => {
    const { reader, post, warehouse } = fixture();
    const branch = { locationId: 'loc-2', personId: null };
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 5000 }],
    });
    post({
      type: 'issue-to-unit',
      date: '2026-03-05',
      source: warehouse,
      destination: branch,
      lines: [{ item: 'A', quantityMilli: 2000 }],
    });

    const options = filterOptions(reader, march);

    expect(
      [...options.LOCATION].sort((left, right) =>
        (left.referenceId ?? '').localeCompare(right.referenceId ?? ''),
      ),
    ).toEqual([
      { referenceId: 'loc-1', cardCount: 1 },
      { referenceId: 'loc-2', cardCount: 1 },
    ]);
  });

  it('a holder untouched before and after the period with zero balance is not counted', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'B', quantityMilli: 1000 }],
    });
    post({
      type: 'write-off',
      date: '2026-02-01',
      source: warehouse,
      destination: null,
      lines: [{ item: 'B', quantityMilli: 1000 }],
    });

    const options = filterOptions(reader, march);

    expect(options.LOCATION).toEqual([]);
  });

  it('turnover never offers a missing value', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'opening',
      date: '2026-03-02',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });

    const options = filterOptions(reader, march);

    expect(options.PERSON.some((option) => option.referenceId === null)).toBe(false);
    expect(options.BOOK.some((option) => option.referenceId === null)).toBe(false);
  });

  it('every option count equals the statement position count', () => {
    const { sqlite, reader, post, warehouse, unit } = fixture();
    sqlite.exec(`
      INSERT INTO accounting_books (id, name) VALUES ('book-1', 'Книга 1');
      UPDATE inventory_items SET book_id = 'book-1' WHERE id = 'A';
      INSERT INTO inventory_categories (id, name) VALUES ('cat-1', 'Категорія 1');
      INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('B', 'cat-1');
      INSERT INTO inventory_sources (id, name) VALUES ('src-1', 'Джерело 1');
      INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES ('C', 'src-1');
    `);
    post({
      type: 'opening',
      date: '2026-03-02',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 3000 }],
    });
    post({
      type: 'issue-to-unit',
      date: '2026-03-05',
      source: warehouse,
      destination: unit,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });
    post({
      type: 'opening',
      date: '2026-03-03',
      source: null,
      destination: warehouse,
      lines: [{ item: 'B', quantityMilli: 2000 }],
    });
    post({
      type: 'opening',
      date: '2026-03-04',
      source: null,
      destination: unit,
      lines: [{ item: 'C', quantityMilli: 500 }],
    });

    const filterVariants: Partial<InventoryTurnoverFilters>[] = [{}, { locationId: 'loc-2' }];
    const dimensions: readonly InventoryFilterDimension[] = [
      'BOOK',
      'CATEGORY',
      'SOURCE',
      'LOCATION',
      'PERSON',
    ];

    for (const variant of filterVariants) {
      const filters: Partial<InventoryTurnoverFilters> = { ...variant };
      const result = filterOptions(reader, march, filters);
      for (const dimension of dimensions) {
        for (const option of result[dimension]) {
          const narrowed = {
            ...filters,
            [turnoverFieldOf[dimension]]: option.referenceId,
          } as Partial<InventoryTurnoverFilters>;
          const narrowedStatement = statement(reader, march, narrowed);
          expect(
            narrowedStatement.totals.positionCount,
            `${dimension}/${String(option.referenceId)}`,
          ).toBe(option.cardCount);
        }
      }
    }
  });
});

describe('InventoryTurnoverQueries.filterOptions', () => {
  it('a reversed period fails before any read', async () => {
    const { reader } = fixture();
    const queries = new InventoryTurnoverQueries(reader, () => '2026-10-05');

    const result = await queries.filterOptions({
      query: '',
      from: '2026-03-31',
      to: '2026-03-01',
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'TURNOVER_PERIOD_REVERSED' } });
  });
});
