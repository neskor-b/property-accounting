import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteInventoryRepository, SqliteDocumentRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { SqliteInventoryDocumentRepository } from '../../src/infrastructure/database/sqlite-inventory-document-repository';
import { ManageInventoryDocuments } from '../../src/application/use-cases/documents/manage-inventory-documents';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
    VALUES ('item-a', 'A', 'Майно А', 'шт.', 100), ('item-b', 'B', 'Майно Б', 'шт.', 200);
    INSERT INTO documents (id, document_type_id, status_id)
    VALUES ('doc-a', 'demand-invoice', 'drafted'), ('doc-b', 'demand-invoice', 'drafted');
  `);
  return {
    sqlite,
    inventory: new SqliteInventoryRepository(sqlite),
    links: new ManageInventoryDocuments(new SqliteTransactionRunner(sqlite), new SqliteInventoryDocumentRepository()),
  };
}
const pair = { inventoryItemId: 'item-a', documentId: 'doc-a' };

describe('manual inventory document links', () => {
  it('attaches any existing document without an operation, marks it, and is idempotent', async () => {
    const { links, inventory, sqlite } = fixture();
    expect(await links.attach(pair)).toEqual({ ok: true, value: undefined });
    expect(await links.attach(pair)).toEqual({ ok: true, value: undefined });
    expect((await inventory.getCard('item-a'))?.documents).toMatchObject([
      { id: 'doc-a', isManuallyLinked: true, operationCount: 0, number: null, documentDate: null },
    ]);
    expect((await inventory.getCard('item-b'))?.documents).toEqual([]);
    expect(sqlite.prepare('SELECT count(*) AS n FROM operations').get()).toEqual({ n: 0 });
    expect(sqlite.prepare('SELECT count(*) AS n FROM balances').get()).toEqual({ n: 0 });
    expect(await links.detach(pair)).toEqual({ ok: true, value: undefined });
    expect((await inventory.getCard('item-a'))?.documents).toEqual([]);
    expect(sqlite.prepare('SELECT id FROM documents WHERE id = ?').get('doc-a')).toEqual({ id: 'doc-a' });
  });

  it('merges manual and operation links without duplicates and only removes the manual link', async () => {
    const { links, inventory, sqlite } = fixture();
    sqlite.exec(`
      INSERT INTO operations (id, operation_type_id, state, operation_date, document_id)
      VALUES ('op-a', 'opening', 'DRAFT', '2026-10-02', 'doc-a'),
             ('op-b', 'opening', 'DRAFT', '2026-10-02', 'doc-a');
      INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli)
      VALUES ('line-a', 'op-a', 'item-a', 1000), ('line-b', 'op-b', 'item-b', 1000);
    `);
    expect((await inventory.getCard('item-a'))?.documents).toMatchObject([{ isManuallyLinked: false, operationCount: 1 }]);
    await links.attach(pair);
    const documents = (await inventory.getCard('item-a'))?.documents;
    expect(documents).toHaveLength(1);
    expect(documents).toMatchObject([{ isManuallyLinked: true, operationCount: 1 }]);
    await links.detach(pair);
    expect((await inventory.getCard('item-a'))?.documents).toMatchObject([{ id: 'doc-a', isManuallyLinked: false, operationCount: 1 }]);
  });

  it('supports one document on multiple inventory cards and multiple documents on one card', async () => {
    const { links, inventory } = fixture();
    await links.attach(pair);
    await links.attach({ inventoryItemId: 'item-b', documentId: 'doc-a' });
    await links.attach({ inventoryItemId: 'item-a', documentId: 'doc-b' });
    await links.detach(pair);
    expect((await inventory.getCard('item-a'))?.documents.map((doc) => doc.id)).toEqual(['doc-b']);
    expect((await inventory.getCard('item-b'))?.documents.map((doc) => doc.id)).toEqual(['doc-a']);
  });

  it.each(['attach', 'detach'] as const)('%s rejects a missing endpoint without changing links', async (action) => {
    const { links, inventory } = fixture();
    await links.attach(pair);
    expect(await links[action]({ ...pair, inventoryItemId: 'missing' })).toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND' } });
    expect(await links[action]({ ...pair, documentId: 'missing' })).toMatchObject({ ok: false, error: { code: 'DOCUMENT_NOT_FOUND' } });
    expect((await inventory.getCard('item-a'))?.documents).toHaveLength(1);
  });

  it('attaches one document to many cards', async () => {
    const { links, inventory, sqlite } = fixture();
    expect(await links.attachMany({ documentId: 'doc-a', inventoryItemIds: ['item-a', 'item-b'] })).toEqual({ ok: true, value: undefined });
    expect((await inventory.getCard('item-a'))?.documents).toMatchObject([{ id: 'doc-a', isManuallyLinked: true }]);
    expect((await inventory.getCard('item-b'))?.documents).toMatchObject([{ id: 'doc-a', isManuallyLinked: true }]);
    expect(sqlite.prepare('SELECT count(*) AS n FROM operations').get()).toEqual({ n: 0 });
  });

  it('skips an already attached pair', async () => {
    const { links, inventory } = fixture();
    await links.attach(pair);
    expect(await links.attachMany({ documentId: 'doc-a', inventoryItemIds: ['item-a', 'item-b', 'item-a'] })).toEqual({ ok: true, value: undefined });
    expect((await inventory.getCard('item-a'))?.documents.map((doc) => doc.id)).toEqual(['doc-a']);
    expect((await inventory.getCard('item-b'))?.documents.map((doc) => doc.id)).toEqual(['doc-a']);
  });

  it('refuses an unknown card without attaching the others', async () => {
    const { links, sqlite } = fixture();
    expect(await links.attachMany({ documentId: 'doc-a', inventoryItemIds: ['item-a', 'missing', 'item-b'] }))
      .toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND' } });
    expect(sqlite.prepare('SELECT count(*) AS n FROM inventory_document_links').get()).toEqual({ n: 0 });
  });

  it('refuses an unknown document', async () => {
    const { links, sqlite } = fixture();
    expect(await links.attachMany({ documentId: 'missing', inventoryItemIds: ['item-a', 'item-b'] }))
      .toMatchObject({ ok: false, error: { code: 'DOCUMENT_NOT_FOUND' } });
    expect(sqlite.prepare('SELECT count(*) AS n FROM inventory_document_links').get()).toEqual({ n: 0 });
  });

  it('removes manual links when their document is deleted', async () => {
    const { links, inventory, sqlite } = fixture();
    await links.attach(pair);
    expect(await new SqliteDocumentRepository(sqlite).delete('doc-a')).toMatchObject({ ok: true });
    expect((await inventory.getCard('item-a'))?.documents).toEqual([]);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
  });

  it('adds the link table to an existing database and preserves links on reopening the schema', async () => {
    const { links, inventory, sqlite } = fixture();
    sqlite.exec('DROP TABLE inventory_document_links');
    createSchema(sqlite);
    await links.attach(pair);
    createSchema(sqlite);
    expect((await inventory.getCard('item-a'))?.documents).toMatchObject([{ id: 'doc-a', isManuallyLinked: true }]);
  });
});
