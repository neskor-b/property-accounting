import { afterEach, describe, expect, it } from 'vitest';
import type BetterSqlite3 from 'better-sqlite3';
import type { InventoryCreateRequest as CreateInventoryInput } from '../../src/shared/inventory/contract';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { createInventory, inventoryCard } from '../support/create-inventory';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(
    `INSERT INTO documents (id, document_type_id, status_id) VALUES ('doc-a', 'demand-invoice', 'drafted');`,
  );
  return { sqlite, inventory: createInventory(sqlite) };
}

const create = (overrides: Partial<CreateInventoryInput> = {}): CreateInventoryInput => ({
  nomenclatureNumber: 'INV-1',
  inventoryNumber: null,
  name: 'Шафа',
  unit: 'шт.',
  unitPriceMinor: 5000,
  bookId: null,
  sheet: null,
  categoryId: null,
  sourceId: null,
  attachedDocumentId: null,
  ...overrides,
});

function count(sqlite: BetterSqlite3.Database, table: string): number {
  return (sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
}

describe('InventoryCommands.create — attached document', () => {
  it('creates the card and its manual link together', async () => {
    const { inventory } = fixture();
    const created = await inventory.commands.create(create({ attachedDocumentId: 'doc-a' }));
    expect(created.ok).toBe(true);
    const id = created.ok ? created.value.id : '';
    expect((await inventoryCard(inventory, id))?.documents).toMatchObject([
      { id: 'doc-a', isManuallyLinked: true, operationCount: 0 },
    ]);
  });

  it('refuses a missing document and writes neither card nor link', async () => {
    const { inventory, sqlite } = fixture();
    expect(await inventory.commands.create(create({ attachedDocumentId: 'missing' }))).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' },
    });
    expect(count(sqlite, 'inventory_items')).toBe(0);
    expect(count(sqlite, 'inventory_document_links')).toBe(0);
  });

  it('lists a document that is both basis and attachment once', async () => {
    const { inventory, sqlite } = fixture();
    const created = await inventory.commands.create(create({ attachedDocumentId: 'doc-a' }));
    const id = created.ok ? created.value.id : '';
    sqlite.exec(`
      INSERT INTO operations (id, operation_type_id, state, operation_date)
      VALUES ('op-a', 'opening', 'DRAFT', '2026-10-02');
      INSERT INTO operation_basis_documents (operation_id, document_id) VALUES ('op-a', 'doc-a');
      INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli)
      VALUES ('line-a', 'op-a', '${id}', 1000);
    `);
    expect((await inventoryCard(inventory, id))?.documents).toMatchObject([
      { id: 'doc-a', isManuallyLinked: true, operationCount: 1 },
    ]);
  });

  it('creates no link when attachedDocumentId is null', async () => {
    const { inventory, sqlite } = fixture();
    expect((await inventory.commands.create(create())).ok).toBe(true);
    expect(count(sqlite, 'inventory_items')).toBe(1);
    expect(count(sqlite, 'inventory_document_links')).toBe(0);
  });
});
