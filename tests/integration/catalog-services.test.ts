import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DocumentTypeQueries } from '../../src/application/document-types/document-type-queries';
import type { DocumentDetails, DocumentInput } from '../../src/domain/documents/documents';
import type { ReferenceQueries } from '../../src/application/references/reference-queries';
import type { ReferenceDto, ReferenceKind } from '../../src/shared/references/contract';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteDocumentTypeReader } from '../../src/infrastructure/database/document-types/sqlite-document-type-reader';
import { createDocuments } from '../support/create-documents';
import { createDocumentTypeCommands } from '../support/document-type-commands';
import type { DocumentsModule } from '../../src/main/modules/documents';
import {
  createInventory,
  inventoryCard,
  inventoryExportRows,
  searchInventory,
  type TestInventory,
} from '../support/create-inventory';
import { createReferences } from '../support/create-references';
import { seedConfiguration } from '../support/seed-configuration';

const databaseContexts: DatabaseContext[] = [];
const databaseDirectories = new Set<string>();

function openTestDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-catalog-'));
  databaseDirectories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  databaseContexts.push(context);
  seedConfiguration(context.sqlite);
  return context;
}

function createInventoryService(context: DatabaseContext): TestInventory {
  return createInventory(context.sqlite);
}

/** The listed records; a storage failure fails the test. */
async function listReferences(
  references: { readonly queries: ReferenceQueries },
  kind: ReferenceKind,
  includeInactive = false,
): Promise<readonly ReferenceDto[]> {
  const listed = await references.queries.list({ kind, includeInactive });
  if (!listed.ok) throw new Error(listed.error.code);
  return listed.value;
}

function createDocumentService(context: DatabaseContext): DocumentsModule {
  return createDocuments(context.sqlite);
}

/** The listed documents; a storage failure fails the test. */
async function listDocuments(
  documents: DocumentsModule,
  query: Parameters<DocumentsModule['queries']['list']>[0],
) {
  const listed = await documents.queries.list(query);
  if (!listed.ok) throw new Error(listed.error.code);
  return listed.value;
}

/** The document card, `null` when unknown; a storage failure fails the test. */
async function cardOf(documents: DocumentsModule, id: string) {
  const card = await documents.queries.getCard(id);
  if (!card.ok) throw new Error(card.error.code);
  return card.value;
}

function createDocumentTypeService(context: DatabaseContext) {
  return createDocumentTypeCommands(context.sqlite);
}

function documentDetails(overrides: Partial<DocumentDetails> = {}): DocumentDetails {
  return {
    documentTypeId: '',
    number: null,
    documentDate: null,
    registerId: null,
    registerEntryNumber: null,
    registeredOn: null,
    note: null,
    ...overrides,
  };
}

function documentInput(overrides: Partial<DocumentInput> = {}): DocumentInput {
  return {
    ...documentDetails(overrides),
    statusId: '',
    isSigned: false,
    ...overrides,
  };
}

function seedInventoryCard(context: DatabaseContext): void {
  context.sqlite.exec(`
    INSERT INTO accounting_books (id, name)
    VALUES
      ('book-7', 'Книга 7'),
      ('book-8', 'Книга 8'),
      ('book-12', 'Книга 12');

    INSERT INTO inventory_items
      (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
    VALUES
      ('inventory-main', '11160641706814400000', 'Office Chair', 'шт.', 12345, 'book-7', '19'),
      ('inventory-prefix', '111606417068144000001', 'Інше майно', 'шт.', 500, 'book-8', '20');

    INSERT INTO locations (id, name)
    VALUES ('location-a', 'Підрозділ А');

    INSERT INTO responsible_people (id, name)
    VALUES
      ('person-a', 'Олена Коваль'),
      ('person-b', 'Іван Петренко');

    INSERT INTO document_types (id, name)
    VALUES ('type-receipt', 'Накладна');

    INSERT INTO statuses (id, name)
    VALUES ('status-posted', 'Проведено');

    INSERT INTO document_type_statuses (document_type_id, status_id, sort_order)
    VALUES ('type-receipt', 'status-posted', 0);

    INSERT INTO documents
      (id, document_type_id, number, document_date, status_id, note, is_signed)
    VALUES
      ('document-a', 'type-receipt', 'R-1', '2026-08-10', 'status-posted', 'Перша партія', 0),
      ('document-b', 'type-receipt', 'R-2', '2026-08-11', 'status-posted', NULL, 1);

    INSERT INTO operations (
      id, operation_type_id, state, operation_date,
      source_location_id, source_person_id,
      destination_location_id, destination_person_id,
      posted_at, created_at, updated_at
    ) VALUES
      (
        'operation-a', 'receipt-external', 'POSTED', '2026-08-10',
        NULL, NULL, 'location-a', 'person-a',
        '2026-08-10T10:00:00.000Z',
        '2026-08-10T10:00:00.000Z', '2026-08-10T10:00:00.000Z'
      ),
      (
        'operation-b', 'receipt-external', 'POSTED', '2026-08-11',
        NULL, NULL, 'location-a', 'person-b',
        '2026-08-11T10:00:00.000Z',
        '2026-08-11T10:00:00.000Z', '2026-08-11T10:00:00.000Z'
      );
    INSERT INTO operation_basis_documents (operation_id, document_id)
    VALUES ('operation-a', 'document-a'), ('operation-b', 'document-b');

    INSERT INTO operation_lines
      (id, operation_id, inventory_item_id, quantity_milli, created_at)
    VALUES
      ('line-a', 'operation-a', 'inventory-main', 2000, '2026-08-10T10:00:00.000Z'),
      ('line-b', 'operation-b', 'inventory-main', 3000, '2026-08-11T10:00:00.000Z');

    INSERT INTO balances
      (inventory_item_id, location_id, responsible_person_id, quantity_milli)
    VALUES
      ('inventory-main', 'location-a', 'person-a', 2000),
      ('inventory-main', 'location-a', 'person-b', 3000);

    UPDATE inventory_items
    SET
      created_at = '2026-08-01T09:00:00.000Z',
      updated_at = '2026-08-01T09:00:00.000Z'
    WHERE id = 'inventory-main';
  `);
}

