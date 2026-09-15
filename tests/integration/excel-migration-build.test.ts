import {
  existsSync,
  linkSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createSchema,
  SCHEMA_STAMP,
} from '../../src/infrastructure/database/create-schema';
import { decodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import {
  buildDatabase,
  generateReportNumber,
} from '../../tools/excel-migration/build-database';
import {
  MIGRATION_SEED,
  seedConfiguration,
} from '../../tools/excel-migration/seed';
import { createMigrationServices } from '../../tools/excel-migration/migration-services';
import {
  actualTotals,
  assertDatabaseIntegrity,
  compareTotals,
  expectedMigrationTotals,
  expectedTotals,
  sealDatabase,
} from '../../tools/excel-migration/verify';

function filesystemLinksUnavailable(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === 'EPERM' ||
    code === 'EACCES' ||
    code === 'ENOTSUP' ||
    code === 'EOPNOTSUPP';
}

const expectedDocumentTypes = [
  { name: 'Видаткова накладна', causesMovement: true },
  { name: 'Накладна-вимога', causesMovement: true },
  { name: 'Заявка', causesMovement: false },
  { name: 'Акт приймання-передачі', causesMovement: true },
  { name: 'Акт списання', causesMovement: true },
  { name: 'Акт демонтажу', causesMovement: true },
  { name: 'Акт установки', causesMovement: true },
  { name: 'Акт прийому-передачі товару', causesMovement: false },
  { name: 'Роздавальна відомість', causesMovement: true },
  { name: 'Рапорт', causesMovement: true },
] as const;

const expectedOperationTypes = [
  {
    name: 'Початковий залишок',
    primitive: 'INCOMING',
    basisDocumentRequired: false,
    allowedDocumentTypes: [],
  },
  {
    name: 'Надходження ззовні',
    primitive: 'INCOMING',
    basisDocumentRequired: true,
    allowedDocumentTypes: [
      'Видаткова накладна',
      'Акт приймання-передачі',
      'Рапорт',
    ],
  },
  {
    name: 'Видача в підрозділ',
    primitive: 'TRANSFER',
    basisDocumentRequired: true,
    allowedDocumentTypes: ['Накладна-вимога'],
  },
  {
    name: 'Передача іншій частині',
    primitive: 'OUTGOING',
    basisDocumentRequired: true,
    allowedDocumentTypes: ['Акт приймання-передачі'],
  },
  {
    name: 'Списання',
    primitive: 'OUTGOING',
    basisDocumentRequired: true,
    allowedDocumentTypes: [
      'Акт списання',
      'Акт демонтажу',
      'Акт установки',
    ],
  },
  {
    name: 'Видача розхідників',
    primitive: 'OUTGOING',
    basisDocumentRequired: true,
    allowedDocumentTypes: ['Роздавальна відомість'],
  },
] as const;

describe('конфігурація міграції', () => {
  let sqlite: BetterSqlite3.Database;

  beforeEach(() => {
    sqlite = new BetterSqlite3(':memory:');
    sqlite.pragma('foreign_keys = ON');
    createSchema(sqlite);
  });

  afterEach(() => {
    sqlite.close();
  });

  it('заводить три статуси, десять типів документів і шість типів операцій', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    expect(ids.statusIds.size).toBe(3);
    expect(ids.documentTypeIds.size).toBe(10);
    expect(ids.operationTypeIds.size).toBe(6);
  });

  it('відхиляє порожній маршрут статусів до першого запису', async () => {
    const services = createMigrationServices(sqlite);

    await expect(
      seedConfiguration(services, { ...MIGRATION_SEED, statuses: [] }),
    ).rejects.toThrow('Конфігурація статусів не може бути порожньою');
    await expect(services.references.list('STATUS', true)).resolves.toEqual([]);
    expect(services.documentTypes.list(true)).toMatchObject({ ok: true, value: [] });
    expect(services.operationTypes.list(true)).toMatchObject({ ok: true, value: [] });
  });

  it.each([
    {
      caseName: 'порожню назву',
      statuses: ['Отримано', '   ', 'Виконано'],
      error: 'Назва статусу не може бути порожньою',
    },
    {
      caseName: 'повтор нормалізованої назви',
      statuses: ['Отримано', ' Отримано ', 'Виконано'],
      error: 'Назви статусів мають бути унікальними: «Отримано»',
    },
  ])('відхиляє $caseName до першого запису', async ({ statuses, error }) => {
    const services = createMigrationServices(sqlite);

    await expect(
      seedConfiguration(services, { ...MIGRATION_SEED, statuses }),
    ).rejects.toThrow(error);
    await expect(services.references.list('STATUS', true)).resolves.toEqual([]);
    expect(services.documentTypes.list(true)).toMatchObject({ ok: true, value: [] });
    expect(services.operationTypes.list(true)).toMatchObject({ ok: true, value: [] });
  });

  it('заводить повну канонічну конфігурацію типів документів', async () => {
    const services = createMigrationServices(sqlite);
    await seedConfiguration(services, MIGRATION_SEED);

    const types = services.documentTypes.list(true);
    expect(types.ok).toBe(true);
    if (!types.ok) {
      return;
    }
    expect(types.value.map((type) => type.name).sort()).toEqual(
      expectedDocumentTypes.map((type) => type.name).sort(),
    );
    const byName = new Map(types.value.map((type) => [type.name, type]));
    for (const expected of expectedDocumentTypes) {
      expect(byName.get(expected.name)).toMatchObject({
        ...expected,
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      });
    }
  });

  it('заводить повну канонічну конфігурацію типів операцій', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    const types = services.operationTypes.list(true);
    expect(types.ok).toBe(true);
    if (!types.ok) {
      return;
    }
    expect(types.value.map((type) => type.name).sort()).toEqual(
      expectedOperationTypes.map((type) => type.name).sort(),
    );
    const documentTypeNamesById = new Map(
      [...ids.documentTypeIds].map(([name, id]) => [id, name]),
    );
    const byName = new Map(types.value.map((type) => [type.name, type]));
    for (const expected of expectedOperationTypes) {
      const actual = byName.get(expected.name);
      expect(actual).toMatchObject({
        name: expected.name,
        primitive: expected.primitive,
        basisDocumentRequired: expected.basisDocumentRequired,
      });
      expect(
        actual?.allowedDocumentTypeIds
          .map((id) => documentTypeNamesById.get(id))
          .sort(),
      ).toEqual([...expected.allowedDocumentTypes].sort());
    }
  });

  it('кожен тип документа дістає маршрут із завершальним «Виконано»', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);
    const expectedRoute = [
      ids.statusIds.get('Отримано'),
      ids.statusIds.get('Зареєстровано'),
      ids.statusIds.get('Виконано'),
    ];

    for (const documentTypeId of ids.documentTypeIds.values()) {
      const route = services.documentTypes.listStatuses(documentTypeId, false);
      expect(route.ok).toBe(true);
      if (!route.ok) {
        continue;
      }
      expect(route.value.map((step) => step.statusId)).toEqual(expectedRoute);
      expect(route.value.map((step) => step.isFinal)).toEqual([false, false, true]);
    }
  });

  it('«Заявка» і «Акт прийому-передачі товару» руху не спричиняють', async () => {
    const services = createMigrationServices(sqlite);
    await seedConfiguration(services, MIGRATION_SEED);

    const types = services.documentTypes.list(true);
    expect(types.ok).toBe(true);
    if (!types.ok) {
      return;
    }
    const byName = new Map(types.value.map((type) => [type.name, type]));
    expect(byName.get('Заявка')?.causesMovement).toBe(false);
    expect(byName.get('Акт прийому-передачі товару')?.causesMovement).toBe(false);
    expect(byName.get('Рапорт')?.causesMovement).toBe(true);
  });

  it('Надходження ззовні приймає рапорт як підставу', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    const types = services.operationTypes.list(true);
    expect(types.ok).toBe(true);
    if (!types.ok) {
      return;
    }
    const receipt = types.value.find((type) => type.name === 'Надходження ззовні');
    expect(receipt?.allowedDocumentTypeIds).toHaveLength(3);
    expect(receipt?.allowedDocumentTypeIds).toEqual(
      expect.arrayContaining([
        ids.documentTypeIds.get('Видаткова накладна'),
        ids.documentTypeIds.get('Акт приймання-передачі'),
        ids.documentTypeIds.get('Рапорт'),
      ]),
    );
  });
});

