import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { InventoryDeletionCommands } from '../../src/application/inventory/inventory-deletion-commands';
import { storageFailure } from '../../src/application/storage-failure';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { inventoryForeignKeys } from '../../src/infrastructure/database/inventory/inventory-foreign-keys';
import { SqliteInventoryCardWriter } from '../../src/infrastructure/database/inventory/sqlite-inventory-card-writer';
import { SqliteInventoryUsageReader } from '../../src/infrastructure/database/inventory/sqlite-inventory-usage-reader';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import type { InventoryUsageLinkDto } from '../../src/shared/inventory/contract';
import { createInventory } from '../support/create-inventory';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO accounting_books (id, name) VALUES ('book', 'Книга');
    INSERT INTO inventory_categories (id, name) VALUES ('category', 'Категорія');
    INSERT INTO inventory_sources (id, name) VALUES ('source', 'Джерело');
    INSERT INTO locations (id, name) VALUES ('place', 'Склад'), ('other-place', 'Інший склад');
    INSERT INTO inventory_items
      (id, nomenclature_number, inventory_number, name, unit, unit_price_minor, book_id)
    VALUES ('card', 'N-001', 'I-001', 'Шафа', 'шт.', 5000, 'book'),
           ('kept', 'N-002', 'I-002', 'Стіл', 'шт.', 1000, 'book');
    INSERT INTO inventory_item_categories VALUES ('card', 'category'), ('kept', 'category');
    INSERT INTO inventory_item_sources VALUES ('card', 'source'), ('kept', 'source');
  `);
  const usage = new SqliteInventoryUsageReader(sqlite);
  const deletion = new InventoryDeletionCommands(
    new SqliteTransactionRunner(sqlite),
    usage,
    new SqliteInventoryCardWriter(),
  );
  return { sqlite, usage, deletion };
}

type Fixture = ReturnType<typeof fixture>;

function snapshot(sqlite: BetterSqlite3.Database) {
  const tables = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[];
  return Object.fromEntries(
    tables.map(({ name }) => [
      name,
      sqlite.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all(),
    ]),
  );
}

function operation(f: Fixture, input: { id: string; state: 'DRAFT' | 'POSTED'; type?: string }) {
  f.sqlite
    .prepare(
      `INSERT INTO operations
    (id, operation_type_id, state, operation_date, destination_location_id, posted_at)
    VALUES (?, ?, ?, '2026-10-01', 'place', ?)`,
    )
    .run(
      input.id,
      input.type ?? 'opening',
      input.state,
      input.state === 'POSTED' ? '2026-10-01T00:00:00Z' : null,
    );
  for (const suffix of ['a', 'b']) {
    f.sqlite
      .prepare(
        `INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli)
      VALUES (?, ?, 'card', 1000)`,
      )
      .run(`${input.id}-${suffix}`, input.id);
  }
}

function document(f: Fixture, id = 'document') {
  f.sqlite
    .prepare(
      `INSERT INTO documents (id, document_type_id, status_id)
    VALUES (?, 'request', 'drafted')`,
    )
    .run(id);
  f.sqlite
    .prepare('INSERT INTO inventory_document_links (inventory_item_id, document_id) VALUES (?, ?)')
    .run('card', id);
}

function balance(f: Fixture, quantity: number, location = 'place') {
  f.sqlite
    .prepare(
      `INSERT INTO balances (inventory_item_id, location_id, quantity_milli)
    VALUES ('card', ?, ?)`,
    )
    .run(location, quantity);
}

const blockedCases: readonly {
  name: string;
  link: (f: Fixture) => void;
  links: readonly InventoryUsageLinkDto[];
}[] = [
  {
    name: 'a draft even with several card lines',
    link: (f) => operation(f, { id: 'draft', state: 'DRAFT' }),
    links: [{ code: 'OPERATION', count: 1, draftCount: 1 }],
  },
  {
    name: 'a posted operation even with several card lines',
    link: (f) => operation(f, { id: 'posted', state: 'POSTED' }),
    links: [{ code: 'OPERATION', count: 1, draftCount: 0 }],
  },
  {
    name: 'history netting to zero without a current balance row',
    link: (f) => {
      operation(f, { id: 'in', state: 'POSTED' });
      operation(f, { id: 'out', state: 'POSTED', type: 'write-off' });
      expect(
        f.sqlite
          .prepare(
            `SELECT SUM(CASE t.primitive WHEN 'INCOMING' THEN l.quantity_milli ELSE -l.quantity_milli END) AS net
      FROM operation_lines l JOIN operations o ON o.id = l.operation_id
      JOIN operation_types t ON t.id = o.operation_type_id`,
          )
          .get(),
      ).toEqual({ net: 0 });
    },
    links: [{ code: 'OPERATION', count: 2, draftCount: 0 }],
  },
  {
    name: 'a manually attached document despite its cascading FK',
    link: document,
    links: [{ code: 'DOCUMENT', count: 1 }],
  },
  {
    name: 'a positive balance row',
    link: (f) => balance(f, 1000),
    links: [{ code: 'BALANCE', count: 1 }],
  },
  {
    name: 'a zero balance row',
    link: (f) => balance(f, 0),
    links: [{ code: 'BALANCE', count: 1 }],
  },
];

describe('atomic inventory card deletion', () => {
  it.each([true, false])(
    'deletes an unused card (active: %s), only its owned rows, and releases both numbers',
    async (active) => {
      const f = fixture();
      if (!active) f.sqlite.exec("UPDATE inventory_items SET is_active = 0 WHERE id = 'card'");
      expect(f.usage.usage({ id: 'card' })).toEqual({ ok: true, value: { links: [] } });
      const before = snapshot(f.sqlite);
      expect(await f.deletion.delete({ id: 'card' })).toEqual({ ok: true, value: undefined });
      const after = snapshot(f.sqlite);
      const withoutCard = (rows: unknown[]) =>
        rows.filter((row) => {
          const record = row as { id?: string; inventory_item_id?: string };
          return record.id !== 'card' && record.inventory_item_id !== 'card';
        });
      expect(after).toEqual({
        ...before,
        inventory_items: withoutCard(before.inventory_items),
        inventory_item_categories: withoutCard(before.inventory_item_categories),
        inventory_item_sources: withoutCard(before.inventory_item_sources),
      });
      expect(
        await createInventory(f.sqlite).commands.create({
          nomenclatureNumber: 'N-001',
          inventoryNumber: 'I-001',
          name: 'Нова шафа',
          unit: 'шт.',
          unitPriceMinor: 5000,
          bookId: 'book',
          sheet: null,
          categoryId: 'category',
          sourceId: 'source',
          attachedDocumentId: null,
        }),
      ).toMatchObject({
        ok: true,
        value: { nomenclatureNumber: 'N-001', inventoryNumber: 'I-001' },
      });
    },
  );

  it.each(blockedCases)(
    'refuses $name with current usage and leaves every table unchanged',
    async ({ link, links }) => {
      const f = fixture();
      link(f);
      const before = snapshot(f.sqlite);
      expect(f.usage.usage({ id: 'card' })).toEqual({ ok: true, value: { links } });
      expect(await f.deletion.delete({ id: 'card' })).toMatchObject({
        ok: false,
        error: { code: 'INVENTORY_ITEM_IN_USE', inventoryItemId: 'card', links },
      });
      expect(snapshot(f.sqlite)).toEqual(before);
    },
  );

  it('returns all present link kinds and counts each operation once', async () => {
    const f = fixture();
    operation(f, { id: 'draft', state: 'DRAFT' });
    operation(f, { id: 'posted', state: 'POSTED' });
    document(f, 'first');
    document(f, 'second');
    balance(f, 0);
    balance(f, 2000, 'other-place');
    const links = [
      { code: 'OPERATION', count: 2, draftCount: 1 },
      { code: 'DOCUMENT', count: 2 },
      { code: 'BALANCE', count: 2 },
    ];
    const before = snapshot(f.sqlite);
    expect(f.usage.usage({ id: 'card' })).toEqual({ ok: true, value: { links } });
    expect(f.usage.usage({ id: 'kept' })).toEqual({ ok: true, value: { links: [] } });
    expect(await f.deletion.delete({ id: 'card' })).toMatchObject({ ok: false, error: { links } });
    expect(snapshot(f.sqlite)).toEqual(before);
  });

  it('rechecks links after an earlier empty usage read', async () => {
    const f = fixture();
    expect(f.usage.usage({ id: 'card' })).toEqual({ ok: true, value: { links: [] } });
    document(f);
    const before = snapshot(f.sqlite);
    expect(await f.deletion.delete({ id: 'card' })).toMatchObject({
      ok: false,
      error: { code: 'INVENTORY_ITEM_IN_USE', links: [{ code: 'DOCUMENT', count: 1 }] },
    });
    expect(snapshot(f.sqlite)).toEqual(before);
  });

  it('returns typed not-found for unknown ids in reads and deletion without changing tables', async () => {
    const f = fixture();
    const before = snapshot(f.sqlite);
    const notFound = {
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        recordType: 'INVENTORY_ITEM',
        recordId: 'missing',
      },
    };
    expect(f.usage.usage({ id: 'missing' })).toMatchObject(notFound);
    expect(await f.deletion.delete({ id: 'missing' })).toMatchObject(notFound);
    expect(snapshot(f.sqlite)).toEqual(before);
  });

  it('reports a repeated delete as typed not-found', async () => {
    const f = fixture();
    expect(await f.deletion.delete({ id: 'card' })).toEqual({ ok: true, value: undefined });
    const before = snapshot(f.sqlite);
    expect(await f.deletion.delete({ id: 'card' })).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'INVENTORY_ITEM', recordId: 'card' },
    });
    expect(f.usage.usage({ id: 'card' })).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'INVENTORY_ITEM', recordId: 'card' },
    });
    expect(snapshot(f.sqlite)).toEqual(before);
  });

  it('maps storage read errors while linksOf lets the transaction runner handle them', async () => {
    const f = fixture();
    f.sqlite.exec('DROP TABLE operation_lines');
    const before = snapshot(f.sqlite);
    expect(f.usage.usage({ id: 'card' })).toEqual({ ok: false, error: storageFailure });
    expect(() => f.usage.linksOf(f.sqlite, { id: 'card' })).toThrow();
    expect(await f.deletion.delete({ id: 'card' })).toEqual({ ok: false, error: storageFailure });
    expect(snapshot(f.sqlite)).toEqual(before);
  });

  it('rolls back owned-row deletion when storage refuses the final card delete', async () => {
    const f = fixture();
    f.sqlite.exec(`CREATE TRIGGER refuse_card_delete BEFORE DELETE ON inventory_items
      BEGIN SELECT RAISE(ABORT, 'forced storage failure'); END`);
    const before = snapshot(f.sqlite);
    expect(await f.deletion.delete({ id: 'card' })).toEqual({ ok: false, error: storageFailure });
    expect(snapshot(f.sqlite)).toEqual(before);
  });

  it('uses the supplied transaction connection for linksOf', () => {
    const first = fixture();
    const second = fixture();
    document(second);
    expect(first.usage.linksOf(second.sqlite, { id: 'card' })).toEqual([
      { code: 'DOCUMENT', count: 1 },
    ]);
    expect(first.usage.linksOf(first.sqlite, { id: 'card' })).toEqual([]);
  });

  it('declares every incoming FK exactly, so an unknown reference cannot silently cascade', () => {
    const { sqlite } = fixture();
    expect(inventoryForeignKeys).toEqual([
      { table: 'operation_lines', column: 'inventory_item_id', role: 'BLOCK', code: 'OPERATION' },
      {
        table: 'inventory_document_links',
        column: 'inventory_item_id',
        role: 'BLOCK',
        code: 'DOCUMENT',
      },
      { table: 'balances', column: 'inventory_item_id', role: 'BLOCK', code: 'BALANCE' },
      { table: 'inventory_item_categories', column: 'inventory_item_id', role: 'OWNED' },
      { table: 'inventory_item_sources', column: 'inventory_item_id', role: 'OWNED' },
    ]);
    const actual = sqlite
      .prepare(
        `SELECT m.name AS table_name, f.[from] AS column_name
      FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f
      WHERE m.type = 'table' AND f.[table] = 'inventory_items' ORDER BY m.name, f.[from]`,
      )
      .all();
    expect(actual).toEqual(
      inventoryForeignKeys
        .map(({ table, column }) => ({ table_name: table, column_name: column }))
        .sort((a, b) => a.table_name.localeCompare(b.table_name)),
    );
  });
});