afterEach(() => {
  for (const context of databaseContexts.splice(0)) {
    context.close();
  }
  for (const directory of databaseDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
  databaseDirectories.clear();
});

describe('inventory catalog service', () => {
  it('filters unassigned stock before pagination and keeps its holder totals separate', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    context.sqlite.exec(`
      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES ('inventory-main', 'location-a', NULL, 7000),
             ('inventory-prefix', 'location-a', NULL, 0);
    `);
    const inventory = createInventoryService(context);
    const request = {
      query: '',
      locationId: 'location-a',
      personId: null,
      limit: 1,
    };
    const page = await searchInventory(inventory, request);
    expect(page.total).toBe(1);
    expect(page.items).toMatchObject([{ id: 'inventory-main', holderQuantityMilli: 7000 }]);
    expect((await searchInventory(inventory, { ...request, offset: 1 })).items).toEqual([]);
    expect((await searchInventory(inventory, { ...request, query: 'Інше' })).total).toBe(0);
    const unassignedEverywhere = await searchInventory(inventory, { query: '', personId: null });
    expect(unassignedEverywhere.items).toMatchObject([
      { id: 'inventory-main', holderQuantityMilli: 7000 },
    ]);
    const allPeople = await searchInventory(inventory, { query: '', locationId: 'location-a' });
    expect(allPeople.items[0].holderQuantityMilli).toBe(12000);
  });

  it('filters by identifiers and ignores the search string beside them', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const byIds = await searchInventory(inventory, { query: '', ids: ['inventory-prefix'] });
    const unknownId = await searchInventory(inventory, { query: '', ids: ['inventory-missing'] });
    const emptyFilter = await searchInventory(inventory, { query: '', ids: [] });

    expect(byIds.items.map(({ id }) => id)).toEqual(['inventory-prefix']);
    expect(byIds.total).toBe(1);
    expect(unknownId.items).toEqual([]);
    expect(emptyFilter.items).toEqual([]);
  });

  it('resolves an archived card by identifier when the state filter is ALL', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    context.sqlite.exec("UPDATE inventory_items SET is_active = 0 WHERE id = 'inventory-main';");
    const inventory = createInventoryService(context);

    const active = await searchInventory(inventory, { query: '', ids: ['inventory-main'] });
    const all = await searchInventory(inventory, {
      query: '',
      ids: ['inventory-main'],
      state: 'ALL',
    });

    expect(active.items).toEqual([]);
    expect(all.items.map(({ id }) => id)).toEqual(['inventory-main']);
  });

  it('searches partial matches in nomenclature number and name case-insensitively', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const name = await searchInventory(inventory, { query: 'office chair' });
    const byFullNumber = await searchInventory(inventory, {
      query: '11160641706814400000',
    });
    const byPartialNumber = await searchInventory(inventory, { query: 'Office' });

    expect(byFullNumber.limit).toBe(50);
    expect(byFullNumber.items.length).toBeGreaterThan(0);
    expect(byFullNumber.items.some(({ id }) => id === 'inventory-main')).toBe(true);
    expect(name.items.map(({ id }) => id)).toEqual(['inventory-main']);
    expect(byPartialNumber.items.length).toBeGreaterThan(0);
    expect(name.items[0]).toMatchObject({
      nomenclatureNumber: '11160641706814400000',
      bookId: 'book-7',
      bookName: 'Книга 7',
      totalQuantityMilli: 5000,
      totalValueMinor: 61725,
    });
  });

  it('finds a card by nomenclature number tail (long number suffix)', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO accounting_books (id, name)
      VALUES ('book-9', 'Книга 9');
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES
        ('inventory-tail-test', '98765432100000000123', 'Тестовий товар', 'шт.', 5000, 'book-9', '30');
    `);
    const inventory = createInventoryService(context);

    const byTail = await searchInventory(inventory, { query: '0000000123' });

    expect(byTail.items.map(({ id }) => id)).toEqual(['inventory-tail-test']);
    expect(byTail.items[0]).toMatchObject({
      nomenclatureNumber: '98765432100000000123',
    });
  });

  it('does not match sheet values in the search query', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const bySheet = await searchInventory(inventory, { query: '19' });

    expect(bySheet.items).toEqual([]);
  });

  it('does not match a search query against the book name: book is not a search field', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const byBookName = await searchInventory(inventory, { query: 'Книга 7' });

    expect(byBookName.items).toEqual([]);
  });

  it('filters by bookId and returns only items in that book', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const book7Items = await searchInventory(inventory, { query: '', bookId: 'book-7' });
    const book8Items = await searchInventory(inventory, { query: '', bookId: 'book-8' });
    const book12Items = await searchInventory(inventory, { query: '', bookId: 'book-12' });

    expect(book7Items.items.map(({ id, bookId }) => ({ id, bookId }))).toEqual([
      { id: 'inventory-main', bookId: 'book-7' },
    ]);
    expect(book8Items.items.map(({ id, bookId }) => ({ id, bookId }))).toEqual([
      { id: 'inventory-prefix', bookId: 'book-8' },
    ]);
    expect(book12Items.items).toEqual([]);
  });

  it('filters by sheet with exact match and does not match partial sheet numbers', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO accounting_books (id, name)
      VALUES ('book-filter-test', 'Книга для тесту');

      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES
        ('inventory-sheet-12', '100001', 'Предмет на аркуші 12', 'шт.', 1000, 'book-filter-test', '12'),
        ('inventory-sheet-120', '100002', 'Предмет на аркуші 120', 'шт.', 2000, 'book-filter-test', '120');
    `);
    const inventory = createInventoryService(context);

    const sheet12 = await searchInventory(inventory, {
      query: '',
      bookId: 'book-filter-test',
      sheet: '12',
    });
    const sheet120 = await searchInventory(inventory, {
      query: '',
      bookId: 'book-filter-test',
      sheet: '120',
    });
    const sheet12CaseInsensitive = await searchInventory(inventory, {
      query: '',
      bookId: 'book-filter-test',
      sheet: '12',
    });

    expect(sheet12.items.map(({ id, sheet }) => ({ id, sheet }))).toEqual([
      { id: 'inventory-sheet-12', sheet: '12' },
    ]);
    expect(sheet120.items.map(({ id, sheet }) => ({ id, sheet }))).toEqual([
      { id: 'inventory-sheet-120', sheet: '120' },
    ]);
    expect(sheet12CaseInsensitive.items.map(({ id }) => id)).toEqual(['inventory-sheet-12']);
  });

  it('ignores sheet filter when bookId is not provided and searches all books', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO accounting_books (id, name)
      VALUES
        ('book-ignore-1', 'Книга 1'),
        ('book-ignore-2', 'Книга 2');

      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES
        ('inventory-ignore-1', '200001', 'Предмет 1', 'шт.', 1000, 'book-ignore-1', '10'),
        ('inventory-ignore-2', '200002', 'Предмет 2', 'шт.', 2000, 'book-ignore-2', '10'),
        ('inventory-ignore-3', '200003', 'Предмет 3', 'шт.', 3000, 'book-ignore-1', '20');
    `);
    const inventory = createInventoryService(context);

    // Search with sheet='10' but no bookId: normalizeInventorySearch should drop the sheet filter
    // and we should get all items that match the query (which is empty)
    const sheetWithoutBook = await searchInventory(inventory, { query: '', sheet: '10' });
    const bookAndSheet = await searchInventory(inventory, {
      query: '',
      bookId: 'book-ignore-1',
      sheet: '10',
    });

    // Without bookId, sheet is ignored, so we should get items from sheet 10 and sheet 20
    expect(sheetWithoutBook.total).toBe(3);
    expect(sheetWithoutBook.items.map(({ id }) => id).sort()).toEqual([
      'inventory-ignore-1',
      'inventory-ignore-2',
      'inventory-ignore-3',
    ]);

    // With bookId and sheet, we should get only the matching item
    expect(bookAndSheet.total).toBe(1);
    expect(bookAndSheet.items.map(({ id }) => id)).toEqual(['inventory-ignore-1']);
  });

  it('excludes an item with a zero balance from both the location filter and the person filter', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES
        ('inventory-zero', '300001', 'Предмет без залишку', 'шт.', 1000, NULL, NULL);

      INSERT INTO locations (id, name)
      VALUES ('location-zero', 'Порожній підрозділ');

      INSERT INTO responsible_people (id, name)
      VALUES ('person-zero', 'Нульова особа');

      INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES ('inventory-zero', 'location-zero', 'person-zero', 0);
    `);
    const inventory = createInventoryService(context);

    const byLocation = await searchInventory(inventory, { query: '', locationId: 'location-zero' });
    const byPerson = await searchInventory(inventory, { query: '', personId: 'person-zero' });

    expect(byLocation.items).toEqual([]);
    expect(byPerson.items).toEqual([]);
  });

  it('filters by location without truncating the item total across other locations (decision 35 trap)', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES
        ('inventory-two-locations', '300002', 'Предмет у двох місцях', 'шт.', 1000, NULL, NULL);

      INSERT INTO locations (id, name)
      VALUES
        ('location-x', 'Склад X'),
        ('location-y', 'Склад Y');

      INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES
        ('inventory-two-locations', 'location-x', NULL, 5000),
        ('inventory-two-locations', 'location-y', NULL, 3000);
    `);
    const inventory = createInventoryService(context);

    const byLocationX = await searchInventory(inventory, { query: '', locationId: 'location-x' });

    expect(byLocationX.items).toHaveLength(1);
    expect(byLocationX.items[0]).toMatchObject({
      id: 'inventory-two-locations',
      totalQuantityMilli: 8000,
      holderQuantityMilli: 5000,
      holderValueMinor: 5000,
    });
  });

  it('leaves holder totals null when no holder filter is applied', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES
        ('inventory-no-holder-filter', '300004', 'Предмет без фільтра тримача', 'шт.', 1000, NULL, NULL);

      INSERT INTO locations (id, name)
      VALUES ('location-no-filter', 'Склад без фільтра');

      INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES ('inventory-no-holder-filter', 'location-no-filter', NULL, 4000);
    `);
    const inventory = createInventoryService(context);

    const unfiltered = await searchInventory(inventory, {
      query: '',
      ids: ['inventory-no-holder-filter'],
    });

    expect(unfiltered.items[0]).toMatchObject({
      totalQuantityMilli: 4000,
      holderQuantityMilli: null,
      holderValueMinor: null,
    });
  });

  it("splits the holder's value under a filter the same way the card does (no ±1 kopiyka drift)", async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('fractional-item-search', 'fractional-item-search', 'Дробове майно', 'шт.', 1);
      INSERT INTO locations (id, name)
      VALUES ('fractional-search-a', 'Склад А'), ('fractional-search-b', 'Склад Б');
      INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES
        ('fractional-item-search', 'fractional-search-b', NULL, 500),
        ('fractional-item-search', 'fractional-search-a', NULL, 500);
    `);
    const inventory = createInventoryService(context);

    const card = await inventoryCard(inventory, 'fractional-item-search');
    const byLocationA = await searchInventory(inventory, {
      query: '',
      locationId: 'fractional-search-a',
    });

    const cardShareForLocationA = card?.holderDistribution.find(
      (holder) => holder.locationId === 'fractional-search-a',
    )?.valueMinor;

    expect(cardShareForLocationA).toBeDefined();
    expect(byLocationA.items[0]?.holderValueMinor).toBe(cardShareForLocationA);
  });

  it('matches location and person on the same balances row, not independently across rows', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES
        ('inventory-holder-pair', '300003', 'Предмет із двома тримачами', 'шт.', 1000, NULL, NULL);

      INSERT INTO locations (id, name)
      VALUES
        ('location-holder-a', 'Склад А'),
        ('location-holder-b', 'Склад Б');

      INSERT INTO responsible_people (id, name)
      VALUES
        ('person-holder-x', 'Особа X'),
        ('person-holder-y', 'Особа Y');

      INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES
        ('inventory-holder-pair', 'location-holder-b', 'person-holder-x', 4000),
        ('inventory-holder-pair', 'location-holder-a', 'person-holder-y', 6000);
    `);
    const inventory = createInventoryService(context);

    const mismatchedPair = await searchInventory(inventory, {
      query: '',
      locationId: 'location-holder-a',
      personId: 'person-holder-x',
    });
    const matchingPair = await searchInventory(inventory, {
      query: '',
      locationId: 'location-holder-a',
      personId: 'person-holder-y',
    });

    expect(mismatchedPair.items).toEqual([]);
    expect(matchingPair.items.map(({ id }) => id)).toEqual(['inventory-holder-pair']);
    expect(matchingPair.items[0]).toMatchObject({
      holderQuantityMilli: 6000,
      holderValueMinor: 6000,
    });
  });

  it('returns holder distribution, operation history, and linked documents on the inventory card', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const card = await inventoryCard(inventory, 'inventory-main');

    expect(card).toMatchObject({
      id: 'inventory-main',
      totalQuantityMilli: 5000,
      totalValueMinor: 61725,
    });
    expect(card?.holderDistribution).toEqual([
      {
        locationId: 'location-a',
        locationName: 'Підрозділ А',
        personId: 'person-b',
        personName: 'Іван Петренко',
        servedSince: null,
        serviceText: 'на зберіганні',
        servicePeriodText: null,
        quantityMilli: 3000,
        valueMinor: 37035,
      },
      {
        locationId: 'location-a',
        locationName: 'Підрозділ А',
        personId: 'person-a',
        personName: 'Олена Коваль',
        servedSince: null,
        serviceText: 'на зберіганні',
        servicePeriodText: null,
        quantityMilli: 2000,
        valueMinor: 24690,
      },
    ]);
    expect(card?.operationHistory).toEqual([
      expect.objectContaining({
        id: 'operation-b',
        operationTypeId: 'receipt-external',
        operationTypeName: 'Надходження ззовні',
        operationDate: '2026-08-11',
        quantityMilli: 3000,
        basisDocuments: [expect.objectContaining({ documentId: 'document-b' })],
        editedAt: null,
      }),
      expect.objectContaining({
        id: 'operation-a',
        operationTypeId: 'receipt-external',
        operationTypeName: 'Надходження ззовні',
        operationDate: '2026-08-10',
        quantityMilli: 2000,
        basisDocuments: [expect.objectContaining({ documentId: 'document-a' })],
        editedAt: null,
      }),
    ]);
    expect(card?.documents.map(({ number }) => number)).toEqual(['R-2', 'R-1']);
  });

  it('allocates a fractional card total exactly across holders', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('fractional-item', 'fractional-item', 'Дробове майно', 'шт.', 1);
      INSERT INTO locations (id, name)
      VALUES ('fractional-location-a', 'Склад А'), ('fractional-location-b', 'Склад Б');
      INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES
        ('fractional-item', 'fractional-location-b', NULL, 500),
        ('fractional-item', 'fractional-location-a', NULL, 500);
    `);
    const inventory = createInventoryService(context);

    const card = await inventoryCard(inventory, 'fractional-item');

    expect(card?.totalValueMinor).toBe(1);
    expect(card?.holderDistribution.map((holder) => holder.valueMinor)).toEqual([1, 0]);
    expect(card?.holderDistribution.reduce((sum, holder) => sum + holder.valueMinor, 0)).toBe(1);
  });

  it('includes holder route and basis document context in inventory operation history', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);

    const card = await inventoryCard(createInventoryService(context), 'inventory-main');

    expect(card?.operationHistory[0]).toMatchObject({
      id: 'operation-b',
      primitive: 'INCOMING',
      basisDocuments: [
        expect.objectContaining({
          documentId: 'document-b',
          number: 'R-2',
          documentTypeName: 'Накладна',
        }),
      ],
      sourceLocationName: null,
      sourcePersonName: null,
      destinationLocationName: 'Підрозділ А',
      destinationPersonName: 'Іван Петренко',
    });
  });

  it('orders inventory operation history by operation date, not by entry time', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    context.sqlite.exec(`
      INSERT INTO operations (
        id, operation_type_id, state, operation_date,
        source_location_id, source_person_id,
        destination_location_id, destination_person_id,
        posted_at, created_at, updated_at
      ) VALUES (
        'operation-backdated', 'receipt-external', 'POSTED', '2026-08-09',
        NULL, NULL, 'location-a', 'person-a',
        '2026-08-12T10:00:00.000Z',
        '2026-08-12T10:00:00.000Z', '2026-08-12T10:00:00.000Z'
      );
      INSERT INTO operation_lines
        (id, operation_id, inventory_item_id, quantity_milli, created_at)
      VALUES
        ('line-backdated', 'operation-backdated', 'inventory-main', 1000, '2026-08-12T10:00:00.000Z');
    `);

    const card = await inventoryCard(createInventoryService(context), 'inventory-main');

    expect(card?.operationHistory.map(({ id }) => id)).toEqual([
      'operation-b',
      'operation-a',
      'operation-backdated',
    ]);
  });

  it('includes signature state and linked operation count in inventory documents', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);

    const card = await inventoryCard(createInventoryService(context), 'inventory-main');

    expect(card?.documents[0]).toMatchObject({
      id: 'document-b',
      isSigned: true,
      operationCount: 1,
    });
    expect(card?.documents[1]).toMatchObject({
      id: 'document-a',
      isSigned: false,
      operationCount: 1,
    });
  });

  it('lists a linked document once when several operations use it', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    context.sqlite.exec(`
      INSERT INTO operations (
        id, operation_type_id, state, operation_date,
        destination_location_id, destination_person_id,
        posted_at, created_at, updated_at
      ) VALUES (
        'operation-c', 'receipt-external', 'POSTED', '2026-08-12',
        'location-a', 'person-a',
        '2026-08-12T10:00:00.000Z',
        '2026-08-12T10:00:00.000Z', '2026-08-12T10:00:00.000Z'
      );
      INSERT INTO operation_basis_documents (operation_id, document_id)
      VALUES ('operation-c', 'document-a');
      INSERT INTO operation_lines
        (id, operation_id, inventory_item_id, quantity_milli, created_at)
      VALUES (
        'line-c', 'operation-c', 'inventory-main', 1000,
        '2026-08-12T10:00:00.000Z'
      );
    `);

    const card = await inventoryCard(createInventoryService(context), 'inventory-main');

    expect(
      card?.documents.map(({ number, operationCount }) => ({ number, operationCount })),
    ).toEqual([
      { number: 'R-1', operationCount: 2 },
      { number: 'R-2', operationCount: 1 },
    ]);
  });

  it('updates all editable details without changing accounting history or relationships', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);
    const before = await inventoryCard(inventory, 'inventory-main');
    const operationCountBefore = context.sqlite
      .prepare('SELECT COUNT(*) AS count FROM operations')
      .get();

    const updated = await inventory.commands.update({
      id: 'inventory-main',
      request: {
        nomenclatureNumber: ' 0000000000000000000000000000042 ',
        inventoryNumber: null,
        name: ' Офісне крісло ',
        unit: ' од. ',
        unitPriceMinor: 20000,
        bookId: 'book-12',
        sheet: '34',
        categoryId: null,
        sourceId: null,
      },
    });
    const after = await inventoryCard(inventory, 'inventory-main');

    expect(updated).toMatchObject({
      ok: true,
      value: {
        id: 'inventory-main',
        nomenclatureNumber: '0000000000000000000000000000042',
        name: 'Офісне крісло',
        unit: 'од.',
        unitPriceMinor: 20000,
        bookId: 'book-12',
        bookName: 'Книга 12',
        sheet: '34',
        totalQuantityMilli: 5000,
        totalValueMinor: 100000,
        createdAt: '2026-08-01T09:00:00.000Z',
      },
    });
    expect(after).toMatchObject({
      id: before?.id,
      createdAt: before?.createdAt,
      isActive: before?.isActive,
      totalQuantityMilli: before?.totalQuantityMilli,
      totalValueMinor: 100000,
      holderDistribution: before?.holderDistribution.map((holder) => ({
        locationId: holder.locationId,
        locationName: holder.locationName,
        personId: holder.personId,
        personName: holder.personName,
        quantityMilli: holder.quantityMilli,
      })),
      operationHistory: before?.operationHistory,
      documents: before?.documents,
    });
    expect(after?.holderDistribution.map((holder) => holder.valueMinor)).toEqual([60000, 40000]);
    expect(after?.updatedAt).not.toBe(before?.updatedAt);
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual(
      operationCountBefore,
    );
  });

  it.each([
    ['empty nomenclature number', { nomenclatureNumber: '  ' }, 'NOMENCLATURE_NUMBER_REQUIRED'],
    ['empty name', { name: '  ' }, 'INVENTORY_NAME_REQUIRED'],
    ['empty unit', { unit: '  ' }, 'INVENTORY_UNIT_REQUIRED'],
    ['negative price', { unitPriceMinor: -1 }, 'INVENTORY_PRICE_INVALID'],
    ['fractional price', { unitPriceMinor: 1.5 }, 'INVENTORY_PRICE_INVALID'],
    ['unsafe price', { unitPriceMinor: Number.MAX_SAFE_INTEGER + 1 }, 'INVENTORY_PRICE_INVALID'],
  ])('rejects %s without partially updating persisted details', async (_, override, errorCode) => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);
    const before = await inventoryCard(inventory, 'inventory-main');

    const result = await inventory.commands.update({
      id: 'inventory-main',
      request: {
        nomenclatureNumber: 'changed-number',
        inventoryNumber: null,
        name: 'Changed name',
        unit: 'компл.',
        unitPriceMinor: 999,
        bookId: 'book-12',
        sheet: 'changed-sheet',
        ...override,
        categoryId: null,
        sourceId: null,
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: errorCode } });
    expect(await inventoryCard(inventory, 'inventory-main')).toEqual(before);
  });

  it('rejects another active number but permits retaining the card own number', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);
    const before = await inventoryCard(inventory, 'inventory-main');

    const conflict = await inventory.commands.update({
      id: 'inventory-main',
      request: {
        nomenclatureNumber: '111606417068144000001',
        inventoryNumber: null,
        name: 'Змінена назва',
        unit: 'компл.',
        unitPriceMinor: 1,
        bookId: null,
        sheet: null,
        categoryId: null,
        sourceId: null,
      },
    });
    expect(conflict).toMatchObject({
      ok: false,
      error: { code: 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS' },
    });
    expect(await inventoryCard(inventory, 'inventory-main')).toEqual(before);
    const retained = await inventory.commands.update({
      id: 'inventory-main',
      request: {
        nomenclatureNumber: '11160641706814400000',
        inventoryNumber: null,
        name: 'Оновлена назва',
        unit: 'шт.',
        unitPriceMinor: 12345,
        bookId: 'book-7',
        sheet: '19',
        categoryId: null,
        sourceId: null,
      },
    });
    expect(retained).toMatchObject({
      ok: true,
      value: { id: 'inventory-main', nomenclatureNumber: '11160641706814400000' },
    });
    expect(await inventoryCard(inventory, 'inventory-main')).toMatchObject({
      id: before?.id,
      nomenclatureNumber: before?.nomenclatureNumber,
      name: 'Оновлена назва',
      unit: before?.unit,
      unitPriceMinor: before?.unitPriceMinor,
      bookId: before?.bookId,
      bookName: before?.bookName,
      sheet: before?.sheet,
      createdAt: before?.createdAt,
      isActive: before?.isActive,
      totalQuantityMilli: before?.totalQuantityMilli,
      totalValueMinor: before?.totalValueMinor,
      holderDistribution: before?.holderDistribution,
      operationHistory: before?.operationHistory,
      documents: before?.documents,
    });
  });

  it('bounds pages and rejects reusing a globally unique archived number', async () => {
    const context = openTestDatabase();
    const inventory = createInventoryService(context);
    const created = await inventory.commands.create({
      nomenclatureNumber: '00000000000000123',
      inventoryNumber: null,
      name: 'Ноутбук',
      unit: 'шт.',
      unitPriceMinor: 250050,
      bookId: null,
      sheet: '2',
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    if (!created.ok) {
      throw new Error(`Inventory fixture failed: ${created.error.code}`);
    }

    const updated = await inventory.commands.update({
      id: created.value.id,
      request: {
        nomenclatureNumber: '00000000000000123',
        inventoryNumber: null,
        name: 'Ноутбук службовий',
        unit: 'шт.',
        unitPriceMinor: 250050,
        bookId: null,
        sheet: '25',
        categoryId: null,
        sourceId: null,
      },
    });
    const duplicate = await inventory.commands.create({
      nomenclatureNumber: '00000000000000123',
      inventoryNumber: null,
      name: 'Дублікат',
      unit: 'шт.',
      unitPriceMinor: 250050,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    const archived = await inventory.commands.archive({ id: created.value.id });
    const reused = await inventory.commands.create({
      nomenclatureNumber: '00000000000000123',
      inventoryNumber: null,
      name: 'Нова картка',
      unit: 'компл.',
      unitPriceMinor: 250051,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    const page = await searchInventory(inventory, { query: '', limit: 500 });
    const nonFinitePage = await searchInventory(inventory, {
      query: '',
      limit: Number.NaN,
      offset: Number.POSITIVE_INFINITY,
    });

    expect(updated).toMatchObject({
      ok: true,
      value: {
        nomenclatureNumber: '00000000000000123',
        unit: 'шт.',
        unitPriceMinor: 250050,
        bookId: null,
        sheet: '25',
      },
    });
    expect(duplicate).toMatchObject({
      ok: false,
      error: { code: 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS' },
    });
    expect(archived).toEqual({ ok: true, value: undefined });
    expect(reused).toMatchObject({
      ok: false,
      error: { code: 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS' },
    });
    expect(page.limit).toBe(200);
    expect(nonFinitePage).toMatchObject({ limit: 50, offset: 0 });
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
      count: 0,
    });
  });

  it('archives a card whose balance is zero', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const before = await inventoryCard(inventory, 'inventory-prefix');
    expect(before?.totalQuantityMilli).toBe(0);
    expect(before?.isActive).toBe(true);

    const archived = await inventory.commands.archive({ id: 'inventory-prefix' });

    expect(archived).toEqual({ ok: true, value: undefined });
    const after = await inventoryCard(inventory, 'inventory-prefix');
    expect(after?.isActive).toBe(false);
  });

  it('rejects archiving a card with a nonzero balance and leaves it active', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    // 'inventory-main' carries real balances rows seeded above (2000 + 3000 milli
    // across two holders) — a genuine nonzero balance, not a stubbed one.
    const before = await inventoryCard(inventory, 'inventory-main');
    expect(before?.totalQuantityMilli).toBe(5000);
    expect(before?.isActive).toBe(true);

    const archived = await inventory.commands.archive({ id: 'inventory-main' });

    expect(archived).toMatchObject({
      ok: false,
      error: { code: 'INVENTORY_ARCHIVE_NONZERO_BALANCE' },
    });
    const after = await inventoryCard(inventory, 'inventory-main');
    expect(after?.isActive).toBe(true);
  });

  it('creates a card with a live book and reads the book name back on the card', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const inventory = createInventoryService(context);
    const book = await references.commands.create({
      kind: 'ACCOUNTING_BOOK',
      name: 'Книга обліку №1',
    });
    if (!book.ok) throw new Error('Book fixture could not be created');

    const created = await inventory.commands.create({
      nomenclatureNumber: '20001',
      inventoryNumber: null,
      name: 'Стілець',
      unit: 'шт.',
      unitPriceMinor: 5000,
      bookId: book.value.id,
      sheet: '3',
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    if (!created.ok) {
      throw new Error(`Inventory creation failed: ${created.error.code}`);
    }
    const card = await inventoryCard(inventory, created.value.id);

    expect(created.value).toMatchObject({
      bookId: book.value.id,
      bookName: 'Книга обліку №1',
    });
    expect(card).toMatchObject({
      bookId: book.value.id,
      bookName: 'Книга обліку №1',
    });
  });

  it('creates a card without a book and reads both fields back as null', async () => {
    const context = openTestDatabase();
    const inventory = createInventoryService(context);

    const created = await inventory.commands.create({
      nomenclatureNumber: '20002',
      inventoryNumber: null,
      name: 'Стіл',
      unit: 'шт.',
      unitPriceMinor: 5000,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });

    expect(created).toMatchObject({
      ok: true,
      value: { bookId: null, bookName: null },
    });
  });

  it('rejects creating a card with an unknown book and writes nothing', async () => {
    const context = openTestDatabase();
    const inventory = createInventoryService(context);

    const result = await inventory.commands.create({
      nomenclatureNumber: '20003',
      inventoryNumber: null,
      name: 'Тумба',
      unit: 'шт.',
      unitPriceMinor: 5000,
      bookId: 'no-such-book',
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        recordType: 'ACCOUNTING_BOOK',
        recordId: 'no-such-book',
      },
    });
    expect(
      context.sqlite
        .prepare('SELECT COUNT(*) AS count FROM inventory_items WHERE nomenclature_number = ?')
        .get('20003'),
    ).toEqual({ count: 0 });
  });

  it('rejects creating a card with a deactivated book', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const inventory = createInventoryService(context);
    const book = await references.commands.create({
      kind: 'ACCOUNTING_BOOK',
      name: 'Списана книга',
    });
    if (!book.ok) throw new Error('Book fixture could not be created');
    await references.commands.deactivate({ kind: 'ACCOUNTING_BOOK', id: book.value.id });

    const result = await inventory.commands.create({
      nomenclatureNumber: '20004',
      inventoryNumber: null,
      name: 'Сейф',
      unit: 'шт.',
      unitPriceMinor: 5000,
      bookId: book.value.id,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'REFERENCE_INACTIVE',
        message: 'Книгу обліку деактивовано',
        referenceType: 'ACCOUNTING_BOOK',
        referenceId: book.value.id,
      },
    });
  });

  it('updates another field on a card whose stored book was later deactivated, keeping the book in place', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const inventory = createInventoryService(context);
    const book = await references.commands.create({
      kind: 'ACCOUNTING_BOOK',
      name: 'Книга, що застаріє',
    });
    if (!book.ok) throw new Error('Book fixture could not be created');
    const created = await inventory.commands.create({
      nomenclatureNumber: '20005',
      inventoryNumber: null,
      name: 'Полиця',
      unit: 'шт.',
      unitPriceMinor: 4000,
      bookId: book.value.id,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    if (!created.ok) {
      throw new Error(`Inventory creation failed: ${created.error.code}`);
    }
    await references.commands.deactivate({ kind: 'ACCOUNTING_BOOK', id: book.value.id });

    const updated = await inventory.commands.update({
      id: created.value.id,
      request: {
        nomenclatureNumber: '20005',
        inventoryNumber: null,
        name: 'Полиця металева',
        unit: 'шт.',
        unitPriceMinor: 4500,
        bookId: book.value.id,
        sheet: '5',
        categoryId: null,
        sourceId: null,
      },
    });

    expect(updated).toMatchObject({
      ok: true,
      value: {
        name: 'Полиця металева',
        bookId: book.value.id,
        bookName: 'Книга, що застаріє',
        sheet: '5',
      },
    });
  });

  it('rejects switching to a different deactivated book', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const inventory = createInventoryService(context);
    const originalBook = await references.commands.create({
      kind: 'ACCOUNTING_BOOK',
      name: 'Початкова книга',
    });
    const otherBook = await references.commands.create({
      kind: 'ACCOUNTING_BOOK',
      name: 'Інша книга',
    });
    if (!originalBook.ok || !otherBook.ok) {
      throw new Error('Book fixtures could not be created');
    }
    await references.commands.deactivate({ kind: 'ACCOUNTING_BOOK', id: otherBook.value.id });
    const created = await inventory.commands.create({
      nomenclatureNumber: '20006',
      inventoryNumber: null,
      name: 'Стелаж',
      unit: 'шт.',
      unitPriceMinor: 3000,
      bookId: originalBook.value.id,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    if (!created.ok) {
      throw new Error(`Inventory creation failed: ${created.error.code}`);
    }

    const result = await inventory.commands.update({
      id: created.value.id,
      request: {
        nomenclatureNumber: '20006',
        inventoryNumber: null,
        name: 'Стелаж',
        unit: 'шт.',
        unitPriceMinor: 3000,
        bookId: otherBook.value.id,
        sheet: null,
        categoryId: null,
        sourceId: null,
      },
    });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'REFERENCE_INACTIVE',
        message: 'Книгу обліку деактивовано',
        referenceType: 'ACCOUNTING_BOOK',
        referenceId: otherBook.value.id,
      },
    });
    const card = await inventoryCard(inventory, created.value.id);
    expect(card).toMatchObject({ bookId: originalBook.value.id });
  });

  it('lists the whole filtered selection for export, unpaginated', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES
        ('export-a', '400001', 'Стілець', 'шт.', 1000, NULL, NULL),
        ('export-b', '400002', 'Стіл', 'шт.', 1000, NULL, NULL);

      INSERT INTO locations (id, name) VALUES ('export-location', 'Склад');

      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES
        ('export-a', 'export-location', NULL, 2000),
        ('export-b', 'export-location', NULL, 3000);
    `);
    const inventory = createInventoryService(context);

    const rows = await inventoryExportRows(inventory, { query: '' });

    expect(rows.map((row) => row.nomenclatureNumber)).toEqual(['400001', '400002']);
    expect(rows.every((row) => row.holderQuantityMilli === null)).toBe(true);
    expect(rows[0]?.holders).toEqual([
      expect.objectContaining({ locationId: 'export-location', quantityMilli: 2000 }),
    ]);
  });

  it('narrows export rows to the applied holder filter the same way search does', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('export-holder', '400003', 'Шафа', 'шт.', 1000);

      INSERT INTO locations (id, name)
      VALUES ('export-holder-a', 'Склад А'), ('export-holder-b', 'Склад Б');

      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES
        ('export-holder', 'export-holder-a', NULL, 4000),
        ('export-holder', 'export-holder-b', NULL, 6000);
    `);
    const inventory = createInventoryService(context);

    const rows = await inventoryExportRows(inventory, { query: '', locationId: 'export-holder-a' });

    expect(rows[0]).toMatchObject({
      holderQuantityMilli: 4000,
      holderValueMinor: 4000,
    });
    // `holders` stays the full distribution — the use case, not the repository, narrows it
    // for `HOLDER` scope (14b plan note 1).
    expect(rows[0]?.holders).toHaveLength(2);
  });

  it('excludes an item outside the filter from the export selection', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor, book_id, sheet)
      VALUES ('export-excluded', '400004', 'Принтер', 'шт.', 1000, NULL, NULL);
    `);
    const inventory = createInventoryService(context);

    const rows = await inventoryExportRows(inventory, { query: 'не знайдеться' });

    expect(rows).toEqual([]);
  });
});

