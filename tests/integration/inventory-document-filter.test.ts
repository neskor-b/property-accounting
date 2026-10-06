import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { StartInventoryService } from '../../src/application/use-cases/inventory/start-inventory-service';
import { PostOperation } from '../../src/application/use-cases/operations/post-operation';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteDocumentRepository, SqliteInventoryRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { SqliteInventoryCardWriter } from '../../src/infrastructure/database/sqlite-inventory-card-writer';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { seedConfiguration } from '../support/seed-configuration';
import { operationClock } from '../support/operation-clock';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад');
    INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
    VALUES ('A', 'N-A', 'Майно А', 'шт.', 100), ('B', 'N-B', 'Майно Б', 'шт.', 100),
           ('C', 'N-C', 'Майно В', 'шт.', 100), ('X', 'N-X', 'Стороннє', 'шт.', 100);
    INSERT INTO documents (id, document_type_id, status_id)
    VALUES ('D1', 'demand-invoice', 'drafted'), ('D2', 'demand-invoice', 'drafted'), ('D3', 'demand-invoice', 'drafted');
  `);
  const clock = { createId: randomUUID, now: () => new Date().toISOString(), today: () => '2026-10-05' };
  const inventory = new SqliteInventoryRepository(sqlite, clock);
  const operations = new PostOperation(
    new SqliteOperationRepository(sqlite),
    new SqliteOperationTypeRepository(sqlite),
    new SqliteDocumentTypeRepository(sqlite),
    operationClock,
  );
  async function stock(cardId: string): Promise<void> {
    const holder = { locationId: 'loc-1', personId: null };
    const result = await operations.execute({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-01-01',
      note: null,
      documentId: null,
      source: null,
      destination: holder,
      lines: [{ inventoryItemId: cardId, quantityMilli: 1000, serviceOperationId: null }],
    });
    if (!result.ok) {
      throw new Error(`stock: ${result.error.code}`);
    }
  }
  function operationLine(state: 'DRAFT' | 'POSTED', documentId: string, cardId: string): void {
    const id = randomUUID();
    sqlite
      .prepare(
        `INSERT INTO operations (id, operation_type_id, state, operation_date, document_id, posted_at)
         VALUES (?, 'opening', ?, '2026-10-02', ?, ?)`,
      )
      .run(id, state, documentId, state === 'POSTED' ? '2026-10-02T10:00:00.000Z' : null);
    sqlite
      .prepare(`INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli) VALUES (?, ?, ?, 1000)`)
      .run(randomUUID(), id, cardId);
  }
  function manualLink(documentId: string, cardId: string): void {
    sqlite.prepare('INSERT INTO inventory_document_links (inventory_item_id, document_id) VALUES (?, ?)').run(cardId, documentId);
  }
  const documents = new SqliteDocumentRepository(sqlite, clock);
  return { sqlite, inventory, documents, clock, stock, operationLine, manualLink };
}

const ids = (page: { readonly items: readonly { readonly id: string }[] }) => page.items.map((summary) => summary.id).sort();

describe('inventory document filter', () => {
  it('selects cards linked by a posted operation, a draft operation or by hand', async () => {
    const { inventory, operationLine, manualLink } = fixture();
    operationLine('POSTED', 'D1', 'A');
    operationLine('DRAFT', 'D1', 'B');
    manualLink('D1', 'C');

    expect(ids(await inventory.search({ query: '', documentId: 'D1', state: 'ALL', limit: 200, offset: 0 }))).toEqual(['A', 'B', 'C']);
  });

  it('lists a card once when it is linked twice', async () => {
    const { inventory, operationLine, manualLink } = fixture();
    operationLine('POSTED', 'D2', 'A');
    operationLine('DRAFT', 'D2', 'A');
    manualLink('D2', 'A');

    const page = await inventory.search({ query: '', documentId: 'D2', state: 'ALL', limit: 200, offset: 0 });

    expect(ids(page)).toEqual(['A']);
    expect(page.total).toBe(1);
  });

  it('returns nothing for a document without inventory or an unknown id', async () => {
    const { inventory, manualLink } = fixture();
    manualLink('D1', 'A');

    expect((await inventory.search({ query: '', documentId: 'D3', state: 'ALL', limit: 200, offset: 0 })).total).toBe(0);
    expect((await inventory.search({ query: '', documentId: 'missing', state: 'ALL', limit: 200, offset: 0 })).total).toBe(0);
  });

  it('combines the document filter with a holder filter', async () => {
    const { inventory, stock, manualLink } = fixture();
    await stock('A');
    await stock('B');
    manualLink('D1', 'A');
    manualLink('D1', 'C');

    expect(ids(await inventory.search({ query: '', documentId: 'D1', locationId: 'loc-1', state: 'ALL', limit: 200, offset: 0 }))).toEqual(['A']);
  });

  it('starts service only for cards of the filtered document', async () => {
    const { sqlite, inventory, clock, stock, manualLink } = fixture();
    for (const card of ['A', 'B', 'C', 'X']) {
      await stock(card);
    }
    for (const card of ['A', 'B', 'C']) {
      manualLink('D1', card);
    }
    const start = new StartInventoryService(new SqliteTransactionRunner(sqlite), new SqliteInventoryCardWriter(), inventory, clock);

    const result = await start.execute({
      target: { kind: 'FILTER', filters: { query: '', documentId: 'D1' } },
      servedSince: '2026-06-01',
    });

    expect(result).toEqual({ ok: true, value: { startedIds: ['A', 'B', 'C'], skipped: [] } });
    expect(sqlite.prepare('SELECT inventory_item_id AS id FROM inventory_item_service_starts ORDER BY 1').all()).toEqual([
      { id: 'A' },
      { id: 'B' },
      { id: 'C' },
    ]);
  });
});

describe('documents linked to inventory', () => {
  function linkedFixture() {
    const set = fixture();
    set.operationLine('POSTED', 'D1', 'A');
    set.operationLine('DRAFT', 'D1', 'B');
    set.manualLink('D1', 'C');
    set.operationLine('POSTED', 'D2', 'A');
    set.manualLink('D2', 'A');
    set.sqlite.exec(`UPDATE documents SET number = '12' WHERE id = 'D1'; UPDATE documents SET number = '34' WHERE id = 'D2'`);
    return set;
  }
  const documentIds = (page: { readonly items: readonly { readonly id: string }[] }) => page.items.map((document) => document.id).sort();

  it('lists only documents linked to some inventory', async () => {
    const { documents } = linkedFixture();

    const all = await documents.list({ query: '', linkedToInventory: true, limit: 50, offset: 0 });
    const byNumber = await documents.list({ query: '34', linkedToInventory: true, limit: 50, offset: 0 });

    expect(documentIds(all)).toEqual(['D1', 'D2']);
    expect(documentIds(byNumber)).toEqual(['D2']);
  });

  it('counts distinct linked cards on the document card', async () => {
    const { documents } = linkedFixture();

    expect((await documents.getCard('D1'))?.linkedInventoryCount).toBe(3);
    expect((await documents.getCard('D2'))?.linkedInventoryCount).toBe(1);
    expect((await documents.getCard('D3'))?.linkedInventoryCount).toBe(0);
  });
});