describe('buildDatabase', () => {
  let sqlite: BetterSqlite3.Database;

  const card = {
    key: 'card-1',
    inventoryNumber: '1014046021',
    name: 'Тренажер',
    unit: 'шт.',
    priceMinor: 100000,
    bookName: '№ 5',
    sheet: '25',
    tags: [] as readonly string[],
    sourceRows: [10, 20],
  };

  const reportLine = {
    name: 'Капнограф Capno Cube',
    quantity: 1,
    person: 'Бачурний Євген Юрійович',
    unit: 'шт.',
    priceMinor: 5000000,
    matchedName: 'Капнограф Capno Cube',
  };

  function buildMutationCounts(): Record<string, number> {
    return Object.fromEntries(
      (
        sqlite.prepare(`
          SELECT 'inventory_items' AS tableName, COUNT(*) AS count FROM inventory_items
          UNION ALL SELECT 'locations', COUNT(*) FROM locations
          UNION ALL SELECT 'responsible_people', COUNT(*) FROM responsible_people
          UNION ALL SELECT 'accounting_books', COUNT(*) FROM accounting_books
          UNION ALL SELECT 'documents', COUNT(*) FROM documents
          UNION ALL SELECT 'operations', COUNT(*) FROM operations
          UNION ALL SELECT 'operation_lines', COUNT(*) FROM operation_lines
          UNION ALL SELECT 'balances', COUNT(*) FROM balances
        `).all() as { tableName: string; count: number }[]
      ).map((row) => [row.tableName, row.count]),
    );
  }

  function expectNoBuildMutations(): void {
    expect(buildMutationCounts()).toEqual({
      inventory_items: 0,
      locations: 0,
      responsible_people: 0,
      accounting_books: 0,
      documents: 0,
      operations: 0,
      operation_lines: 0,
      balances: 0,
    });
  }

  beforeEach(() => {
    sqlite = new BetterSqlite3(':memory:');
    sqlite.pragma('foreign_keys = ON');
    createSchema(sqlite);
  });

  afterEach(() => {
    sqlite.close();
  });

  it('однакова картка у двох тримачів дає один запис майна й дві операції', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    const outcome = await buildDatabase(services, ids, {
      cards: [card],
      placements: [
        { row: 10, cardKey: 'card-1', section: '1НБ', person: 'Іваненко Іван Іванович', quantityMilli: 2000 },
        { row: 20, cardKey: 'card-1', section: 'СКЛАД', person: null, quantityMilli: 3000 },
      ],
      report: [],
      personLocations: new Map([['Іваненко Іван Іванович', '1НБ']]),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    });

    expect(outcome.cardIds.size).toBe(1);
    expect(outcome.operationCount).toBe(2);

    const page = await services.inventory.search({ query: '' });
    expect(page.total).toBe(1);
    expect(page.items[0].totalQuantityMilli).toBe(5000);
    expect(page.items[0].totalValueMinor).toBe(500000);
  });

  it('рядки без кількості дають картку з нульовим залишком і відсортовані пропущені рядки', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    const outcome = await buildDatabase(services, ids, {
      cards: [card],
      placements: [
        { row: 320, cardKey: 'card-1', section: '1НР3НБ', person: 'Іваненко Іван Іванович', quantityMilli: null },
        { row: 18, cardKey: 'card-1', section: '1НР3НБ', person: 'Іваненко Іван Іванович', quantityMilli: null },
      ],
      report: [],
      personLocations: new Map([['Іваненко Іван Іванович', '1НР3НБ']]),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    });

    expect(outcome.skippedRows).toEqual([18, 320]);
    expect(outcome.operationCount).toBe(0);
    const page = await services.inventory.search({ query: '' });
    expect(page.total).toBe(1);
    expect(page.items[0].totalQuantityMilli).toBe(0);
  });

  it('дописує позначки до назви картки й зберігає український текст зіпсованого номера', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    await buildDatabase(services, ids, {
      cards: [{ ...card, inventoryNumber: 'GEN-INV-0001', tags: ['№ з Excel: 101404602100000'] }],
      placements: [],
      report: [],
      personLocations: new Map(),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    });

    const page = await services.inventory.search({ query: 'Excel' });
    expect(page.items[0].name).toBe('Тренажер [№ з Excel: 101404602100000]');
  });

  it('об’єднує повторні рядки однієї картки в одного тримача в один рядок операції', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    const outcome = await buildDatabase(services, ids, {
      cards: [card],
      placements: [
        { row: 10, cardKey: 'card-1', section: '1НБ', person: 'Іваненко Іван Іванович', quantityMilli: 2000 },
        { row: 20, cardKey: 'card-1', section: '1НБ', person: 'Іваненко Іван Іванович', quantityMilli: 3000 },
      ],
      report: [],
      personLocations: new Map([['Іваненко Іван Іванович', '1НБ']]),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    });

    expect(outcome.operationCount).toBe(1);
    const page = await services.inventory.search({ query: 'Тренажер' });
    const detail = await services.inventory.getCard(page.items[0].id);
    expect(detail?.operationHistory).toHaveLength(1);
    expect(detail?.operationHistory[0].quantityMilli).toBe(5000);
    expect(detail?.totalQuantityMilli).toBe(5000);
  });

  it('створює свіжі позиції рапорту з точною кількістю, продовжує GEN-INV і проводить на підписаний рапорт', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    const outcome = await buildDatabase(services, ids, {
      cards: [{ ...card, key: 'report:0002', inventoryNumber: 'GEN-INV-0042' }],
      placements: [
        {
          row: 42,
          cardKey: 'report:0002',
          section: 'НБЦПП',
          person: 'Бачурний Євген Юрійович',
          quantityMilli: 1000,
        },
      ],
      report: [
        {
          line: {
            name: 'Капнограф Capno Cube',
            quantity: 0.001,
            person: 'Бачурний Євген Юрійович',
            unit: 'шт.',
            priceMinor: 5000000,
            matchedName: 'Капнограф Capno Cube',
          },
          sheet: '75',
          alreadyPlaced: false,
        },
        {
          line: {
            name: 'Пульсоксиметр',
            quantity: 2,
            person: 'Бачурний Євген Юрійович',
            unit: 'шт.',
            priceMinor: 200000,
            matchedName: 'Пульсоксиметр',
          },
          sheet: '75/2',
          alreadyPlaced: false,
        },
      ],
      personLocations: new Map([['Бачурний Євген Юрійович', 'НБЦПП']]),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    });

    expect(outcome.cardIds.size).toBe(3);
    expect(new Set(outcome.cardIds.values()).size).toBe(3);
    expect([...outcome.cardIds.keys()].sort()).toEqual([
      'report:0001',
      'report:0002',
      'report:0002:1',
    ]);
    expect(outcome.operationCount).toBe(2);
    const page = await services.inventory.search({ query: 'Капнограф' });
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      inventoryNumber: 'GEN-INV-0043',
      sheet: '75',
      totalQuantityMilli: 1,
    });
    const secondPage = await services.inventory.search({ query: 'Пульсоксиметр' });
    expect(secondPage.items[0]).toMatchObject({
      inventoryNumber: 'GEN-INV-0044',
      sheet: '75/2',
      totalQuantityMilli: 2000,
    });

    const detail = await services.inventory.getCard(page.items[0].id);
    expect(detail?.holderDistribution[0]).toMatchObject({
      locationName: 'НБЦПП',
      personName: 'Бачурний Євген Юрійович',
      quantityMilli: 1,
    });
    expect(detail?.operationHistory[0].documentTypeName).toBe('Рапорт');
    expect(detail?.documents[0]).toMatchObject({
      number: '12/2026',
      statusName: 'Виконано',
      isSigned: true,
    });
  });

  it('кладе майно відсутньої в основній таблиці особи до медичного пункту', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    await buildDatabase(services, ids, {
      cards: [],
      placements: [],
      report: [
        {
          line: {
            name: 'Термометр',
            quantity: 1,
            person: 'Цікал Андрій Миколайович',
            unit: 'шт.',
            priceMinor: 10000,
            matchedName: 'Термометр',
          },
          sheet: '75',
          alreadyPlaced: false,
        },
      ],
      personLocations: new Map(),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    });

    const page = await services.inventory.search({ query: 'Термометр' });
    const detail = await services.inventory.getCard(page.items[0].id);
    expect(detail?.holderDistribution[0].locationName).toBe('Медичний пункт');
  });

  it('виправляє RESCUE SHEET на книгу № 5 аркуш 70/2 без нової картки, рапорту чи руху', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);
    const rescueName = 'RESCUE SHEET, silver or gold insulating foil 210 cm x 160 cm';

    const outcome = await buildDatabase(services, ids, {
      cards: [{ ...card, key: 'rescue', name: rescueName, bookName: '№ 4', sheet: '68/2' }],
      placements: [
        { row: 614, cardKey: 'rescue', section: 'НБЦПП', person: 'Бачурний Євген Юрійович', quantityMilli: 100000 },
      ],
      report: [
        {
          line: {
            name: rescueName,
            quantity: 100,
            person: 'Бачурний Євген Юрійович',
            unit: 'шт.',
            priceMinor: 100000,
            matchedName: rescueName,
          },
          sheet: '70/2',
          alreadyPlaced: true,
        },
      ],
      personLocations: new Map([['Бачурний Євген Юрійович', 'НБЦПП']]),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    });

    expect(outcome.cardIds.size).toBe(1);
    expect(outcome.operationCount).toBe(1);
    const page = await services.inventory.search({ query: 'RESCUE' });
    expect(page).toMatchObject({
      total: 1,
      items: [{ bookName: '№ 5', sheet: '70/2', totalQuantityMilli: 100000 }],
    });
    await expect(services.documents.list({ query: '' })).resolves.toMatchObject({ total: 0 });
    const detail = await services.inventory.getCard(page.items[0].id);
    expect(detail?.operationHistory).toHaveLength(1);
    expect(detail?.operationHistory[0].documentId).toBeNull();
  });

  it.each([
    {
      caseName: 'жодного збігу',
      cards: [card],
      error: 'не знайдено картки',
    },
    {
      caseName: 'кілька збігів',
      cards: [
        { ...card, key: 'rescue-1', inventoryNumber: 'RESCUE-1', name: 'RESCUE SHEET срібний' },
        { ...card, key: 'rescue-2', inventoryNumber: 'RESCUE-2', name: 'RESCUE SHEET золотий' },
      ],
      error: 'знайдено кілька карток',
    },
  ])('зупиняється українською помилкою, якщо для alreadyPlaced є $caseName', async ({ cards, error }) => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);
    const rescueName = 'RESCUE SHEET, silver or gold insulating foil 210 cm x 160 cm';

    await expect(buildDatabase(services, ids, {
      cards,
      placements: [],
      report: [
        {
          line: {
            name: rescueName,
            quantity: 100,
            person: 'Бачурний Євген Юрійович',
            unit: 'шт.',
            priceMinor: 100000,
            matchedName: rescueName,
          },
          sheet: '70/2',
          alreadyPlaced: true,
        },
      ],
      personLocations: new Map(),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    })).rejects.toThrow(error);
    expectNoBuildMutations();
  });

  it('відхиляє небезпечну суму повторних кількостей до проведення операції', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    await expect(buildDatabase(services, ids, {
      cards: [card],
      placements: [
        { row: 10, cardKey: 'card-1', section: '1НБ', person: null, quantityMilli: Number.MAX_SAFE_INTEGER },
        { row: 20, cardKey: 'card-1', section: '1НБ', person: null, quantityMilli: 1 },
      ],
      report: [],
      personLocations: new Map(),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    })).rejects.toThrow('Кількість перевищує допустимий діапазон');
    expectNoBuildMutations();
  });

  it('передає помилку точного перетворення кількості рапорту українським контекстом', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    await expect(buildDatabase(services, ids, {
      cards: [],
      placements: [],
      report: [{
        line: {
          name: 'Набір',
          quantity: 1.0001,
          person: 'Цікал Анрій Миколайович',
          unit: 'к-т',
          priceMinor: 100,
          matchedName: 'Набір',
        },
        sheet: '75',
        alreadyPlaced: false,
      }],
      personLocations: new Map(),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    })).rejects.toThrow('Невірна кількість у рапорті');
    expectNoBuildMutations();
  });

  it.each([
    {
      caseName: 'відому особу пропущено в мапі',
      placements: [
        { row: 10, cardKey: 'card-1', section: '1НБ', person: 'Бачурний Євген Юрійович', quantityMilli: 1000 },
      ],
      personLocations: new Map<string, string>(),
      error: 'немає секції у personLocations',
    },
    {
      caseName: 'відомій особі вказано іншу секцію',
      placements: [
        { row: 10, cardKey: 'card-1', section: '1НБ', person: 'Бачурний Євген Юрійович', quantityMilli: 1000 },
      ],
      personLocations: new Map([['Бачурний Євген Юрійович', 'СКЛАД']]),
      error: 'не збігається із секцією основної таблиці',
    },
    {
      caseName: 'відсутній особі вигадано секцію',
      placements: [] as const,
      personLocations: new Map([['Бачурний Євген Юрійович', 'НБЦПП']]),
      error: 'не трапляється в основній таблиці',
    },
    {
      caseName: 'особа трапляється в кількох секціях',
      placements: [
        { row: 10, cardKey: 'card-1', section: '1НБ', person: 'Бачурний Євген Юрійович', quantityMilli: 1000 },
        { row: 11, cardKey: 'card-1', section: 'СКЛАД', person: 'Бачурний Євген Юрійович', quantityMilli: 1000 },
      ],
      personLocations: new Map([['Бачурний Євген Юрійович', '1НБ']]),
      error: 'трапляється в кількох секціях',
    },
  ])('перевіряє personLocations до першого запису: $caseName', async ({ placements, personLocations, error }) => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    await expect(buildDatabase(services, ids, {
      cards: placements.length === 0 ? [] : [card],
      placements,
      report: [{ line: reportLine, sheet: '75', alreadyPlaced: false }],
      personLocations,
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    })).rejects.toThrow(error);
    expectNoBuildMutations();
  });

  it.each([
    {
      caseName: 'повторний ключ картки',
      cards: [card, { ...card, inventoryNumber: '1014046022' }],
      placements: [],
      report: [],
      operationDate: '2026-09-15',
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      error: 'Ключ картки',
    },
    {
      caseName: 'повторний інвентарний номер',
      cards: [card, { ...card, key: 'card-2' }],
      placements: [],
      report: [],
      operationDate: '2026-09-15',
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      error: 'Інвентарний номер',
    },
    {
      caseName: 'невідомий ключ розміщення',
      cards: [card],
      placements: [{ row: 10, cardKey: 'missing', section: '1НБ', person: null, quantityMilli: 1000 }],
      report: [],
      operationDate: '2026-09-15',
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      error: 'Рядок 10 посилається на невідому картку',
    },
    {
      caseName: 'нульова кількість',
      cards: [card],
      placements: [{ row: 10, cardKey: 'card-1', section: '1НБ', person: null, quantityMilli: 0 }],
      report: [],
      operationDate: '2026-09-15',
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      error: 'Кількість має бути більшою за нуль',
    },
    {
      caseName: 'невірна дата операції',
      cards: [card],
      placements: [{ row: 10, cardKey: 'card-1', section: '1НБ', person: null, quantityMilli: 1000 }],
      report: [],
      operationDate: '2026-02-30',
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      error: 'Дата операції має бути календарною',
    },
    {
      caseName: 'порожній номер рапорту',
      cards: [],
      placements: [],
      report: [{ line: { ...reportLine, person: 'Цікал Андрій Миколайович' }, sheet: '75', alreadyPlaced: false }],
      operationDate: '2026-09-15',
      reportDocumentNumber: '   ',
      reportDocumentDate: '2026-08-07',
      error: 'Номер документа є обов’язковим',
    },
    {
      caseName: 'невірна дата рапорту',
      cards: [],
      placements: [],
      report: [{ line: { ...reportLine, person: 'Цікал Андрій Миколайович' }, sheet: '75', alreadyPlaced: false }],
      operationDate: '2026-09-15',
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-02-30',
      error: 'Дата документа має бути календарною',
    },
  ])('відхиляє детерміновано невірний input до першої мутації: $caseName', async ({
    cards,
    placements,
    report,
    operationDate,
    reportDocumentNumber,
    reportDocumentDate,
    error,
  }) => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    await expect(buildDatabase(services, ids, {
      cards,
      placements,
      report,
      personLocations: new Map(),
      reportDocumentNumber,
      reportDocumentDate,
      operationDate,
    })).rejects.toThrow(error);
    expectNoBuildMutations();
  });

  it.each([
    {
      caseName: 'невірний аркуш',
      sheets: ['69'],
      error: 'має аркуш «70/2»',
    },
    {
      caseName: 'повторна позиція',
      sheets: ['70/2', '70/2'],
      error: 'повторюється',
    },
  ])('відхиляє alreadyPlaced до першої мутації: $caseName', async ({ sheets, error }) => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);
    const rescueName = 'RESCUE SHEET, silver or gold insulating foil 210 cm x 160 cm';

    await expect(buildDatabase(services, ids, {
      cards: [{ ...card, key: 'rescue', name: rescueName, bookName: '№ 4', sheet: '68/2' }],
      placements: [],
      report: sheets.map((sheet) => ({
        line: { ...reportLine, name: rescueName, matchedName: rescueName },
        sheet,
        alreadyPlaced: true,
      })),
      personLocations: new Map(),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    })).rejects.toThrow(error);
    expectNoBuildMutations();
  });

  it('відкочує всі записи buildDatabase після пізньої помилки сховища', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);
    sqlite.exec(`
      CREATE TRIGGER test_fail_report_operation_line
      BEFORE INSERT ON operation_lines
      WHEN EXISTS (
        SELECT 1 FROM operations
        WHERE id = NEW.operation_id AND document_id IS NOT NULL
      )
      BEGIN
        SELECT RAISE(ABORT, 'test late report failure');
      END;
    `);

    await expect(buildDatabase(services, ids, {
      cards: [card],
      placements: [
        { row: 10, cardKey: 'card-1', section: '1НБ', person: 'Іваненко Іван Іванович', quantityMilli: 1000 },
      ],
      report: [{
        line: { ...reportLine, person: 'Цікал Андрій Миколайович' },
        sheet: '75',
        alreadyPlaced: false,
      }],
      personLocations: new Map([['Іваненко Іван Іванович', '1НБ']]),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    })).rejects.toThrow('Не вдалося провести надходження');

    expectNoBuildMutations();
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM statuses').get()).toEqual({ count: 3 });
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM document_types').get()).toEqual({ count: 10 });
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM operation_types').get()).toEqual({ count: 6 });
  });

  it('проводить окремі надходження двом особам на той самий рапорт', async () => {
    const services = createMigrationServices(sqlite);
    const ids = await seedConfiguration(services, MIGRATION_SEED);

    const outcome = await buildDatabase(services, ids, {
      cards: [{ ...card, key: 'main' }],
      placements: [
        { row: 10, cardKey: 'main', section: '1НБ', person: 'Іваненко Іван Іванович', quantityMilli: 1000 },
      ],
      report: [
        {
          line: { ...reportLine, person: 'Іваненко Іван Іванович' },
          sheet: '75',
          alreadyPlaced: false,
        },
        {
          line: { ...reportLine, name: 'Термометр', matchedName: 'Термометр', person: 'Цікал Андрій Миколайович' },
          sheet: '75/2',
          alreadyPlaced: false,
        },
      ],
      personLocations: new Map([['Іваненко Іван Іванович', '1НБ']]),
      reportDocumentNumber: '12/2026',
      reportDocumentDate: '2026-08-07',
      operationDate: '2026-09-15',
    });

    expect(outcome.operationCount).toBe(3);
    expect([...outcome.cardIds.keys()]).toEqual(['main', 'report:0001', 'report:0002']);
    const reportDocument = await services.documents.list({ query: '' });
    expect(reportDocument.total).toBe(1);
    const first = await services.inventory.search({ query: 'Капнограф' });
    const second = await services.inventory.search({ query: 'Термометр' });
    const firstCard = await services.inventory.getCard(first.items[0].id);
    const secondCard = await services.inventory.getCard(second.items[0].id);
    expect(firstCard?.operationHistory[0].documentId).toBe(reportDocument.items[0].id);
    expect(secondCard?.operationHistory[0].documentId).toBe(reportDocument.items[0].id);
  });
});

