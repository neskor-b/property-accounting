import { afterEach, describe, expect, it } from 'vitest';
import type BetterSqlite3 from 'better-sqlite3';
import type { ImportCell } from '../../src/domain/excel-import/import-cell';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import type { ExcelImportRequest } from '../../src/shared/excel-import/contract';
import { createExcelImport } from '../support/create-excel-import';
import { createInventory } from '../support/create-inventory';
import { createReferences } from '../support/create-references';
import {
  checkFixtureBalances,
  createOperationCommands,
  createOperationFixture,
} from '../support/operation-fixture';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

const column = (index: number) => ({ kind: 'COLUMN' as const, column: index });
const none = { kind: 'NONE' as const };
const mapping = {
  NOMENCLATURE_NUMBER: column(0),
  INVENTORY_NUMBER: none,
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: column(5),
  PERSON: column(6),
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
  SOURCE: none,
};
const heading: ImportCell[] = ['Інв. №', 'Назва', 'Од.', 'Ціна', 'Кількість', 'Місце', 'Особа'];

function request(
  parameters: Partial<ExcelImportRequest['parameters']> = {},
  extra: Partial<ExcelImportRequest> = {},
): ExcelImportRequest {
  return {
    source: { filePath: '/statement.xlsx', sheet: 'Аркуш', headerRow: 1 },
    mapping,
    parameters: {
      operationTypeId: 'opening',
      operationDate: '2026-08-13',
      basisDocumentId: null,
      existingCardPolicy: 'SKIP',
      writeOffOperationTypeId: null,
      writeOffBasisDocumentId: null,
      ...parameters,
    },
    decisions: { rows: [], references: [], enrichments: [] },
    overrides: [],
    ...extra,
  };
}

async function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(
    `INSERT INTO operation_types (id, name, primitive, basis_document_required)
     VALUES ('technical-write-off', 'Технічне списання', 'OUTGOING', 0);`,
  );
  const created = await createReferences(sqlite).commands.create({
    kind: 'LOCATION',
    name: 'Склад',
  });
  if (!created.ok) throw new Error(created.error.code);
  const warehouse = created.value.id;
  const inventory = createInventory(sqlite);
  const operations = createOperationCommands(createOperationFixture(sqlite));

  async function seedCard(nomenclatureNumber: string, name: string, quantityMilli: number) {
    const card = await inventory.commands.create({
      nomenclatureNumber,
      inventoryNumber: null,
      name,
      unit: 'шт.',
      unitPriceMinor: 10000,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });
    if (!card.ok) throw new Error(card.error.code);
    const posted = await operations.post({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-08-01',
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: warehouse, personId: null },
      lines: [{ inventoryItemId: card.value.id, quantityMilli, servedSince: null }],
    });
    if (!posted.ok) throw new Error(posted.error.code);
  }

  const importer = (...rows: ImportCell[][]) =>
    createExcelImport(sqlite, [{ name: 'Аркуш', rows: [heading, ...rows] }]);
  return { sqlite, seedCard, importer };
}

