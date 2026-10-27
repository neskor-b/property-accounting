import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeInventorySearch } from '../../src/application/inventory/inventory-filters';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteInventoryAsOfReader } from '../../src/infrastructure/database/inventory/sqlite-inventory-as-of-reader';
import { createInventory } from '../support/create-inventory';
import { operationClock } from '../support/operation-clock';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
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
    VALUES ('A', 'N-A', 'Майно А', 'шт.', 100), ('B', 'N-B', 'Майно Б', 'шт.', 250);
    UPDATE inventory_items SET inventory_number = 'INV-A' WHERE id = 'A';
  `);
  const clock = {
    createId: randomUUID,
    now: () => new Date().toISOString(),
    today: () => '2026-10-05',
  };
  const reader = new SqliteInventoryAsOfReader(sqlite, clock);
  let sequence = 0;

  /** Writes a posted journal row directly: this reader never looks at `balances`. */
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
  return { sqlite, clock, reader, post, warehouse, unit };
}

type SearchOverrides = Partial<Parameters<typeof normalizeInventorySearch>[0]>;

function query(overrides: SearchOverrides = {}) {
  return normalizeInventorySearch({ query: '', state: 'ALL', limit: 200, offset: 0, ...overrides });
}

function search(reader: SqliteInventoryAsOfReader, asOf: string, overrides: SearchOverrides = {}) {
  const result = reader.search(query(overrides), asOf);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const temporaryTables = (sqlite: BetterSqlite3.Database) =>
  sqlite.prepare(`SELECT name FROM sqlite_temp_master WHERE name = 'balances_as_of'`).all();

describe('inventory as of a date', () => {
  it('includes an operation dated exactly on the date and excludes the next day', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'opening',
      date: '2026-03-10',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 5000 }],
    });

    expect(search(reader, '2026-03-09').items).toEqual([]);
    expect(
      search(reader, '2026-03-10').items.map((item) => [item.id, item.totalQuantityMilli]),
    ).toEqual([['A', 5000]]);
  });

  it('shows the quantity a card had on the date, not today', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 5000 }],
    });
    post({
      type: 'write-off',
      date: '2026-04-01',
      source: warehouse,
      destination: null,
      lines: [{ item: 'A', quantityMilli: 2000 }],
    });

    expect(search(reader, '2026-03-31').items[0]).toMatchObject({
      totalQuantityMilli: 5000,
      totalValueMinor: 500,
    });
    expect(search(reader, '2026-04-01').items[0]).toMatchObject({
      totalQuantityMilli: 3000,
      totalValueMinor: 300,
    });
  });

  it('leaves out a card that was written off entirely before the date', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });
    post({
      type: 'write-off',
      date: '2026-02-01',
      source: warehouse,
      destination: null,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });

    expect(search(reader, '2026-03-01').items).toEqual([]);
  });

  it('filters by holder on the balance the date left there', () => {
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
      date: '2026-06-01',
      source: warehouse,
      destination: unit,
      lines: [{ item: 'A', quantityMilli: 2000 }],
    });

    const before = search(reader, '2026-05-31', { personId: 'p-1' });
    const after = search(reader, '2026-06-01', { personId: 'p-1' });

    expect(before.items).toEqual([]);
    expect(after.items[0]).toMatchObject({
      id: 'A',
      holderQuantityMilli: 2000,
      holderValueMinor: 200,
    });
  });

  it('dates the service state by the share launch date and counts the term to the date', () => {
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
      date: '2026-03-01',
      source: warehouse,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });

    expect(search(reader, '2026-02-28').items[0]?.serviceState).toEqual({ kind: 'STORED' });
    expect(search(reader, '2026-05-01').items[0]?.serviceState).toMatchObject({
      kind: 'PARTIAL',
      since: '2026-03-01',
      term: { years: 0, months: 2, days: 0 },
    });
  });

  it('reports a share the journal leaves negative instead of listing it', () => {
    const { reader, post, warehouse } = fixture();
    post({
      type: 'write-off',
      date: '2026-02-01',
      source: warehouse,
      destination: null,
      lines: [{ item: 'A', quantityMilli: 2000 }],
    });
    post({
      type: 'opening',
      date: '2026-03-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 5000 }],
    });

    const early = search(reader, '2026-02-15');
    const late = search(reader, '2026-03-01');

    expect(early.items).toEqual([]);
    expect(early.contradictions).toEqual([
      {
        inventoryItemId: 'A',
        nomenclatureNumber: 'N-A',
        inventoryNumber: 'INV-A',
        name: 'Майно А',
        locationName: 'Склад',
        personName: null,
        servedSince: null,
        quantityMilli: -2000,
      },
    ]);
    expect(late.contradictions).toEqual([]);
    expect(late.items[0]).toMatchObject({ totalQuantityMilli: 3000 });
  });

  it('narrows contradictions by holder filters only', () => {
    const { reader, post, warehouse, unit } = fixture();
    post({
      type: 'write-off',
      date: '2026-02-01',
      source: warehouse,
      destination: null,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });
    post({
      type: 'write-off',
      date: '2026-02-01',
      source: unit,
      destination: null,
      lines: [{ item: 'B', quantityMilli: 1000 }],
    });

    const result = reader.contradictions({ personId: 'p-1' }, '2026-03-01');

    expect(result.ok && result.value.map((row) => row.inventoryItemId)).toEqual(['B']);
  });

  it('leaves no temporary table behind and does not carry one date into the next', () => {
    const { sqlite, reader, post, warehouse } = fixture();
    post({
      type: 'opening',
      date: '2026-01-01',
      source: null,
      destination: warehouse,
      lines: [{ item: 'A', quantityMilli: 1000 }],
    });

    expect(search(reader, '2026-01-01').items).toHaveLength(1);
    expect(temporaryTables(sqlite)).toEqual([]);
    expect(search(reader, '2025-12-31').items).toEqual([]);
    expect(temporaryTables(sqlite)).toEqual([]);
  });

  it('returns a typed failure for a journal row without lines and still drops the table', () => {
    const { sqlite, reader } = fixture();
    sqlite
      .prepare(
        `INSERT INTO operations (id, operation_type_id, state, operation_date, destination_location_id, posted_at)
         VALUES ('empty', 'opening', 'POSTED', '2026-01-01', 'loc-1', '2026-01-01T00:00:00.000Z')`,
      )
      .run();

    const result = reader.search(query(), '2026-02-01');

    expect(result).toMatchObject({ ok: false, error: { code: 'INCONSISTENT_JOURNAL' } });
    expect(temporaryTables(sqlite)).toEqual([]);
  });

  it('gives today the same selection as the live list for a consistent journal', async () => {
    const { sqlite, clock, reader } = fixture();
    const inventory = createInventory(sqlite, clock);
    const operations = createOperationCommands(createOperationFixture(sqlite), operationClock);
    for (const item of ['A', 'B']) {
      const posted = await operations.post({
        operationTypeId: 'opening',
        state: 'POSTED',
        operationDate: '2026-01-01',
        note: null,
        documentId: null,
        source: null,
        destination: { locationId: 'loc-1', personId: null },
        lines: [{ inventoryItemId: item, quantityMilli: 2500, servedSince: null }],
      });
      if (!posted.ok) throw new Error(posted.error.code);
    }

    const live = await inventory.queries.search(query());
    const asOfToday = reader.search(query(), '2026-10-05');

    if (!live.ok || !asOfToday.ok) throw new Error('read failed');
    expect(asOfToday.value.items).toEqual(live.value.items);
    expect(asOfToday.value.total).toBe(live.value.total);
  });
});