describe('reference catalog service', () => {
  it('keeps multiple responsible people independently assigned at one location', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const inventory = createInventoryService(context);
    const location = await references.commands.create({ kind: 'LOCATION', name: 'Підрозділ А' });
    const firstPerson = await references.commands.create({
      kind: 'RESPONSIBLE_PERSON',
      name: 'Олена Коваль',
    });
    const secondPerson = await references.commands.create({
      kind: 'RESPONSIBLE_PERSON',
      name: 'Іван Петренко',
    });
    const inventoryItem = await inventory.commands.create({
      nomenclatureNumber: '10001',
      inventoryNumber: null,
      name: 'Стіл',
      unit: 'шт.',
      unitPriceMinor: 10000,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    if (!location.ok || !firstPerson.ok || !secondPerson.ok || !inventoryItem.ok) {
      throw new Error('Reference fixture could not be created');
    }

    context.sqlite
      .prepare(
        `INSERT INTO balances
          (inventory_item_id, location_id, responsible_person_id, quantity_milli)
         VALUES (?, ?, ?, ?), (?, ?, ?, ?)`,
      )
      .run(
        inventoryItem.value.id,
        location.value.id,
        firstPerson.value.id,
        2000,
        inventoryItem.value.id,
        location.value.id,
        secondPerson.value.id,
        3000,
      );

    const card = await inventoryCard(inventory, inventoryItem.value.id);
    expect(card?.holderDistribution).toEqual([
      {
        locationId: location.value.id,
        locationName: 'Підрозділ А',
        personId: secondPerson.value.id,
        personName: 'Іван Петренко',
        servedSince: null,
        serviceText: 'на зберіганні',
        servicePeriodText: null,
        quantityMilli: 3000,
        valueMinor: 30000,
      },
      {
        locationId: location.value.id,
        locationName: 'Підрозділ А',
        personId: firstPerson.value.id,
        personName: 'Олена Коваль',
        servedSince: null,
        serviceText: 'на зберіганні',
        servicePeriodText: null,
        quantityMilli: 2000,
        valueMinor: 20000,
      },
    ]);
  });

  it('rejects an unsafe aggregate quantity even when zero price hides product overflow', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items
        (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('inventory-overflow', 'overflow', 'Переповнення', 'шт.', 0);
    `);
    const insertLocation = context.sqlite.prepare('INSERT INTO locations (id, name) VALUES (?, ?)');
    const insertBalance = context.sqlite.prepare(
      `INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
       VALUES ('inventory-overflow', ?, NULL, ?)`,
    );
    context.sqlite.transaction(() => {
      for (let index = 0; index < 1_026; index += 1) {
        const locationId = `location-overflow-${index}`;
        insertLocation.run(locationId, `Location ${index}`);
        insertBalance.run(locationId, Number.MAX_SAFE_INTEGER);
      }
    })();
    const inventory = createInventoryService(context);

    expect(await inventory.queries.search({ query: 'overflow' })).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_VALUE_OVERFLOW' },
    });
    expect(await inventory.queries.getCard('inventory-overflow')).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_VALUE_OVERFLOW' },
    });
  });

  it('renames and deactivates used references while retaining their rows and relations', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const inventory = createInventoryService(context);
    const location = await references.commands.create({ kind: 'LOCATION', name: 'Склад' });
    const person = await references.commands.create({
      kind: 'RESPONSIBLE_PERSON',
      name: 'Марія Бондар',
    });
    const documentType = await documentTypes.create({
      name: 'Накладна',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'В роботі' });
    const inventoryItem = await inventory.commands.create({
      nomenclatureNumber: '10002',
      inventoryNumber: null,
      name: 'Шафа',
      unit: 'шт.',
      unitPriceMinor: 20000,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    if (!location.ok || !person.ok || !documentType.ok || !status.ok || !inventoryItem.ok) {
      throw new Error('Used reference fixture could not be created');
    }
    const configured = await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    if (!configured.ok) {
      throw new Error('Status configuration fixture could not be created');
    }
    context.sqlite
      .prepare(
        `INSERT INTO balances
          (inventory_item_id, location_id, responsible_person_id, quantity_milli)
         VALUES (?, ?, ?, ?)`,
      )
      .run(inventoryItem.value.id, location.value.id, person.value.id, 1000);
    context.sqlite
      .prepare(
        `INSERT INTO documents
          (id, document_type_id, number, document_date, status_id)
         VALUES ('used-document', ?, 'N-1', '2026-08-13', ?)`,
      )
      .run(documentType.value.id, status.value.id);

    const renamed = await references.commands.update({
      kind: 'RESPONSIBLE_PERSON',
      id: person.value.id,
      name: 'Марія Бондаренко',
    });
    const documentTypeDeactivated = await documentTypes.deactivate({
      documentTypeId: documentType.value.id,
    });
    const results = await Promise.all([
      references.commands.deactivate({ kind: 'LOCATION', id: location.value.id }),
      references.commands.deactivate({ kind: 'RESPONSIBLE_PERSON', id: person.value.id }),
      references.commands.deactivate({ kind: 'STATUS', id: status.value.id }),
    ]);
    const allPeople = await listReferences(references, 'RESPONSIBLE_PERSON', true);

    expect(renamed).toMatchObject({
      ok: true,
      value: { name: 'Марія Бондаренко' },
    });
    expect(documentTypeDeactivated).toMatchObject({
      ok: true,
      value: { isActive: false },
    });
    expect(results).toEqual([
      { ok: true, value: undefined },
      { ok: true, value: undefined },
      { ok: true, value: undefined },
    ]);
    expect(allPeople).toEqual([
      expect.objectContaining({ name: 'Марія Бондаренко', isActive: false }),
    ]);
    expect(
      context.sqlite
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM locations WHERE id = ?) AS locations,
             (SELECT COUNT(*) FROM responsible_people WHERE id = ?) AS people,
             (SELECT COUNT(*) FROM document_types WHERE id = ?) AS documentTypes,
             (SELECT COUNT(*) FROM statuses WHERE id = ?) AS statuses,
             (SELECT COUNT(*) FROM documents WHERE id = 'used-document') AS documents,
             (SELECT COUNT(*) FROM balances WHERE inventory_item_id = ?) AS balances`,
        )
        .get(
          location.value.id,
          person.value.id,
          documentType.value.id,
          status.value.id,
          inventoryItem.value.id,
        ),
    ).toEqual({
      locations: 1,
      people: 1,
      documentTypes: 1,
      statuses: 1,
      documents: 1,
      balances: 1,
    });
  });

  it('updates and lists every reference kind through its named application operation', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const location = await references.commands.create({ kind: 'LOCATION', name: 'Склад' });
    const person = await references.commands.create({ kind: 'RESPONSIBLE_PERSON', name: 'Особа' });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Статус' });
    if (!location.ok || !person.ok || !status.ok) {
      throw new Error('Reference update fixture could not be created');
    }

    const updates = await Promise.all([
      references.commands.update({ kind: 'LOCATION', id: location.value.id, name: 'Склад 2' }),
      references.commands.update({
        kind: 'RESPONSIBLE_PERSON',
        id: person.value.id,
        name: 'Особа 2',
      }),
      references.commands.update({ kind: 'STATUS', id: status.value.id, name: 'Статус 2' }),
    ]);

    expect(updates).toEqual([
      expect.objectContaining({ ok: true, value: expect.objectContaining({ name: 'Склад 2' }) }),
      expect.objectContaining({ ok: true, value: expect.objectContaining({ name: 'Особа 2' }) }),
      expect.objectContaining({ ok: true, value: expect.objectContaining({ name: 'Статус 2' }) }),
    ]);
    expect(await listReferences(references, 'LOCATION')).toEqual([
      expect.objectContaining({ name: 'Склад 2' }),
    ]);
    expect(await listReferences(references, 'RESPONSIBLE_PERSON')).toEqual([
      expect.objectContaining({ name: 'Особа 2' }),
    ]);
    const listedStatuses = await listReferences(references, 'STATUS');
    expect(listedStatuses.find((listed) => listed.id === status.value.id)).toEqual(
      expect.objectContaining({ name: 'Статус 2' }),
    );
  });

  it('creates, lists, and deactivates accounting books', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);

    const created = await references.commands.create({
      kind: 'ACCOUNTING_BOOK',
      name: '  Книга №7  ',
    });
    expect(created).toMatchObject({
      ok: true,
      value: {
        name: 'Книга №7',
        isActive: true,
      },
    });

    const listed = await listReferences(references, 'ACCOUNTING_BOOK', false);
    expect(listed).toEqual([
      expect.objectContaining({
        name: 'Книга №7',
        isActive: true,
      }),
    ]);

    if (!created.ok) throw new Error('Cannot deactivate: creation failed');
    const deactivated = await references.commands.deactivate({
      kind: 'ACCOUNTING_BOOK',
      id: created.value.id,
    });
    expect(deactivated).toEqual({ ok: true, value: undefined });

    const listedActive = await listReferences(references, 'ACCOUNTING_BOOK', false);
    expect(listedActive).toEqual([]);

    const listedInactive = await listReferences(references, 'ACCOUNTING_BOOK', true);
    expect(listedInactive.find((book) => book.id === created.value.id)).toEqual(
      expect.objectContaining({
        name: 'Книга №7',
        isActive: false,
      }),
    );
  });

  it('creates, lists, and deactivates document registers', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);

    const created = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: '  Журнал вхідних  ',
    });
    expect(created).toMatchObject({
      ok: true,
      value: {
        name: 'Журнал вхідних',
        isActive: true,
      },
    });

    const listed = await listReferences(references, 'DOCUMENT_REGISTER', false);
    expect(listed).toEqual([
      expect.objectContaining({
        name: 'Журнал вхідних',
        isActive: true,
      }),
    ]);

    if (!created.ok) throw new Error('Cannot deactivate: creation failed');
    const deactivated = await references.commands.deactivate({
      kind: 'DOCUMENT_REGISTER',
      id: created.value.id,
    });
    expect(deactivated).toEqual({ ok: true, value: undefined });

    const listedActive = await listReferences(references, 'DOCUMENT_REGISTER', false);
    expect(listedActive).toEqual([]);

    const listedInactive = await listReferences(references, 'DOCUMENT_REGISTER', true);
    expect(listedInactive.find((register) => register.id === created.value.id)).toEqual(
      expect.objectContaining({
        name: 'Журнал вхідних',
        isActive: false,
      }),
    );
  });
});

