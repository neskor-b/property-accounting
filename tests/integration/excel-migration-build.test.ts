import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import {
  MIGRATION_SEED,
  seedConfiguration,
} from '../../tools/excel-migration/seed';
import { createMigrationServices } from '../../tools/excel-migration/migration-services';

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