const count = (sqlite: BetterSqlite3.Database, table: string): number =>
  (sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

const quantityOf = (sqlite: BetterSqlite3.Database, nomenclatureNumber: string): number =>
  (
    sqlite
      .prepare(
        `SELECT COALESCE(SUM(b.quantity_milli), 0) AS q FROM balances b
         JOIN inventory_items i ON i.id = b.inventory_item_id WHERE i.nomenclature_number = ?`,
      )
      .get(nomenclatureNumber) as { q: number }
  ).q;

describe('ExcelImportCommands.commit — source', () => {
  it('writes the source onto created cards and creates an unknown source', async () => {
    const { sqlite, importer } = await fixture();
    const { commands } = importer(['INV-1', 'Шолом', 'шт.', 100, 1, 'Склад', '', 'Закупівля']);
    const withSource = request(
      {},
      {
        mapping: { ...mapping, SOURCE: column(7) },
      },
    );

    const result = await commands.commit(withSource);

    expect(result.ok).toBe(true);
    expect(count(sqlite, 'inventory_sources')).toBe(1);
    expect(
      sqlite
        .prepare(
          `SELECT inventory_sources.name AS name FROM inventory_items
           JOIN inventory_item_sources ON inventory_item_sources.inventory_item_id = inventory_items.id
           JOIN inventory_sources ON inventory_sources.id = inventory_item_sources.source_id
           WHERE inventory_items.nomenclature_number = 'INV-1'`,
        )
        .get(),
    ).toEqual({ name: 'Закупівля' });
  });
});

describe('ExcelImportCommands.commit — new cards', () => {
  it('creates the cards, the unknown place and person, and one receipt per holder', async () => {
    const { sqlite, importer } = await fixture();
    const { commands } = importer(
      ['INV-1', 'Шолом', 'шт.', '1 234,50', 3, 'Склад', ''],
      ['INV-2', 'Каска', 'шт.', 100, 2, 'Склад', ''],
      ['INV-3', 'Шолом', 'шт.', 100, 1, 'Підрозділ А', 'Іваненко'],
    );

    const result = await commands.commit(request());

    expect(result).toEqual({
      ok: true,
      value: {
        newCards: 3,
        existingCardsIncreased: 0,
        existingCardsDecreased: 0,
        receipts: 2,
        writeOffs: 0,
        newReferences: 2,
        rowsImported: 3,
        rowsSkipped: 0,
      },
    });
    expect(count(sqlite, 'inventory_items')).toBe(3);
    expect(count(sqlite, 'operations')).toBe(2);
    expect(count(sqlite, 'locations')).toBe(2);
    expect(count(sqlite, 'responsible_people')).toBe(1);
    expect(quantityOf(sqlite, 'INV-1')).toBe(3000);
    const price = sqlite
      .prepare(
        `SELECT unit_price_minor AS p FROM inventory_items WHERE nomenclature_number = 'INV-1'`,
      )
      .get() as { p: number };
    expect(price.p).toBe(123450);
  });

  it('links a person created by the import to the place it was imported under', async () => {
    const { sqlite, importer } = await fixture();
    const { commands } = importer(
      ['INV-1', 'Шолом', 'шт.', 100, 1, 'Підрозділ А', 'Іваненко'],
      ['INV-2', 'Каска', 'шт.', 100, 1, 'Підрозділ Б', 'Іваненко'],
      ['INV-3', 'Маска', 'шт.', 100, 1, 'Склад', ''],
    );

    await commands.commit(request());

    const pairs = sqlite
      .prepare(
        `SELECT l.name AS place, p.name AS person FROM location_person_assignments a
         JOIN locations l ON l.id = a.location_id
         JOIN responsible_people p ON p.id = a.person_id ORDER BY l.name`,
      )
      .all();
    expect(pairs).toEqual([
      { place: 'Підрозділ А', person: 'Іваненко' },
      { place: 'Підрозділ Б', person: 'Іваненко' },
    ]);
  });

  it('generates a number for a card the file gave none and sums its duplicate rows', async () => {
    const { sqlite, importer } = await fixture();
    const { commands } = importer(
      ['', 'Аптечка', 'шт.', 50, 1, 'Склад', ''],
      ['', 'Аптечка', 'шт.', 50, 2, 'Склад', ''],
    );

    await commands.commit(request());

    expect(count(sqlite, 'inventory_items')).toBe(1);
    expect(quantityOf(sqlite, 'GEN-INV-TEST-1')).toBe(3000);
  });

  it('writes the file’s inventory number on the cards it creates, numbered or generated', async () => {
    const { sqlite, importer } = await fixture();
    const { commands } = importer(
      ['INV-1', 'Шолом', 'шт.', 100, 1, 'Склад', '', '000125'],
      ['', 'Аптечка', 'шт.', 50, 2, 'Склад', '', '12345678901234567890'],
    );

    const result = await commands.commit(
      request({}, { mapping: { ...mapping, INVENTORY_NUMBER: column(7) } }),
    );

    expect(result.ok).toBe(true);
    expect(
      sqlite
        .prepare(
          `SELECT nomenclature_number AS nomenclatureNumber, inventory_number AS inventoryNumber
           FROM inventory_items ORDER BY nomenclature_number`,
        )
        .all(),
    ).toEqual([
      { nomenclatureNumber: 'GEN-INV-TEST-1', inventoryNumber: '12345678901234567890' },
      { nomenclatureNumber: 'INV-1', inventoryNumber: '000125' },
    ]);
  });

  it('reports a second new card claiming one inventory number instead of failing the write', async () => {
    const { sqlite, importer } = await fixture();
    const session = importer(
      ['INV-1', 'Шолом', 'шт.', 100, 1, 'Склад', '', 'I-1'],
      ['INV-2', 'Каска', 'шт.', 100, 1, 'Склад', '', 'I-1'],
    );
    const withInventory = request({}, { mapping: { ...mapping, INVENTORY_NUMBER: column(7) } });

    const preview = await session.preview.preview(withInventory);
    const result = await session.commands.commit(withInventory);

    expect(preview.ok && preview.value.problems.map((problem) => problem.kind)).toEqual([
      'IDENTITY_CONFLICT',
    ]);
    expect(result).toMatchObject({ ok: true, value: { newCards: 1, rowsSkipped: 1 } });
    expect(count(sqlite, 'inventory_items')).toBe(1);
  });

  it('leaves balances equal to a full replay of the journal', async () => {
    const { sqlite, importer } = await fixture();
    await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(request());
    const check = await checkFixtureBalances(createOperationFixture(sqlite));
    expect(check).toMatchObject({ ok: true, value: { wasConsistent: true } });
  });

  it('writes the same numbers the preview announced', async () => {
    const { importer } = await fixture();
    const session = importer(
      ['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', ''],
      ['INV-2', 'Каска', 'шт.', 100, 2, 'Склад', ''],
    );
    const preview = await session.preview.preview(request());
    const commit = await session.commands.commit(request());
    expect(preview.ok && commit.ok).toBe(true);
    if (!preview.ok || !commit.ok) return;
    expect(commit.value).toMatchObject({
      newCards: preview.value.totals.newCards,
      receipts: preview.value.totals.receipts,
      rowsImported: preview.value.totals.rowsImported,
    });
  });
});

describe('ExcelImportCommands.commit — cards already in the registry', () => {
  it('writes nothing when the same file is imported again with the default policy', async () => {
    const { sqlite, importer } = await fixture();
    const session = importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']);
    expect((await session.commands.commit(request())).ok).toBe(true);
    const before = {
      cards: count(sqlite, 'inventory_items'),
      operations: count(sqlite, 'operations'),
    };

    const again = await session.commands.commit(request());

    expect(again).toMatchObject({ ok: false, error: { code: 'IMPORT_NOTHING_TO_IMPORT' } });
    expect({
      cards: count(sqlite, 'inventory_items'),
      operations: count(sqlite, 'operations'),
    }).toEqual(before);
    expect(quantityOf(sqlite, 'INV-1')).toBe(3000);
  });

  it('brings the registry up and down to the file, never adding the two quantities', async () => {
    const { sqlite, seedCard, importer } = await fixture();
    await seedCard('INV-1', 'Шолом', 10000);
    await seedCard('INV-2', 'Каска', 10000);
    const { commands } = importer(
      ['INV-1', 'Шолом', 'шт.', 100, 20, 'Склад', ''],
      ['INV-2', 'Каска', 'шт.', 100, 4, 'Склад', ''],
    );

    const result = await commands.commit(
      request({
        existingCardPolicy: 'SET_TO_FILE',
        writeOffOperationTypeId: 'technical-write-off',
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      value: { existingCardsIncreased: 1, existingCardsDecreased: 1, receipts: 1, writeOffs: 1 },
    });
    expect(quantityOf(sqlite, 'INV-1')).toBe(20000);
    expect(quantityOf(sqlite, 'INV-2')).toBe(4000);
    expect(count(sqlite, 'inventory_items')).toBe(2);
  });

  it('refuses to start without a write-off type when the plan lowers a card', async () => {
    const { sqlite, seedCard, importer } = await fixture();
    await seedCard('INV-1', 'Шолом', 10000);
    const { commands } = importer(['INV-1', 'Шолом', 'шт.', 100, 4, 'Склад', '']);

    const result = await commands.commit(request({ existingCardPolicy: 'SET_TO_FILE' }));

    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_WRITE_OFF_TYPE_REQUIRED' } });
    expect(quantityOf(sqlite, 'INV-1')).toBe(10000);
  });

  it('refuses a write-off type that is not a write-off mechanism', async () => {
    const { seedCard, importer } = await fixture();
    await seedCard('INV-1', 'Шолом', 10000);
    const { commands } = importer(['INV-1', 'Шолом', 'шт.', 100, 4, 'Склад', '']);

    const result = await commands.commit(
      request({ existingCardPolicy: 'SET_TO_FILE', writeOffOperationTypeId: 'opening' }),
    );

    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_OPERATION_TYPE_INVALID' } });
  });
});

describe('ExcelImportCommands.commit — refusals', () => {
  it('writes nothing when the receipt type is not an incoming mechanism', async () => {
    const { sqlite, importer } = await fixture();
    const result = await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(
      request({ operationTypeId: 'write-off' }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_OPERATION_TYPE_INVALID' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
  });

  it('refuses to write before the user picked a receipt type', async () => {
    const { sqlite, importer } = await fixture();
    const result = await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(
      request({ operationTypeId: null }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_OPERATION_TYPE_INVALID' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
  });

  it('refuses a decision that no longer applies and writes nothing', async () => {
    const { sqlite, importer } = await fixture();
    const result = await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(
      request(
        {},
        {
          decisions: {
            rows: [{ row: 99, problem: 'MISSING_VALUE', action: { kind: 'SKIP' } }],
            references: [],
            enrichments: [],
          },
        },
      ),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_DECISION_STALE' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
  });

  it('rolls back the cards and the new place when a later receipt is refused', async () => {
    const { sqlite, importer } = await fixture();
    const locationsBefore = count(sqlite, 'locations');
    // `receipt-external` requires a basis document; with none, the operation is refused after
    // the references and cards were already written in the same transaction.
    const result = await importer([
      'INV-1',
      'Шолом',
      'шт.',
      100,
      3,
      'Новий склад',
      '',
    ]).commands.commit(request({ operationTypeId: 'receipt-external' }));

    expect(result).toMatchObject({ ok: false, error: { code: 'BASIS_DOCUMENT_REQUIRED' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
    expect(count(sqlite, 'locations')).toBe(locationsBefore);
    expect(count(sqlite, 'operations')).toBe(0);
    expect(count(sqlite, 'balances')).toBe(0);
  });

  it('reports a sheet that is not in the file before writing anything', async () => {
    const { sqlite, importer } = await fixture();
    const result = await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(
      request({}, { source: { filePath: '/statement.xlsx', sheet: 'Інший', headerRow: 1 } }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_SHEET_NOT_FOUND' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
  });
});
