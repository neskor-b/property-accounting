import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { createInventory, searchInventory } from '../support/create-inventory';
import { createDocuments } from '../support/create-documents';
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
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
    VALUES ('A', 'N-A', 'Майно А', 'шт.', 100), ('B', 'N-B', 'Майно Б', 'шт.', 100),
           ('C', 'N-C', 'Майно В', 'шт.', 100), ('X', 'N-X', 'Стороннє', 'шт.', 100);
    INSERT INTO documents (id, document_type_id, status_id)
    VALUES ('D1', 'demand-invoice', 'drafted'), ('D2', 'demand-invoice', 'drafted'), ('D3', 'demand-invoice', 'drafted');
  `);
  const clock = {
    createId: randomUUID,
    now: () => new Date().toISOString(),
    today: () => '2026-10-05',
  };
  const inventory = createInventory(sqlite, clock);
  const operations = createOperationCommands(createOperationFixture(sqlite), operationClock);
  async function stock(cardId: string): Promise<void> {
    const holder = { locationId: 'loc-1', personId: null };
    const result = await operations.post({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-01-01',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: holder,
      lines: [{ inventoryItemId: cardId, quantityMilli: 1000, servedSince: null }],
    });
    if (!result.ok) {
      throw new Error(`stock: ${result.error.code}`);
    }
  }
  function operationLine(state: 'DRAFT' | 'POSTED', documentId: string, cardId: string): void {
    const id = randomUUID();
    sqlite
      .prepare(
        `INSERT INTO operations (id, operation_type_id, state, operation_date, posted_at)
         VALUES (?, 'opening', ?, '2026-10-02', ?)`,
      )
      .run(id, state, state === 'POSTED' ? '2026-10-02T10:00:00.000Z' : null);
    sqlite
      .prepare('INSERT INTO operation_basis_documents (operation_id, document_id) VALUES (?, ?)')
      .run(id, documentId);
    sqlite
      .prepare(
        `INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli) VALUES (?, ?, ?, 1000)`,
      )
      .run(randomUUID(), id, cardId);
  }
  function manualLink(documentId: string, cardId: string): void {
    sqlite
      .prepare(
        'INSERT INTO inventory_document_links (inventory_item_id, document_id) VALUES (?, ?)',
      )
      .run(cardId, documentId);
  }
  const documents = createDocuments(sqlite, clock);
  return { sqlite, inventory, documents, clock, stock, operationLine, manualLink };
}

async function listDocuments(
  documents: ReturnType<typeof createDocuments>,
  query: Parameters<ReturnType<typeof createDocuments>['queries']['list']>[0],
) {
  const result = await documents.queries.list(query);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

async function cardOf(documents: ReturnType<typeof createDocuments>, id: string) {
  const result = await documents.queries.getCard(id);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const ids = (page: { readonly items: readonly { readonly id: string }[] }) =>
  page.items.map((summary) => summary.id).sort();

describe('inventory document filter', () => {
  it('selects cards linked by a posted operation, a draft operation or by hand', async () => {
    const { inventory, operationLine, manualLink } = fixture();
    operationLine('POSTED', 'D1', 'A');
    operationLine('DRAFT', 'D1', 'B');
    manualLink('D1', 'C');

    expect(
      ids(
        await searchInventory(inventory, {
          query: '',
          documentId: 'D1',
          state: 'ALL',
          limit: 200,
          offset: 0,
        }),
      ),
    ).toEqual(['A', 'B', 'C']);
  });

  it('lists a card once when it is linked twice', async () => {
    const { inventory, operationLine, manualLink } = fixture();
    operationLine('POSTED', 'D2', 'A');
    operationLine('DRAFT', 'D2', 'A');
    manualLink('D2', 'A');

    const page = await searchInventory(inventory, {
      query: '',
      documentId: 'D2',
      state: 'ALL',
      limit: 200,
      offset: 0,
    });

    expect(ids(page)).toEqual(['A']);
    expect(page.total).toBe(1);
  });

  it('returns nothing for a document without inventory or an unknown id', async () => {
    const { inventory, manualLink } = fixture();
    manualLink('D1', 'A');

    expect(
      (await searchInventory(inventory, { query: '', documentId: 'D3', state: 'ALL', limit: 200, offset: 0 }))
        .total,
    ).toBe(0);
    expect(
      (
        await searchInventory(inventory, {
          query: '',
          documentId: 'missing',
          state: 'ALL',
          limit: 200,
          offset: 0,
        })
      ).total,
    ).toBe(0);
  });

  it('combines the document filter with a holder filter', async () => {
    const { inventory, stock, manualLink } = fixture();
    await stock('A');
    await stock('B');
    manualLink('D1', 'A');
    manualLink('D1', 'C');

    expect(
      ids(
        await searchInventory(inventory, {
          query: '',
          documentId: 'D1',
          locationId: 'loc-1',
          state: 'ALL',
          limit: 200,
          offset: 0,
        }),
      ),
    ).toEqual(['A']);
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
    set.sqlite.exec(
      `UPDATE documents SET number = '12' WHERE id = 'D1'; UPDATE documents SET number = '34' WHERE id = 'D2'`,
    );
    return set;
  }
  const documentIds = (page: { readonly items: readonly { readonly id: string }[] }) =>
    page.items.map((document) => document.id).sort();

  it('lists only documents linked to some inventory', async () => {
    const { documents } = linkedFixture();

    const all = await listDocuments(documents, { query: '', linkedToInventory: true, limit: 50 });
    const byNumber = await listDocuments(documents, {
      query: '34',
      linkedToInventory: true,
      limit: 50,
    });

    expect(documentIds(all)).toEqual(['D1', 'D2']);
    expect(documentIds(byNumber)).toEqual(['D2']);
  });

  it('counts distinct linked cards on the document card', async () => {
    const { documents } = linkedFixture();

    expect((await cardOf(documents, 'D1'))?.linkedInventoryCount).toBe(3);
    expect((await cardOf(documents, 'D2'))?.linkedInventoryCount).toBe(1);
    expect((await cardOf(documents, 'D3'))?.linkedInventoryCount).toBe(0);
  });
});