describe('document catalog service', () => {
  it('filters documents by identifiers, ignoring the document type filter of the caller', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const documents = createDocumentService(context);

    const byId = await listDocuments(documents, { query: '', ids: ['document-b'] });
    const unknownId = await listDocuments(documents, { query: '', ids: ['document-missing'] });
    const emptyFilter = await listDocuments(documents, { query: '', ids: [] });

    expect(byId.items.map(({ id }) => id)).toEqual(['document-b']);
    expect(byId.total).toBe(1);
    expect(unknownId.items).toEqual([]);
    expect(emptyFilter.items).toEqual([]);
  });

  it('combines the identifier filter with a document type filter when both are given', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const documents = createDocumentService(context);

    const matching = await listDocuments(documents, {
      query: '',
      ids: ['document-a'],
      documentTypeIds: ['type-receipt'],
    });
    const contradicting = await listDocuments(documents, {
      query: '',
      ids: ['document-a'],
      documentTypeIds: [],
    });

    expect(matching.items.map(({ id }) => id)).toEqual(['document-a']);
    expect(contradicting.items).toEqual([]);
  });

  it('accepts only configured dynamic statuses and validates document requisites', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Авторський тип',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const allowedStatus = await references.commands.create({
      kind: 'STATUS',
      name: 'Очікує реєстрації',
    });
    const rejectedStatus = await references.commands.create({
      kind: 'STATUS',
      name: 'Не для цього типу',
    });
    if (!documentType.ok || !allowedStatus.ok || !rejectedStatus.ok) {
      throw new Error('Document status fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [allowedStatus.value.id],
    });

    const created = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: ' A-001 ',
        documentDate: '2026-08-13',
        statusId: allowedStatus.value.id,
        note: ' Первинна примітка ',
      }),
    );
    const rejected = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'A-002',
        documentDate: '2026-08-13',
        statusId: rejectedStatus.value.id,
        note: null,
      }),
    );
    const invalidDate = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'A-003',
        documentDate: '2026-02-29',
        statusId: allowedStatus.value.id,
        note: null,
      }),
    );

    expect(created).toMatchObject({
      ok: true,
      value: {
        document: {
          documentTypeName: 'Авторський тип',
          number: 'A-001',
          documentDate: '2026-08-13',
          statusName: 'Очікує реєстрації',
          note: 'Первинна примітка',
        },
        warnings: [],
      },
    });
    expect(rejected).toMatchObject({
      ok: false,
      error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' },
    });
    expect(invalidDate).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_DATE_INVALID' },
    });
  });

  it('allows a duplicate type-number-date key and returns the required non-blocking warning', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Накладна',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    if (!documentType.ok || !status.ok) {
      throw new Error('Duplicate fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    const input = documentInput({
      documentTypeId: documentType.value.id,
      number: 'N-10',
      documentDate: '2026-08-13',
      statusId: status.value.id,
      note: null,
    });

    const first = await documents.commands.create(input);
    const second = await documents.commands.create(input);

    expect(first).toMatchObject({ ok: true, value: { warnings: [] } });
    expect(second).toMatchObject({
      ok: true,
      value: {
        warnings: [
          {
            code: 'POSSIBLE_DUPLICATE_DOCUMENT',
            message: 'Можливий дублікат документа',
          },
        ],
      },
    });
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM documents').get()).toEqual({
      count: 2,
    });
  });

  it('updates requisites and status only through configured persisted mappings', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Акт',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const draft = await references.commands.create({
      kind: 'STATUS',
      name: 'Чернетка користувача',
    });
    const signed = await references.commands.create({
      kind: 'STATUS',
      name: 'Підписано користувачем',
    });
    const foreign = await references.commands.create({ kind: 'STATUS', name: 'Сторонній статус' });
    if (!documentType.ok || !draft.ok || !signed.ok || !foreign.ok) {
      throw new Error('Document update fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [draft.value.id, signed.value.id],
    });
    const created = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'ACT-1',
        documentDate: '2026-08-01',
        statusId: draft.value.id,
        note: null,
      }),
    );
    if (!created.ok) {
      throw new Error('Document fixture could not be created');
    }

    const updated = await documents.commands.update({
      id: created.value.document.id,
      request: documentDetails({
        documentTypeId: documentType.value.id,
        number: 'ACT-1A',
        documentDate: '2026-08-02',
        note: 'Уточнено',
      }),
    });
    const changedStatus = await documents.commands.setStatus({
      id: created.value.document.id,
      statusId: signed.value.id,
    });
    const rejectedStatus = await documents.commands.setStatus({
      id: created.value.document.id,
      statusId: foreign.value.id,
    });

    expect(updated).toMatchObject({
      ok: true,
      value: {
        document: {
          number: 'ACT-1A',
          documentDate: '2026-08-02',
          note: 'Уточнено',
        },
      },
    });
    expect(changedStatus).toMatchObject({
      ok: true,
      value: { statusName: 'Підписано користувачем' },
    });
    expect(rejectedStatus).toMatchObject({
      ok: false,
      error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' },
    });
  });

  it('retains an inactive current status during field edits but rejects selecting it anew', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Акт історії',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const inactive = await references.commands.create({ kind: 'STATUS', name: 'Старий статус' });
    const active = await references.commands.create({ kind: 'STATUS', name: 'Новий статус' });
    if (!documentType.ok || !inactive.ok || !active.ok) throw new Error('fixture');
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [inactive.value.id, active.value.id],
    });
    const historical = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'H-1',
        documentDate: '2026-08-10',
        statusId: inactive.value.id,
        note: null,
      }),
    );
    const current = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'H-2',
        documentDate: '2026-08-10',
        statusId: active.value.id,
        note: null,
      }),
    );
    if (!historical.ok || !current.ok) throw new Error('fixture');
    await references.commands.deactivate({ kind: 'STATUS', id: inactive.value.id });

    const reordered = await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [active.value.id, inactive.value.id],
    });
    const retained = await documents.commands.update({
      id: historical.value.document.id,
      request: documentDetails({
        documentTypeId: documentType.value.id,
        number: 'H-1A',
        documentDate: '2026-08-11',
        note: 'Історичний статус збережено',
      }),
    });
    const rejected = await documents.commands.setStatus({
      id: current.value.document.id,
      statusId: inactive.value.id,
    });

    expect(reordered).toMatchObject({
      ok: true,
      value: [
        { statusId: active.value.id, sortOrder: 0 },
        { statusId: inactive.value.id, sortOrder: 1 },
      ],
    });
    expect(retained).toMatchObject({
      ok: true,
      value: { document: { number: 'H-1A', statusId: inactive.value.id } },
    });
    expect(rejected).toMatchObject({
      ok: false,
      error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' },
    });
  });

  it('configures final statuses per type and lists only unfinished documents', async () => {
    const context = openTestDatabase();
    const documentTypes = createDocumentTypeService(context);
    const references = createReferences(context.sqlite);
    const documents = createDocumentService(context);
    const requirements = {
      requiresNumber: true,
      requiresDocumentDate: true,
      requiresRegister: false,
      requiresRegisterEntryNumber: false,
    };
    const type = await documentTypes.create({
      name: 'Контрольний тип',
      causesMovement: true,
      requirements,
    });
    const otherType = await documentTypes.create({
      name: 'Інший тип',
      causesMovement: true,
      requirements,
    });
    const working = await references.commands.create({ kind: 'STATUS', name: 'В роботі' });
    const done = await references.commands.create({ kind: 'STATUS', name: 'Завершено' });
    if (!type.ok || !otherType.ok || !working.ok || !done.ok) throw new Error('fixture');
    await documentTypes.replaceStatusRoute({
      documentTypeId: type.value.id,
      statusIds: [working.value.id, done.value.id],
    });
    await documentTypes.replaceStatusRoute({
      documentTypeId: otherType.value.id,
      statusIds: [done.value.id],
    });
    const finality = await documentTypes.setStatusFinality({
      documentTypeId: type.value.id,
      statusId: done.value.id,
      isFinal: true,
    });
    await documents.commands.create(
      documentInput({
        documentTypeId: type.value.id,
        number: 'U-1',
        documentDate: '2026-08-10',
        statusId: working.value.id,
        note: null,
      }),
    );
    await documents.commands.create(
      documentInput({
        documentTypeId: type.value.id,
        number: 'F-1',
        documentDate: '2026-08-11',
        statusId: done.value.id,
        note: null,
      }),
    );
    await documents.commands.create(
      documentInput({
        documentTypeId: otherType.value.id,
        number: 'O-1',
        documentDate: '2026-08-12',
        statusId: done.value.id,
        note: null,
      }),
    );

    const unfinished = await listDocuments(documents, { query: '', completion: 'UNFINISHED' });
    const configured = await new DocumentTypeQueries(
      new SqliteDocumentTypeReader(context.sqlite),
    ).listStatuses({ documentTypeId: type.value.id, includeInactive: true });
    expect(finality).toMatchObject({ ok: true, value: { isFinal: true, sortOrder: 1 } });
    expect(configured).toMatchObject({
      ok: true,
      value: [
        { statusId: working.value.id, sortOrder: 0, isFinal: false },
        { statusId: done.value.id, sortOrder: 1, isFinal: true },
      ],
    });
    expect(unfinished.items.map(({ number }) => number)).toEqual(['O-1', 'U-1']);
  });

  it('filters documents by a set of type ids', async () => {
    // Catches a production change that narrows the basis-document field to one allowed type
    // instead of every type in the operation type's allowed list (spec §8.2.1).
    const context = openTestDatabase();
    const documentTypes = createDocumentTypeService(context);
    const references = createReferences(context.sqlite);
    const documents = createDocumentService(context);
    const type1 = await documentTypes.create({
      name: 'Прибуткова накладна',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const type2 = await documentTypes.create({
      name: 'Акт приймання',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'В роботі' });
    if (!type1.ok || !type2.ok || !status.ok) throw new Error('fixture');
    await documentTypes.replaceStatusRoute({
      documentTypeId: type1.value.id,
      statusIds: [status.value.id],
    });
    await documentTypes.replaceStatusRoute({
      documentTypeId: type2.value.id,
      statusIds: [status.value.id],
    });
    await documents.commands.create(
      documentInput({
        documentTypeId: type1.value.id,
        number: 'НВ-1',
        documentDate: '2026-08-10',
        statusId: status.value.id,
        note: null,
      }),
    );
    await documents.commands.create(
      documentInput({
        documentTypeId: type2.value.id,
        number: 'АП-1',
        documentDate: '2026-08-11',
        statusId: status.value.id,
        note: null,
      }),
    );

    const allowed = await listDocuments(documents, {
      query: '',
      documentTypeIds: [type1.value.id, type2.value.id, type1.value.id],
    });

    expect(allowed.items.map(({ number }) => number).sort()).toEqual(['АП-1', 'НВ-1']);
    expect(allowed.total).toBe(2);
  });

  it('treats an empty type set as "no document qualifies", not as "no filter"', async () => {
    // Catches a production change that turns an operation type with an empty allowed-basis list
    // into a field offering every document in the database (spec §5.1, decision 22).
    const context = openTestDatabase();
    const documentTypes = createDocumentTypeService(context);
    const references = createReferences(context.sqlite);
    const documents = createDocumentService(context);
    const type = await documentTypes.create({
      name: 'Прибуткова накладна',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'В роботі' });
    if (!type.ok || !status.ok) throw new Error('fixture');
    await documentTypes.replaceStatusRoute({
      documentTypeId: type.value.id,
      statusIds: [status.value.id],
    });
    await documents.commands.create(
      documentInput({
        documentTypeId: type.value.id,
        number: 'НВ-1',
        documentDate: '2026-08-10',
        statusId: status.value.id,
        note: null,
      }),
    );

    const none = await listDocuments(documents, { query: '', documentTypeIds: [] });
    const unfiltered = await listDocuments(documents, { query: '' });

    expect(none.items).toEqual([]);
    expect(none.total).toBe(0);
    expect(unfiltered.total).toBe(1);
  });

  it('links documents and operations and returns both relationships on the card', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const inventory = createInventoryService(context);
    const documentType = await documentTypes.create({
      name: 'Заявка на видачу',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Створено' });
    const location = await references.commands.create({ kind: 'LOCATION', name: 'Склад' });
    const inventoryItem = await inventory.commands.create({
      nomenclatureNumber: '10010',
      inventoryNumber: null,
      name: 'Принтер',
      unit: 'шт.',
      unitPriceMinor: 100000,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    if (!documentType.ok || !status.ok || !location.ok || !inventoryItem.ok) {
      throw new Error('Document link fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    const source = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'R-1',
        documentDate: '2026-08-10',
        statusId: status.value.id,
        note: null,
      }),
    );
    const target = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'R-2',
        documentDate: '2026-08-11',
        statusId: status.value.id,
        note: null,
      }),
    );
    if (!source.ok || !target.ok) {
      throw new Error('Linked documents could not be created');
    }
    context.sqlite
      .prepare(
        `INSERT INTO operations (
           id, operation_type_id, state, operation_date,
           destination_location_id, posted_at, created_at, updated_at
         ) VALUES (
           'linked-operation', 'receipt-external', 'POSTED', '2026-08-12',
           ?, '2026-08-12T10:00:00.000Z',
           '2026-08-12T10:00:00.000Z', '2026-08-12T10:00:00.000Z'
         )`,
      )
      .run(location.value.id);
    context.sqlite
      .prepare(
        `INSERT INTO operation_lines
          (id, operation_id, inventory_item_id, quantity_milli)
         VALUES ('linked-line', 'linked-operation', ?, 1000)`,
      )
      .run(inventoryItem.value.id);
    context.sqlite
      .prepare(
        `INSERT INTO balances
          (inventory_item_id, location_id, responsible_person_id, quantity_milli)
         VALUES (?, ?, NULL, 1000)`,
      )
      .run(inventoryItem.value.id, location.value.id);

    const documentLink = await documents.commands.link({
      sourceDocumentId: source.value.document.id,
      targetDocumentId: target.value.document.id,
    });
    context.sqlite
      .prepare(
        "INSERT INTO operation_basis_documents (operation_id, document_id) VALUES ('linked-operation', ?)",
      )
      .run(source.value.document.id);
    const card = await cardOf(documents, source.value.document.id);

    expect(documentLink).toEqual({ ok: true, value: undefined });
    expect(card?.linkedDocuments).toEqual([
      expect.objectContaining({ id: target.value.document.id, number: 'R-2' }),
    ]);
    expect(card?.linkedOperations).toEqual([
      expect.objectContaining({
        id: 'linked-operation',
        operationDate: '2026-08-12',
        lines: [
          expect.objectContaining({
            inventoryItemId: inventoryItem.value.id,
            nomenclatureNumber: '10010',
            inventoryName: 'Принтер',
            unit: 'шт.',
            quantityMilli: 1000,
          }),
        ],
      }),
    ]);
    expect(
      context.sqlite
        .prepare(
          'SELECT document_id AS documentId FROM operation_basis_documents WHERE operation_id = ?',
        )
        .get('linked-operation'),
    ).toEqual({ documentId: source.value.document.id });
    expect(
      context.sqlite
        .prepare(
          `SELECT quantity_milli AS quantity FROM balances
       WHERE inventory_item_id = ? AND location_id = ?`,
        )
        .get(inventoryItem.value.id, location.value.id),
    ).toEqual({ quantity: 1000 });
    expect(
      context.sqlite
        .prepare(`SELECT COUNT(*) AS count FROM operation_lines WHERE operation_id = ?`)
        .get('linked-operation'),
    ).toEqual({ count: 1 });
    // The link is visible from either card; unlinking from the target must
    // remove both directions without deleting documents or their operations.
    expect(
      await documents.commands.link({
        sourceDocumentId: target.value.document.id,
        targetDocumentId: source.value.document.id,
      }),
    ).toEqual({ ok: true, value: undefined });
    const unlinkInput = {
      sourceDocumentId: target.value.document.id,
      targetDocumentId: source.value.document.id,
    };
    expect(await documents.commands.unlink(unlinkInput)).toEqual({ ok: true, value: undefined });
    expect(await documents.commands.unlink(unlinkInput)).toEqual({ ok: true, value: undefined });
    const sourceAfter = await cardOf(documents, source.value.document.id);
    const targetAfter = await cardOf(documents, target.value.document.id);
    expect(sourceAfter?.linkedDocuments).toEqual([]);
    expect(targetAfter?.linkedDocuments).toEqual([]);
    expect(sourceAfter?.linkedOperations).toEqual(card?.linkedOperations);
    expect(sourceAfter?.number).toBe('R-1');
    expect(targetAfter?.number).toBe('R-2');
    expect(
      await documents.commands.unlink({
        sourceDocumentId: source.value.document.id,
        targetDocumentId: 'missing-document',
      }),
    ).toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND' } });
  });

  it('lists documents with bounded pagination', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Відомість',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Готово' });
    if (!documentType.ok || !status.ok) {
      throw new Error('Document list fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'L-1',
        documentDate: '2026-08-13',
        statusId: status.value.id,
        note: null,
      }),
    );

    await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'L-2',
        documentDate: '2026-08-01',
        statusId: status.value.id,
        note: null,
      }),
    );
    const page = await listDocuments(documents, {
      query: '',
      dateFrom: '2026-08-10',
      dateTo: '2026-08-20',
      limit: 500,
    });
    const nonFinitePage = await listDocuments(documents, {
      query: '',
      limit: Number.POSITIVE_INFINITY,
      offset: Number.NaN,
    });

    expect(page.limit).toBe(200);
    expect(page.items).toEqual([expect.objectContaining({ number: 'L-1', statusName: 'Готово' })]);
    expect(nonFinitePage).toMatchObject({ limit: 50, offset: 0 });
  });

  it('filters documents by registerId without touching other filters', async () => {
    // Catches a production change that widens the equality filter into a partial match, or drops other filters when the register is present.
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Накладна',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    const inboundRegister = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Журнал вхідних',
    });
    const outboundRegister = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Журнал вихідних',
    });
    if (!documentType.ok || !status.ok || !inboundRegister.ok || !outboundRegister.ok) {
      throw new Error('Register filter fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });

    const registered = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-1',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: inboundRegister.value.id,
        note: null,
      }),
    );
    const otherRegister = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-2',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: outboundRegister.value.id,
        note: null,
      }),
    );
    if (!registered.ok || !otherRegister.ok) {
      throw new Error('Register filter documents could not be created');
    }

    const byRegister = await listDocuments(documents, {
      query: '',
      registerId: inboundRegister.value.id,
      limit: 20,
      offset: 0,
    });
    const byRegisterAndNumber = await listDocuments(documents, {
      query: 'RG-2',
      registerId: inboundRegister.value.id,
      limit: 20,
      offset: 0,
    });

    expect(byRegister.items.map(({ number }) => number)).toEqual(['RG-1']);
    expect(byRegisterAndNumber.items).toEqual([]);
  });

  it('returns an empty page when filtering by a register that has no documents, not every document', async () => {
    // Regression: a dropped or malformed WHERE clause on register_id would silently return every document instead of none.
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Розпорядження',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    const usedRegister = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Журнал вхідних',
    });
    const emptyRegister = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Порожній журнал',
    });
    if (!documentType.ok || !status.ok || !usedRegister.ok || !emptyRegister.ok) {
      throw new Error('Empty register fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-3',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: usedRegister.value.id,
        note: null,
      }),
    );

    const page = await listDocuments(documents, {
      query: '',
      registerId: emptyRegister.value.id,
      limit: 20,
      offset: 0,
    });

    expect(page.items).toEqual([]);
    expect(page.total).toBe(0);
  });

  it('creates a document with a live register and reads the register name back', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Заявка на реєстрацію',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    const register = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Журнал обліку №1',
    });
    if (!documentType.ok || !status.ok || !register.ok) {
      throw new Error('Register fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });

    const created = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-6',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: register.value.id,
        note: null,
      }),
    );
    if (!created.ok) {
      throw new Error(`Document creation failed: ${created.error.code}`);
    }
    const card = await cardOf(documents, created.value.document.id);

    expect(created.value.document).toMatchObject({
      registerId: register.value.id,
      registerName: 'Журнал обліку №1',
    });
    expect(card).toMatchObject({
      registerId: register.value.id,
      registerName: 'Журнал обліку №1',
    });
  });

  it('rejects creating a document with an unknown register and writes nothing', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Акт з невідомим журналом',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    if (!documentType.ok || !status.ok) {
      throw new Error('Unknown register fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });

    const result = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-7',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: 'no-such-register',
        note: null,
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        recordType: 'DOCUMENT_REGISTER',
        recordId: 'no-such-register',
      },
    });
    expect(
      context.sqlite
        .prepare('SELECT COUNT(*) AS count FROM documents WHERE number = ?')
        .get('RG-7'),
    ).toEqual({ count: 0 });
  });

  it('rejects creating a document with a deactivated register', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Акт із списаним журналом',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    const register = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Списаний журнал',
    });
    if (!documentType.ok || !status.ok || !register.ok) {
      throw new Error('Deactivated register fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    await references.commands.deactivate({ kind: 'DOCUMENT_REGISTER', id: register.value.id });

    const result = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-8',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: register.value.id,
        note: null,
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'REFERENCE_INACTIVE',
        message: 'Журнал реєстрації деактивовано',
        referenceType: 'DOCUMENT_REGISTER',
        referenceId: register.value.id,
      },
    });
  });

  it('edits a note on a document whose stored register was later deactivated, keeping the register in place', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Акт із журналом, що застаріє',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    const register = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Журнал, що застаріє',
    });
    if (!documentType.ok || !status.ok || !register.ok) {
      throw new Error('Stale register fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    const created = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-9',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: register.value.id,
        note: null,
      }),
    );
    if (!created.ok) {
      throw new Error(`Document creation failed: ${created.error.code}`);
    }
    await references.commands.deactivate({ kind: 'DOCUMENT_REGISTER', id: register.value.id });

    const updated = await documents.commands.update({
      id: created.value.document.id,
      request: documentDetails({
        documentTypeId: documentType.value.id,
        number: 'RG-9',
        documentDate: '2026-08-14',
        registerId: register.value.id,
        note: 'Уточнено після деактивації журналу',
      }),
    });

    expect(updated).toMatchObject({
      ok: true,
      value: {
        document: {
          note: 'Уточнено після деактивації журналу',
          registerId: register.value.id,
          registerName: 'Журнал, що застаріє',
        },
      },
    });
  });

  it('rejects switching a document to a different deactivated register', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Акт перереєстрації',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    const originalRegister = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Початковий журнал',
    });
    const otherRegister = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Інший журнал',
    });
    if (!documentType.ok || !status.ok || !originalRegister.ok || !otherRegister.ok) {
      throw new Error('Register switch fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    await references.commands.deactivate({ kind: 'DOCUMENT_REGISTER', id: otherRegister.value.id });
    const created = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-10',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: originalRegister.value.id,
        note: null,
      }),
    );
    if (!created.ok) {
      throw new Error(`Document creation failed: ${created.error.code}`);
    }

    const result = await documents.commands.update({
      id: created.value.document.id,
      request: documentDetails({
        documentTypeId: documentType.value.id,
        number: 'RG-10',
        documentDate: '2026-08-14',
        registerId: otherRegister.value.id,
        note: null,
      }),
    });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'REFERENCE_INACTIVE',
        message: 'Журнал реєстрації деактивовано',
        referenceType: 'DOCUMENT_REGISTER',
        referenceId: otherRegister.value.id,
      },
    });
    const card = await cardOf(documents, created.value.document.id);
    expect(card).toMatchObject({ registerId: originalRegister.value.id });
  });

  it('finds a document by its register_entry_number with partial match', async () => {
    // Task 5: Document search — document number and journal entry number
    // Confirms that register_entry_number is now in the search clause and matches partially
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Накладна',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    const register = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Журнал вхідних',
    });
    if (!documentType.ok || !status.ok || !register.ok) {
      throw new Error('Register entry number search fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    const created = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'НВ-42',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: register.value.id,
        registerEntryNumber: '42/а',
        registeredOn: '2026-08-14',
        note: null,
      }),
    );
    if (!created.ok) {
      throw new Error('Register entry number search document could not be created');
    }

    const byFullEntryNumber = await listDocuments(documents, {
      query: '42/а',
      limit: 50,
      offset: 0,
    });
    const byPartialEntryNumber = await listDocuments(documents, {
      query: '42/',
      limit: 50,
      offset: 0,
    });
    const byPartialEntryNumberAlt = await listDocuments(documents, {
      query: '/а',
      limit: 50,
      offset: 0,
    });

    expect(byFullEntryNumber.items.map(({ registerEntryNumber }) => registerEntryNumber)).toEqual([
      '42/а',
    ]);
    expect(
      byPartialEntryNumber.items.map(({ registerEntryNumber }) => registerEntryNumber),
    ).toEqual(['42/а']);
    expect(
      byPartialEntryNumberAlt.items.map(({ registerEntryNumber }) => registerEntryNumber),
    ).toEqual(['42/а']);
  });

  it('does not match a document with a null register_entry_number as a false positive', async () => {
    // Bug fix: catalog_casefold(NULL) used to return the string 'null' instead of SQL NULL,
    // so searching for a substring of the word "null" (e.g. 'n') matched every document whose
    // register_entry_number was NULL. Confirms NULL passes through catalog_casefold untouched.
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = await documentTypes.create({
      name: 'Накладна для пошуку з NULL',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Зареєстровано' });
    const register = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Журнал вихідних для NULL-пошуку',
    });
    if (!documentType.ok || !status.ok || !register.ok) {
      throw new Error('Null register entry number search fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: documentType.value.id,
      statusIds: [status.value.id],
    });
    const withoutEntryNumber = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-501',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerEntryNumber: null,
        note: null,
      }),
    );
    const withEntryNumber = await documents.commands.create(
      documentInput({
        documentTypeId: documentType.value.id,
        number: 'RG-777',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        registerId: register.value.id,
        registerEntryNumber: 'AN-9',
        registeredOn: '2026-08-14',
        note: null,
      }),
    );
    if (!withoutEntryNumber.ok || !withEntryNumber.ok) {
      throw new Error('Null register entry number search documents could not be created');
    }

    const byNull = await listDocuments(documents, { query: 'n', limit: 50, offset: 0 });

    expect(byNull.items.map(({ number }) => number)).toEqual(['RG-777']);
  });

  it('does not find documents when searching by document type name or status name', async () => {
    // Task 5: Document search — decision 26 removes type/status names from search
    // Confirms that typing a document type name or status name in the search query string finds nothing
    const context = openTestDatabase();
    const documentTypes = createDocumentTypeService(context);
    const references = createReferences(context.sqlite);
    const documents = createDocumentService(context);
    const type1 = await documentTypes.create({
      name: 'Прибуткова накладна',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'В роботі' });
    if (!type1.ok || !status.ok) throw new Error('fixture');
    await documentTypes.replaceStatusRoute({
      documentTypeId: type1.value.id,
      statusIds: [status.value.id],
    });
    await documents.commands.create(
      documentInput({
        documentTypeId: type1.value.id,
        number: 'НВ-100',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        note: null,
      }),
    );

    const byTypeName = await listDocuments(documents, {
      query: 'Прибуткова накладна',
      limit: 50,
      offset: 0,
    });
    const byStatusName = await listDocuments(documents, {
      query: 'В роботі',
      limit: 50,
      offset: 0,
    });
    const byNumber = await listDocuments(documents, { query: 'НВ-100', limit: 50, offset: 0 });

    expect(byTypeName.items).toEqual([]);
    expect(byTypeName.total).toBe(0);
    expect(byStatusName.items).toEqual([]);
    expect(byStatusName.total).toBe(0);
    expect(byNumber.items.map(({ number }) => number)).toEqual(['НВ-100']);
  });

  it('filters by documentTypeIds and returns only documents of specified types independently of search', async () => {
    // Task 5: Regression check that documentTypeIds filter still works correctly after search clause change
    // Confirms the separately-applied type filter is not affected by narrowing the search clause
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const type1 = await documentTypes.create({
      name: 'Тип 1',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const type2 = await documentTypes.create({
      name: 'Тип 2',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.commands.create({ kind: 'STATUS', name: 'Статус' });
    if (!type1.ok || !type2.ok || !status.ok) {
      throw new Error('Type filter fixture could not be created');
    }
    await documentTypes.replaceStatusRoute({
      documentTypeId: type1.value.id,
      statusIds: [status.value.id],
    });
    await documentTypes.replaceStatusRoute({
      documentTypeId: type2.value.id,
      statusIds: [status.value.id],
    });
    await documents.commands.create(
      documentInput({
        documentTypeId: type1.value.id,
        number: 'T1-1',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        note: null,
      }),
    );
    await documents.commands.create(
      documentInput({
        documentTypeId: type2.value.id,
        number: 'T2-1',
        documentDate: '2026-08-14',
        statusId: status.value.id,
        note: null,
      }),
    );

    const byType1Only = await listDocuments(documents, {
      query: '',
      documentTypeIds: [type1.value.id],
      limit: 50,
      offset: 0,
    });
    const byType2Only = await listDocuments(documents, {
      query: '',
      documentTypeIds: [type2.value.id],
      limit: 50,
      offset: 0,
    });
    const byBothTypes = await listDocuments(documents, {
      query: '',
      documentTypeIds: [type1.value.id, type2.value.id],
      limit: 50,
      offset: 0,
    });

    expect(byType1Only.items.map(({ number }) => number)).toEqual(['T1-1']);
    expect(byType1Only.total).toBe(1);
    expect(byType2Only.items.map(({ number }) => number)).toEqual(['T2-1']);
    expect(byType2Only.total).toBe(1);
    expect(byBothTypes.items.map(({ number }) => number).sort()).toEqual(['T1-1', 'T2-1']);
    expect(byBothTypes.total).toBe(2);
  });
});

describe('document requisites', () => {
  let context: DatabaseContext;
  let documents: DocumentsModule;

  beforeEach(() => {
    context = openTestDatabase();
    documents = createDocumentService(context);
  });

  it('saves registration requisites and reads the register name back', async () => {
    const references = createReferences(context.sqlite);
    const register = await references.commands.create({
      kind: 'DOCUMENT_REGISTER',
      name: 'Журнал вихідних',
    });
    if (!register.ok) throw new Error('Register fixture could not be created');

    const created = await documents.commands.create(
      documentInput({
        documentTypeId: 'demand-invoice',
        number: '17',
        documentDate: '2026-08-14',
        statusId: 'drafted',
        registerId: register.value.id,
        registerEntryNumber: '17/б',
        registeredOn: '2026-08-14',
        isSigned: false,
        note: null,
      }),
    );

    expect(created).toMatchObject({
      ok: true,
      value: {
        document: {
          registerId: register.value.id,
          registerName: 'Журнал вихідних',
          registerEntryNumber: '17/б',
          registeredOn: '2026-08-14',
          isSigned: false,
        },
      },
    });
  });

  it('rejects a document that misses a requisite its type requires', async () => {
    const created = await documents.commands.create(
      documentInput({
        documentTypeId: 'demand-invoice',
        number: '18',
        documentDate: '2026-08-14',
        statusId: 'drafted',
        registerId: null,
        registerEntryNumber: null,
        registeredOn: null,
        isSigned: false,
        note: null,
      }),
    );

    expect(created).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_REGISTER_REQUIRED' },
    });
  });

  it('accepts a document without registration when its type does not require it', async () => {
    const created = await documents.commands.create(
      documentInput({
        documentTypeId: 'distribution-sheet',
        number: '3',
        documentDate: '2026-08-14',
        statusId: 'drafted',
        registerId: null,
        registerEntryNumber: null,
        registeredOn: null,
        isSigned: false,
        note: null,
      }),
    );

    expect(created.ok).toBe(true);
  });

  it('reports an unknown document type instead of validating against defaults', async () => {
    const created = await documents.commands.create(
      documentInput({
        documentTypeId: 'no-such-type',
        number: '1',
        documentDate: '2026-08-14',
        statusId: 'drafted',
        registerId: null,
        registerEntryNumber: null,
        registeredOn: null,
        isSigned: false,
        note: null,
      }),
    );

    expect(created).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NOT_FOUND' } });
  });

  it('marks a document signed and back', async () => {
    const created = await documents.commands.create(
      documentInput({
        documentTypeId: 'distribution-sheet',
        number: '4',
        documentDate: '2026-08-14',
        statusId: 'drafted',
        registerId: null,
        registerEntryNumber: null,
        registeredOn: null,
        isSigned: false,
        note: null,
      }),
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const signed = await documents.commands.setSigned({
      id: created.value.document.id,
      isSigned: true,
    });
    expect(signed).toMatchObject({ ok: true, value: { isSigned: true } });

    const unsigned = await documents.commands.setSigned({
      id: created.value.document.id,
      isSigned: false,
    });
    expect(unsigned).toMatchObject({ ok: true, value: { isSigned: false } });
  });

  it('reports a missing document when signing', async () => {
    expect(
      await documents.commands.setSigned({ id: 'no-such-document', isSigned: true }),
    ).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_NOT_FOUND' },
    });
  });
});