describe('generateReportNumber', () => {
  it.each([
    { random: 0, expected: '0000/2026' },
    { random: 0.42, expected: '4200/2026' },
    { random: 1 - Number.EPSILON, expected: '9999/2026' },
  ])('дає рівно чотири цифри для $random', ({ random, expected }) => {
    expect(generateReportNumber(() => random)).toBe(expected);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -Number.EPSILON, 1])(
    'відхиляє нескінченне або позадіапазонне випадкове значення %s',
    (random) => {
      expect(() => generateReportNumber(() => random)).toThrow(
        'Випадкове значення має бути скінченним числом від 0 до 1',
      );
    },
  );
});

describe('звірка сум міграції', () => {
  it('однакові кількість і вартість не дають розбіжностей', () => {
    const totals = [{ section: '1НБ', quantityMilli: 1000, valueMinor: 500 }];

    expect(compareTotals(totals, totals)).toEqual([]);
  });

  it('порівнює кількість і вартість за об’єднанням секцій у сталому порядку', () => {
    expect(compareTotals(
      [
        { section: '2НБ', quantityMilli: 1000, valueMinor: 500 },
        { section: '1НБ', quantityMilli: 2000, valueMinor: 700 },
      ],
      [
        { section: 'СКЛАД', quantityMilli: 3000, valueMinor: 900 },
        { section: '2НБ', quantityMilli: 999, valueMinor: 500 },
      ],
    )).toEqual([
      {
        section: '1НБ',
        expectedQuantityMilli: 2000,
        actualQuantityMilli: 0,
        expectedValueMinor: 700,
        actualValueMinor: 0,
      },
      {
        section: '2НБ',
        expectedQuantityMilli: 1000,
        actualQuantityMilli: 999,
        expectedValueMinor: 500,
        actualValueMinor: 500,
      },
      {
        section: 'СКЛАД',
        expectedQuantityMilli: 0,
        actualQuantityMilli: 3000,
        expectedValueMinor: 0,
        actualValueMinor: 900,
      },
    ]);
  });

  it.each([
    {
      side: 'очікуваних',
      expected: [
        { section: '1НБ', quantityMilli: 1000, valueMinor: 500 },
        { section: '1НБ', quantityMilli: 2000, valueMinor: 1000 },
      ],
      actual: [],
    },
    {
      side: 'фактичних',
      expected: [],
      actual: [
        { section: '1НБ', quantityMilli: 1000, valueMinor: 500 },
        { section: '1НБ', quantityMilli: 2000, valueMinor: 1000 },
      ],
    },
  ])('відхиляє повтор секції у $side підсумках', ({ expected, actual }) => {
    expect(() => compareTotals(expected, actual)).toThrow(
      'Підрозділ «1НБ» повторюється',
    );
  });

  it('expectedTotals застосовує точне округлення кожного рядка до копійки', () => {
    expect(expectedTotals([
      {
        row: 1,
        section: '1НБ',
        person: null,
        inventoryNumber: '1',
        inventoryNumberWasNumeric: false,
        name: 'A',
        bookName: null,
        sheet: null,
        unit: 'шт.',
        priceMinor: 1,
        quantityMilli: 500,
      },
      {
        row: 2,
        section: '1НБ',
        person: null,
        inventoryNumber: '2',
        inventoryNumberWasNumeric: false,
        name: 'B',
        bookName: null,
        sheet: null,
        unit: 'шт.',
        priceMinor: 250,
        quantityMilli: 2000,
      },
      {
        row: 3,
        section: 'СКЛАД',
        person: null,
        inventoryNumber: '3',
        inventoryNumberWasNumeric: false,
        name: 'C',
        bookName: null,
        sheet: null,
        unit: 'шт.',
        priceMinor: 100,
        quantityMilli: null,
      },
    ])).toEqual([
      { section: '1НБ', quantityMilli: 2500, valueMinor: 501 },
      { section: 'СКЛАД', quantityMilli: 0, valueMinor: 0 },
    ]);
  });

  it('expectedTotals відхиляє переповнення підсумку секції', () => {
    const base = {
      section: '1НБ',
      person: null,
      inventoryNumberWasNumeric: false,
      name: 'A',
      bookName: null,
      sheet: null,
      unit: 'шт.',
      quantityMilli: 1000,
    } as const;

    expect(() => expectedTotals([
      {
        ...base,
        row: 1,
        inventoryNumber: '1',
        priceMinor: Number.MAX_SAFE_INTEGER,
      },
      { ...base, row: 2, inventoryNumber: '2', priceMinor: 1 },
    ])).toThrow('Підсумок підрозділу «1НБ» перевищує безпечний числовий діапазон');
  });

  it('actualTotals розподіляє залишкову копійку між секціями як головна', () => {
    const sqlite = new BetterSqlite3(':memory:');
    try {
      sqlite.pragma('foreign_keys = ON');
      createSchema(sqlite);
      sqlite.prepare(`
        INSERT INTO inventory_items (
          id, inventory_number, name, unit, unit_price_minor
        ) VALUES ('item-1', '1', 'A', 'шт.', 1)
      `).run();
      sqlite.prepare(
        "INSERT INTO locations (id, name) VALUES ('location-a', '1НБ'), ('location-b', 'СКЛАД')",
      ).run();
      sqlite.prepare(`
        INSERT INTO balances (
          inventory_item_id, location_id, responsible_person_id, quantity_milli
        ) VALUES
          ('item-1', 'location-a', NULL, 500),
          ('item-1', 'location-b', NULL, 500)
      `).run();

      expect(actualTotals(sqlite)).toEqual([
        { section: '1НБ', quantityMilli: 500, valueMinor: 1 },
        { section: 'СКЛАД', quantityMilli: 500, valueMinor: 0 },
      ]);
    } finally {
      sqlite.close();
    }
  });

  it('додає свіжі позиції рапорту до книги й маршрутизує відсутню особу в медпункт', () => {
    expect(expectedMigrationTotals({
      workbookRows: [{
        row: 1,
        section: '1НБ',
        person: 'Іваненко Іван Іванович',
        inventoryNumber: '1',
        inventoryNumberWasNumeric: false,
        name: 'A',
        bookName: null,
        sheet: null,
        unit: 'шт.',
        priceMinor: 100,
        quantityMilli: 1000,
      }],
      placements: [{
        row: 1,
        cardKey: 'card-1',
        section: '1НБ',
        person: 'Іваненко Іван Іванович',
        quantityMilli: 1000,
      }],
      report: [
        {
          line: {
            name: 'B',
            quantity: 0.5,
            person: 'Іваненко Іван Іванович',
            unit: 'шт.',
            priceMinor: 1,
            matchedName: 'B',
          },
          sheet: '75',
          alreadyPlaced: false,
        },
        {
          line: {
            name: 'C',
            quantity: 2,
            person: 'Цікал Андрій Миколайович',
            unit: 'шт.',
            priceMinor: 100,
            matchedName: 'C',
          },
          sheet: '75/2',
          alreadyPlaced: false,
        },
        {
          line: {
            name: 'Вже рознесено',
            quantity: 99,
            person: 'Іваненко Іван Іванович',
            unit: 'шт.',
            priceMinor: 999,
            matchedName: 'Вже рознесено',
          },
          sheet: '70/2',
          alreadyPlaced: true,
        },
      ],
      personLocations: new Map([
        ['Іваненко Іван Іванович', '1НБ'],
      ]),
    })).toEqual([
      { section: '1НБ', quantityMilli: 1500, valueMinor: 101 },
      { section: 'Медичний пункт', quantityMilli: 2000, valueMinor: 200 },
    ]);
  });

  it.each([
    {
      caseName: 'пропущене відоме місце',
      placements: [{
        row: 1,
        cardKey: 'card-1',
        section: '1НБ',
        person: 'Іваненко Іван Іванович',
        quantityMilli: 1000,
      }],
      personLocations: new Map<string, string>(),
      error: 'немає секції у personLocations',
    },
    {
      caseName: 'зайве місце відсутньої особи',
      placements: [],
      personLocations: new Map([
        ['Іваненко Іван Іванович', '1НБ'],
      ]),
      error: 'не трапляється в основній таблиці',
    },
    {
      caseName: 'неоднозначне місце відомої особи',
      placements: [
        {
          row: 1,
          cardKey: 'card-1',
          section: '1НБ',
          person: 'Іваненко Іван Іванович',
          quantityMilli: 1000,
        },
        {
          row: 2,
          cardKey: 'card-1',
          section: 'СКЛАД',
          person: 'Іваненко Іван Іванович',
          quantityMilli: 1000,
        },
      ],
      personLocations: new Map([
        ['Іваненко Іван Іванович', '1НБ'],
      ]),
      error: 'трапляється в кількох секціях',
    },
  ])('перевіряє personLocations для підсумків рапорту: $caseName', ({
    placements,
    personLocations,
    error,
  }) => {
    expect(() => expectedMigrationTotals({
      workbookRows: [],
      placements,
      report: [{
        line: {
          name: 'B',
          quantity: 1,
          person: 'Іваненко Іван Іванович',
          unit: 'шт.',
          priceMinor: 100,
          matchedName: 'B',
        },
        sheet: '75',
        alreadyPlaced: false,
      }],
      personLocations,
    })).toThrow(error);
  });

  it('відхиляє неточну кількість свіжої позиції рапорту', () => {
    expect(() => expectedMigrationTotals({
      workbookRows: [],
      placements: [],
      report: [{
        line: {
          name: 'B',
          quantity: 1.0001,
          person: 'Цікал Андрій Миколайович',
          unit: 'шт.',
          priceMinor: 100,
          matchedName: 'B',
        },
        sheet: '75',
        alreadyPlaced: false,
      }],
      personLocations: new Map(),
    })).toThrow('Невірна кількість у рапорті для «B»');
  });
});

