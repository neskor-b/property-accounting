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
      count: 3,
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

    const petroShares = sqlite
      .prepare(
        `SELECT balances.served_since AS since, balances.quantity_milli AS quantityMilli
         FROM balances
         JOIN inventory_items ON inventory_items.id = balances.inventory_item_id
         JOIN responsible_people ON responsible_people.id = balances.responsible_person_id
         WHERE inventory_items.inventory_number = '1001' AND responsible_people.name = 'Петро'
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