describe('catalog failure boundaries', () => {
  it('returns or throws only typed application failures after SQLite becomes unavailable', async () => {
    const context = openTestDatabase();
    const inventory = createInventoryService(context);
    const references = createReferences(context.sqlite);
    const documents = createDocumentService(context);
    context.close();

    const inventoryFailure = await inventory.commands.create({
      nomenclatureNumber: '90001',
      inventoryNumber: null,
      name: 'Недоступне майно',
      unit: 'шт.',
      unitPriceMinor: 1,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    const documentFailure = await documents.commands.create(
      documentInput({
        documentTypeId: 'missing-type',
        number: 'D-1',
        documentDate: '2026-08-13',
        statusId: 'missing-status',
        note: null,
      }),
    );

    expect(inventoryFailure).toEqual({
      ok: false,
      error: {
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося виконати операцію з даними',
      },
    });
    expect(documentFailure).toEqual({
      ok: false,
      error: {
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося виконати операцію з даними',
      },
    });
    expect(await references.queries.list({ kind: 'LOCATION', includeInactive: false })).toEqual({
      ok: false,
      error: {
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося виконати операцію з даними',
      },
    });
    expect(await inventory.queries.search({ query: '' })).toEqual({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'Не вдалося виконати операцію з даними' },
    });
  });

  it('manages inventory categories like any reference', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);

    const created = await references.commands.create({
      kind: 'INVENTORY_CATEGORY',
      name: '  Меблі  ',
    });
    expect(created).toMatchObject({ ok: true, value: { name: 'Меблі', isActive: true } });
    if (!created.ok) throw new Error('Cannot deactivate: creation failed');

    expect(
      await references.commands.deactivate({ kind: 'INVENTORY_CATEGORY', id: created.value.id }),
    ).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await listReferences(references, 'INVENTORY_CATEGORY', false)).toEqual([]);
    expect(await listReferences(references, 'INVENTORY_CATEGORY', true)).toEqual([
      expect.objectContaining({ name: 'Меблі', isActive: false }),
    ]);
  });

  it('creates, renames and deactivates an inventory source', async () => {
    const context = openTestDatabase();
    const references = createReferences(context.sqlite);

    const created = await references.commands.create({
      kind: 'INVENTORY_SOURCE',
      name: '  Гуманітарна допомога  ',
    });
    expect(created).toMatchObject({
      ok: true,
      value: { name: 'Гуманітарна допомога', isActive: true },
    });
    if (!created.ok) throw new Error('Cannot rename: creation failed');

    expect(
      await references.commands.update({
        kind: 'INVENTORY_SOURCE',
        id: created.value.id,
        name: 'Закупівля',
      }),
    ).toMatchObject({ ok: true, value: { name: 'Закупівля' } });
    expect(
      await references.commands.deactivate({ kind: 'INVENTORY_SOURCE', id: created.value.id }),
    ).toEqual({ ok: true, value: undefined });
    expect(await listReferences(references, 'INVENTORY_SOURCE', false)).toEqual([]);
    expect(await listReferences(references, 'INVENTORY_SOURCE', true)).toEqual([
      expect.objectContaining({ name: 'Закупівля', isActive: false }),
    ]);
  });
});