describe('перевірка цілісності міграційної бази', () => {
  let sqlite: BetterSqlite3.Database;

  beforeEach(() => {
    sqlite = new BetterSqlite3(':memory:');
    sqlite.pragma('foreign_keys = ON');
    createSchema(sqlite);
  });

  afterEach(() => {
    sqlite.close();
  });

  it('приймає чисту схему з узгодженим порожнім журналом', async () => {
    await expect(assertDatabaseIntegrity(sqlite)).resolves.toBeUndefined();
  });

  it('відхиляє залишок, якого немає в журналі', async () => {
    sqlite.prepare(`
      INSERT INTO inventory_items (
        id, inventory_number, name, unit, unit_price_minor
      ) VALUES ('item-1', '1', 'A', 'шт.', 100)
    `).run();
    sqlite.prepare(
      "INSERT INTO locations (id, name) VALUES ('location-1', '1НБ')",
    ).run();
    sqlite.prepare(`
      INSERT INTO balances (
        inventory_item_id, location_id, responsible_person_id, quantity_milli
      ) VALUES ('item-1', 'location-1', NULL, 1000)
    `).run();

    await expect(assertDatabaseIntegrity(sqlite)).rejects.toThrow(
      'залишки не збігаються з журналом',
    );
  });

  it('відхиляє порушений зовнішній ключ', async () => {
    sqlite.pragma('foreign_keys = OFF');
    sqlite.prepare(`
      INSERT INTO balances (
        inventory_item_id, location_id, responsible_person_id, quantity_milli
      ) VALUES ('missing-item', 'missing-location', NULL, 1000)
    `).run();
    sqlite.pragma('foreign_keys = ON');

    await expect(assertDatabaseIntegrity(sqlite)).rejects.toThrow(
      'порушені зовнішні ключі',
    );
  });

  it('відхиляє базу з іншим штампом схеми', async () => {
    sqlite.prepare(
      "UPDATE app_metadata SET value = '999' WHERE key = 'schema_stamp'",
    ).run();

    await expect(assertDatabaseIntegrity(sqlite)).rejects.toThrow(
      'Штамп схеми міграційної бази «999» не відповідає поточному',
    );
  });

  it('відхиляє проблему, яку повертає справжній PRAGMA integrity_check', async () => {
    sqlite.pragma('ignore_check_constraints = ON');
    sqlite.prepare(
      "INSERT INTO locations (id, name, is_active) VALUES ('broken', '1НБ', 2)",
    ).run();
    sqlite.pragma('ignore_check_constraints = OFF');

    await expect(assertDatabaseIntegrity(sqlite)).rejects.toThrow(
      'пошкоджені сторінки SQLite (CHECK constraint failed in locations)',
    );
  });
});

