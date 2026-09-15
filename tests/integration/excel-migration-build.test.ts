import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import {
  MIGRATION_SEED,
  seedConfiguration,
} from '../../tools/excel-migration/seed';
import { createMigrationServices } from '../../tools/excel-migration/migration-services';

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
