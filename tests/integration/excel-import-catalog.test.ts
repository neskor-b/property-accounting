import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import {
  readImportCatalog,
  SqliteExcelImportReader,
  SqliteExcelImportWriter,
} from '../../src/infrastructure/database/excel-import/sqlite-excel-import';
import { createInventory } from '../support/create-inventory';
import { createReferences } from '../support/create-references';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

async function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  const references = createReferences(sqlite);
  const created = await references.commands.create({ kind: 'LOCATION', name: 'Склад' });
  if (!created.ok) throw new Error(created.error.code);
  return { sqlite, references, locationId: created.value.id };
}

async function stockCard(
  input: Awaited<ReturnType<typeof fixture>>,
  quantityMilli: number,
): Promise<string> {
  const inventory = createInventory(input.sqlite);
  const card = await inventory.commands.create({
    nomenclatureNumber: 'INV-1',
    inventoryNumber: 'I-000125',
    name: 'Шолом',
    unit: 'шт.',
    unitPriceMinor: 10000,
    bookId: null,
    sheet: null,
    categoryId: null,
    sourceId: null,
    attachedDocumentId: null,
  });
  if (!card.ok) throw new Error(card.error.code);
  const operations = createOperationCommands(createOperationFixture(input.sqlite));
  const posted = await operations.post({
    operationTypeId: 'opening',
    state: 'POSTED',
    operationDate: '2026-08-01',
    note: null,
    basisDocumentIds: [],
    source: null,
    destination: { locationId: input.locationId, personId: null },
    lines: [{ inventoryItemId: card.value.id, quantityMilli, servedSince: null }],
  });
  if (!posted.ok) throw new Error(posted.error.code);
  return card.value.id;
}

describe('readImportCatalog', () => {
  it('reads cards, holders with their storage share and the reference books', async () => {
    const input = await fixture();
    const cardId = await stockCard(input, 4000);

    const catalog = readImportCatalog(input.sqlite);

    expect(catalog.cards).toEqual([
      {
        id: cardId,
        nomenclatureNumber: 'INV-1',
        inventoryNumber: 'I-000125',
        name: 'Шолом',
        unit: 'шт.',
        unitPriceMinor: 10000,
        isActive: true,
        origin: 'REGISTRY',
        firstRow: null,
        sheet: null,
        bookId: null,
        categoryId: null,
        sourceId: null,
      },
    ]);
    expect(catalog.holders).toEqual([
      {
        cardId,
        locationId: input.locationId,
        personId: null,
        quantityMilli: 4000,
        storageQuantityMilli: 4000,
      },
    ]);
    expect(catalog.references.LOCATION).toEqual([
      { id: input.locationId, name: 'Склад', isActive: true },
    ]);
    expect(catalog.references.PERSON).toEqual([]);
  });

  it('reads the attributes an import may fill', async () => {
    const input = await fixture();
    const ids: Record<'book' | 'category' | 'source', string> = {
      book: '',
      category: '',
      source: '',
    };
    for (const [key, kind] of [
      ['book', 'ACCOUNTING_BOOK'],
      ['category', 'INVENTORY_CATEGORY'],
      ['source', 'INVENTORY_SOURCE'],
    ] as const) {
      const created = await input.references.commands.create({ kind, name: `Запис ${key}` });
      if (!created.ok) throw new Error(created.error.code);
      ids[key] = created.value.id;
    }
    const card = await createInventory(input.sqlite).commands.create({
      nomenclatureNumber: 'INV-2',
      inventoryNumber: null,
      name: 'Стіл',
      unit: 'шт.',
      unitPriceMinor: 0,
      bookId: ids.book,
      sheet: '12',
      categoryId: ids.category,
      sourceId: ids.source,
      attachedDocumentId: null,
    });
    if (!card.ok) throw new Error(card.error.code);

    expect(readImportCatalog(input.sqlite).cards[0]).toMatchObject({
      id: card.value.id,
      inventoryNumber: null,
      sheet: '12',
      bookId: ids.book,
      categoryId: ids.category,
      sourceId: ids.source,
    });
  });

  it('counts only the storage share as writable', async () => {
    const input = await fixture();
    const cardId = await stockCard(input, 4000);
    input.sqlite
      .prepare(
        `INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
         VALUES (?, ?, NULL, '2026-01-01', 3000)`,
      )
      .run(cardId, input.locationId);

    const holder = readImportCatalog(input.sqlite).holders[0];

    expect(holder).toMatchObject({ quantityMilli: 7000, storageQuantityMilli: 4000 });
  });

  it('serves the screens through the reader port', async () => {
    const input = await fixture();
    await stockCard(input, 1000);
    const result = new SqliteExcelImportReader(input.sqlite).readCatalog();
    expect(result.ok).toBe(true);
  });
});

describe('SqliteExcelImportWriter', () => {
  it('inserts an active record of each kind in the caller’s transaction and returns its id', async () => {
    const input = await fixture();
    const writer = new SqliteExcelImportWriter(input.references.store);

    const ids = input.sqlite.transaction(() => ({
      person: writer.insertReference(input.sqlite, { field: 'PERSON', name: 'Іваненко' }),
      category: writer.insertReference(input.sqlite, { field: 'CATEGORY', name: 'II' }),
      book: writer.insertReference(input.sqlite, { field: 'BOOK', name: 'Книга №1' }),
      location: writer.insertReference(input.sqlite, { field: 'LOCATION', name: 'Підрозділ А' }),
    }))();

    const catalog = readImportCatalog(input.sqlite);
    expect(catalog.references.PERSON).toEqual([
      { id: ids.person, name: 'Іваненко', isActive: true },
    ]);
    expect(catalog.references.CATEGORY).toEqual([{ id: ids.category, name: 'II', isActive: true }]);
    expect(catalog.references.BOOK).toEqual([{ id: ids.book, name: 'Книга №1', isActive: true }]);
    expect(catalog.references.LOCATION.map((reference) => reference.name)).toEqual([
      'Підрозділ А',
      'Склад',
    ]);
  });
});