describe('запечатування міграційної бази', () => {
  it('відхиляє однаковий шлях бази й контейнера до запису', () => {
    const directory = mkdtempSync(join(tmpdir(), 'excel-migration-seal-'));
    const databasePath = join(directory, 'migration.sqlite');

    try {
      const fresh = new BetterSqlite3(databasePath);
      createSchema(fresh);
      fresh.close();
      const sourceBefore = readFileSync(databasePath);

      expect(() => sealDatabase({
        databasePath,
        outputPath: databasePath,
      })).toThrow(
        'Шлях контейнера має відрізнятися від шляху вихідної бази міграції',
      );
      expect(readFileSync(databasePath)).toEqual(sourceBefore);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('не переходить за символічним посиланням виходу на вихідну базу', ({ skip }) => {
    const directory = mkdtempSync(join(tmpdir(), 'excel-migration-seal-'));
    const databasePath = join(directory, 'migration.sqlite');
    const outputPath = join(directory, 'migration.pabak');

    try {
      const fresh = new BetterSqlite3(databasePath);
      createSchema(fresh);
      fresh.close();
      const sourceBefore = readFileSync(databasePath);
      try {
        symlinkSync(databasePath, outputPath);
      } catch (error) {
        if (filesystemLinksUnavailable(error)) {
          skip(`Платформа не дозволяє створити symlink: ${(error as NodeJS.ErrnoException).code}`);
        }
        throw error;
      }

      expect(() => sealDatabase({ databasePath, outputPath })).toThrow(
        'Вихідний файл резервної копії вже існує; виберіть інший шлях',
      );
      expect(readFileSync(databasePath)).toEqual(sourceBefore);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('відхиляє жорстке посилання виходу на той самий файл бази', ({ skip }) => {
    const directory = mkdtempSync(join(tmpdir(), 'excel-migration-seal-'));
    const databasePath = join(directory, 'migration.sqlite');
    const outputPath = join(directory, 'migration.pabak');

    try {
      const fresh = new BetterSqlite3(databasePath);
      createSchema(fresh);
      fresh.close();
      const sourceBefore = readFileSync(databasePath);
      try {
        linkSync(databasePath, outputPath);
      } catch (error) {
        if (filesystemLinksUnavailable(error)) {
          skip(`Платформа не дозволяє створити hardlink: ${(error as NodeJS.ErrnoException).code}`);
        }
        throw error;
      }

      expect(() => sealDatabase({ databasePath, outputPath })).toThrow(
        'Вихідний файл резервної копії вже існує; виберіть інший шлях',
      );
      expect(readFileSync(databasePath)).toEqual(sourceBefore);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('не змінює джерело, а тіло контейнера має чинний штамп і схему SQLite', () => {
    const directory = mkdtempSync(join(tmpdir(), 'excel-migration-seal-'));
    const databasePath = join(directory, 'migration.sqlite');
    const outputPath = join(directory, 'migration.pabak');
    const restoredPath = join(directory, 'restored.sqlite');

    try {
      const fresh = new BetterSqlite3(databasePath);
      createSchema(fresh);
      fresh.close();
      const sourceBefore = readFileSync(databasePath);

      sealDatabase({ databasePath, outputPath });

      expect(readFileSync(databasePath)).toEqual(sourceBefore);
      const decoded = decodeBackupContainer(readFileSync(outputPath), {
        schemaStamp: SCHEMA_STAMP,
      });
      expect(decoded.ok).toBe(true);
      if (!decoded.ok) {
        return;
      }
      writeFileSync(restoredPath, decoded.value.body);
      const restored = new BetterSqlite3(restoredPath, { readonly: true });
      try {
        expect(restored.prepare(
          "SELECT value FROM app_metadata WHERE key = 'schema_stamp'",
        ).get()).toEqual({ value: String(SCHEMA_STAMP) });
        expect(restored.prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'operations'",
        ).get()).toEqual({ name: 'operations' });
        expect(restored.pragma('integrity_check')).toEqual([
          { integrity_check: 'ok' },
        ]);
      } finally {
        restored.close();
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('називає помилку читання джерела й не створює контейнер', () => {
    const directory = mkdtempSync(join(tmpdir(), 'excel-migration-seal-'));
    const outputPath = join(directory, 'migration.pabak');

    try {
      expect(() => sealDatabase({
        databasePath: join(directory, 'missing.sqlite'),
        outputPath,
      })).toThrow('Не вдалося прочитати вихідну базу міграції');
      expect(existsSync(outputPath)).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('називає помилку запису контейнера й не змінює джерело', () => {
    const directory = mkdtempSync(join(tmpdir(), 'excel-migration-seal-'));
    const databasePath = join(directory, 'migration.sqlite');

    try {
      const fresh = new BetterSqlite3(databasePath);
      createSchema(fresh);
      fresh.close();
      const sourceBefore = readFileSync(databasePath);

      expect(() => sealDatabase({
        databasePath,
        outputPath: join(directory, 'missing', 'migration.pabak'),
      })).toThrow(
        'Не вдалося створити вихідний файл резервної копії; виберіть інший шлях',
      );
      expect(readFileSync(databasePath)).toEqual(sourceBefore);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('не змінює наявний каталог на шляху вихідного файла', () => {
    const directory = mkdtempSync(join(tmpdir(), 'excel-migration-seal-'));
    const databasePath = join(directory, 'migration.sqlite');
    const outputPath = join(directory, 'migration.pabak');

    try {
      const fresh = new BetterSqlite3(databasePath);
      createSchema(fresh);
      fresh.close();
      const sourceBefore = readFileSync(databasePath);
      mkdirSync(outputPath);

      expect(() => sealDatabase({ databasePath, outputPath })).toThrow(
        'Вихідний файл резервної копії вже існує; виберіть інший шлях',
      );
      expect(readFileSync(databasePath)).toEqual(sourceBefore);
      expect(readdirSync(directory).sort()).toEqual([
        'migration.pabak',
        'migration.sqlite',
      ]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('не замінює наявний звичайний файл контейнера', () => {
    const directory = mkdtempSync(join(tmpdir(), 'excel-migration-seal-'));
    const databasePath = join(directory, 'migration.sqlite');
    const outputPath = join(directory, 'migration.pabak');

    try {
      const fresh = new BetterSqlite3(databasePath);
      createSchema(fresh);
      fresh.close();
      const sourceBefore = readFileSync(databasePath);
      const existingOutput = Buffer.from('попередній контейнер');
      writeFileSync(outputPath, existingOutput);
      const outputIdentity = lstatSync(outputPath, { bigint: true }).ino;

      expect(() => sealDatabase({ databasePath, outputPath })).toThrow(
        'Вихідний файл резервної копії вже існує; виберіть інший шлях',
      );

      expect(readFileSync(databasePath)).toEqual(sourceBefore);
      expect(readFileSync(outputPath)).toEqual(existingOutput);
      expect(lstatSync(outputPath, { bigint: true }).ino).toBe(outputIdentity);
      expect(readdirSync(directory).sort()).toEqual([
        'migration.pabak',
        'migration.sqlite',
      ]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
