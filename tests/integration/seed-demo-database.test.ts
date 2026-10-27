import { checkFixtureBalances, createOperationFixture } from '../support/operation-fixture';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createInventory, searchInventory } from '../support/create-inventory';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { seedDemoDatabase } from '../support/seed-demo-database';
import { decodeBackupContainer } from '../../src/infrastructure/backup/backup-container';

const directories: string[] = [];
const contexts: DatabaseContext[] = [];

afterEach(() => {
  for (const context of contexts.splice(0)) context.close();
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe('seedDemoDatabase', () => {
  it('also creates a backup container that can be restored by the application', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'property-accounting-seed-'));
    directories.push(directory);
    const databasePath = join(directory, 'demo.sqlite');
    await seedDemoDatabase({ databasePath, today: '2026-10-06' });
    const decoded = decodeBackupContainer(readFileSync(`${databasePath}.pabak`), {
      supportsSchemaStamp: (stamp) => stamp === SCHEMA_STAMP,
    });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) throw new Error(decoded.error.reason);
    const restoredPath = join(directory, 'restored.sqlite');
    writeFileSync(restoredPath, decoded.value.body);
    const restored = openDatabase(restoredPath);
    contexts.push(restored);
    expect(await checkFixtureBalances(createOperationFixture(restored.sqlite))).toMatchObject({
      ok: true,
      value: { wasConsistent: true },
    });
    expect(restored.sqlite.prepare('SELECT COUNT(*) AS count FROM inventory_items').get()).toEqual({
      count: 6,
    });
    await expect(seedDemoDatabase({ databasePath, today: '2026-10-06' })).rejects.toThrow(
      'Файл уже існує',
    );
  });
  it('builds a consistent database with shares in storage and in service', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'property-accounting-seed-'));
    directories.push(directory);
    const databasePath = join(directory, 'demo.sqlite');

    await seedDemoDatabase({ databasePath, today: '2026-10-06' });

    const context = openDatabase(databasePath);
    contexts.push(context);
    const { sqlite } = context;

    const check = await checkFixtureBalances(createOperationFixture(sqlite));
    expect(check.ok && check.value.wasConsistent).toBe(true);

    expect(
      sqlite
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM inventory_items) AS inventoryItems,
             (SELECT COUNT(*) FROM locations) AS locations,
             (SELECT COUNT(*) FROM responsible_people) AS people,
             (SELECT COUNT(*) FROM accounting_books) AS books,
             (SELECT COUNT(*) FROM inventory_categories) AS categories,
             (SELECT COUNT(*) FROM inventory_sources) AS sources,
             (SELECT COUNT(*) FROM statuses) AS statuses,
             (SELECT COUNT(*) FROM document_types) AS documentTypes,
             (SELECT COUNT(*) FROM document_registers) AS registers,
             (SELECT COUNT(*) FROM documents) AS documents,
             (SELECT COUNT(*) FROM operations WHERE state = 'DRAFT') AS draftOperations`,
        )
        .get(),
    ).toEqual({
      inventoryItems: 6,
      locations: 3,
      people: 2,
      books: 2,
      categories: 3,
      sources: 2,
      statuses: 3,
      documentTypes: 2,
      registers: 1,
      documents: 2,
      draftOperations: 1,
    });
    expect(
      (
        sqlite
          .prepare("SELECT COUNT(*) AS count FROM operations WHERE state = 'POSTED'")
          .get() as { count: number }
      ).count,
    ).toBeGreaterThanOrEqual(5);

    const names = (table: string): unknown[] =>
      sqlite.prepare(`SELECT name FROM ${table} ORDER BY name`).all();
    expect(names('locations')).toEqual([
      { name: 'Медичний пункт' },
      { name: 'Навчальний клас' },
      { name: 'Основний склад' },
    ]);
    expect(names('responsible_people')).toEqual([
      { name: 'Андрій Бондар' },
      { name: 'Олена Коваль' },
    ]);
    expect(names('accounting_books')).toEqual([
      { name: 'Книга №1' },
      { name: 'Книга №2' },
    ]);
    expect(names('inventory_categories')).toEqual([
      { name: 'Засоби захисту' },
      { name: 'Медицина' },
      { name: 'Обладнання' },
    ]);
    expect(names('inventory_sources')).toEqual([
      { name: 'Благодійна допомога' },
      { name: 'Закупівля' },
    ]);
    expect(names('statuses')).toEqual([
      { name: 'Закрито' },
      { name: 'Оформлено' },
      { name: 'Підписано' },
    ]);

    expect(
      sqlite
        .prepare(
          `SELECT document_types.name, COUNT(document_type_statuses.status_id) AS routeLength
           FROM document_types
           LEFT JOIN document_type_statuses
             ON document_type_statuses.document_type_id = document_types.id
           GROUP BY document_types.id
           ORDER BY document_types.name`,
        )
        .all(),
    ).toEqual([
      { name: 'Акт приймання-передачі', routeLength: 3 },
      { name: 'Наказ', routeLength: 3 },
    ]);
    expect(
      sqlite
        .prepare(
          `SELECT documents.number, documents.is_signed AS isSigned,
                  document_type_statuses.is_final AS isFinal
           FROM documents
           JOIN document_type_statuses
             ON document_type_statuses.document_type_id = documents.document_type_id
            AND document_type_statuses.status_id = documents.status_id
           ORDER BY documents.number`,
        )
        .all(),
    ).toEqual([
      { number: '12', isSigned: 1, isFinal: 1 },
      { number: '7', isSigned: 0, isFinal: 0 },
    ]);
    expect(
      sqlite
        .prepare(
          `SELECT
             COUNT(DISTINCT location_id) AS locations,
             COUNT(DISTINCT responsible_person_id) AS people,
             COUNT(DISTINCT CASE WHEN served_since IS NULL THEN inventory_item_id END) AS storedItems,
             COUNT(DISTINCT CASE WHEN served_since IS NOT NULL THEN inventory_item_id END) AS serviceItems
           FROM balances
           WHERE quantity_milli > 0`,
        )
        .get(),
    ).toEqual({ locations: 3, people: 2, storedItems: 6, serviceItems: 2 });

    const petroShares = sqlite
      .prepare(
        `SELECT balances.served_since AS since, balances.quantity_milli AS quantityMilli
         FROM balances
         JOIN inventory_items ON inventory_items.id = balances.inventory_item_id
         JOIN responsible_people ON responsible_people.id = balances.responsible_person_id
         WHERE inventory_items.nomenclature_number = '1001' AND responsible_people.name = 'Олена Коваль'
           AND balances.served_since IS NOT NULL
         ORDER BY balances.served_since`,
      )
      .all();
    expect(petroShares).toEqual([
      { since: '2026-09-29', quantityMilli: 10_000 },
      { since: '2026-10-06', quantityMilli: 10_000 },
    ]);

    const vest = await searchInventory(createInventory(sqlite), {
      query: '1001',
      state: 'ALL',
      limit: 1,
    });
    expect(vest.items[0]?.serviceState).toMatchObject({
      kind: 'PARTIAL',
      inServiceMilli: 20_000,
      totalMilli: 25_000,
    });

    const stamp = sqlite.prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'").get();
    expect(stamp).toEqual({ value: String(SCHEMA_STAMP) });
  });
});
