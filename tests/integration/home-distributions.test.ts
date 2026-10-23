import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { createInventory, inventoryCard } from '../support/create-inventory';
import { SqliteHomeReader } from '../../src/infrastructure/database/home/sqlite-home-reader';

let context: DatabaseContext | undefined;
let directory: string | undefined;
afterEach(() => {
  context?.close();
  if (directory) rmSync(directory, { recursive: true, force: true });
});

it('reconciles six distributions across service shares and retains zero-price positions', async () => {
  directory = mkdtempSync(join(tmpdir(), 'home-distributions-'));
  context = openDatabase(join(directory, 'accounting.sqlite'));
  context.sqlite.exec(`
    INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
    VALUES ('a', 'A', 'А', 'шт.', 1), ('b', 'B', 'Б', 'шт.', 0);
    INSERT INTO locations (id, name) VALUES ('a', 'Склад А'), ('b', 'Склад Б');
    INSERT INTO responsible_people (id, name) VALUES ('p', 'Петро');
    INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
    VALUES ('a', 'a', 'p', NULL, 333),
           ('a', 'a', 'p', '2026-10-01', 333),
           ('a', 'b', NULL, '2026-10-02', 334),
           ('b', 'a', NULL, NULL, 1000);
  `);
  const result = await new SqliteHomeReader(context.sqlite).getOverview();
  if (!result.ok) throw new Error(result.error.code);
  expect(result.value.summary).toEqual({
    positionCount: 2,
    totalValueMinor: 1,
    locationCount: 2,
    responsiblePersonCount: 1,
  });
  const card = await inventoryCard(createInventory(context.sqlite), 'a');
  expect(card?.holderDistribution.reduce((sum, share) => sum + share.valueMinor, 0)).toBe(1);
  const locationDistribution = result.value.distributions.find(
    ({ dimension }) => dimension === 'LOCATION',
  );
  for (const group of locationDistribution?.groups ?? []) {
    expect(group.valueMinor).toBe(
      card?.holderDistribution
        .filter((share) => share.locationId === group.referenceId)
        .reduce((sum, share) => sum + share.valueMinor, 0) ?? 0,
    );
  }
  const warehouseA = locationDistribution?.groups.find(({ referenceId }) => referenceId === 'a');
  expect(warehouseA?.children).toEqual(
    expect.arrayContaining([
      { key: 'p', referenceId: 'p', name: 'Петро', valueMinor: 1, positionCount: 1 },
      { key: 'MISSING', referenceId: null, name: 'Не закріплено', valueMinor: 0, positionCount: 1 },
    ]),
  );
  for (const location of locationDistribution?.groups ?? []) {
    expect(location.children?.reduce((sum, person) => sum + person.valueMinor, 0)).toBe(
      location.valueMinor,
    );
  }
  expect(result.value.distributions.map(({ dimension }) => dimension)).toEqual([
    'SOURCE',
    'CATEGORY',
    'BOOK',
    'LOCATION',
    'PERSON',
    'SERVICE',
  ]);
  for (const distribution of result.value.distributions) {
    expect(distribution.groups.reduce((sum, group) => sum + group.valueMinor, 0)).toBe(1);
  }
  expect(
    result.value.distributions.find(({ dimension }) => dimension === 'SOURCE')?.groups,
  ).toEqual([
    { key: 'MISSING', referenceId: null, name: 'Не зазначено', valueMinor: 1, positionCount: 2 },
  ]);
  expect(
    result.value.distributions.find(({ dimension }) => dimension === 'SERVICE')?.groups,
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: 'STORED', positionCount: 2 }),
      expect.objectContaining({ key: 'IN_SERVICE', positionCount: 1 }),
    ]),
  );
});

it('returns ten operations by creation time even when the latest operation is backdated', async () => {
  directory = mkdtempSync(join(tmpdir(), 'home-recent-'));
  context = openDatabase(join(directory, 'accounting.sqlite'));
  context.sqlite.exec(
    `INSERT INTO operation_types (id, name, primitive) VALUES ('incoming', 'Надходження', 'INCOMING')`,
  );
  for (let index = 0; index < 11; index += 1) {
    context.sqlite
      .prepare(
        `INSERT INTO operations (id, operation_type_id, operation_date, state, created_at)
      VALUES (?, 'incoming', ?, 'DRAFT', ?)`,
      )
      .run(
        String(index),
        index === 10 ? '2020-01-01' : '2026-10-01',
        `2026-10-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
      );
  }
  context.sqlite.exec(
    `UPDATE operations SET updated_at = '2026-12-31T00:00:00.000Z' WHERE id = '0'`,
  );
  const result = await new SqliteHomeReader(context.sqlite).getRecentOperations();
  if (!result.ok) throw new Error(result.error.code);
  expect(result.value.map(({ operationId }) => operationId)).toEqual([
    '10',
    '9',
    '8',
    '7',
    '6',
    '5',
    '4',
    '3',
    '2',
    '1',
  ]);
  expect(result.value[0]).toMatchObject({
    operationDate: '2020-01-01',
    documentId: null,
    state: 'DRAFT',
  });
});

it('keeps inactive references with balances and omits empty references and zero balances', async () => {
  directory = mkdtempSync(join(tmpdir(), 'home-inactive-'));
  context = openDatabase(join(directory, 'accounting.sqlite'));
  context.sqlite.exec(`
    INSERT INTO inventory_sources (id, name, is_active) VALUES ('old', 'Старе джерело', 0), ('empty', 'Порожнє', 1);
    INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
    VALUES ('a', 'A', 'А', 'шт.', 100), ('zero', 'Z', 'Нуль', 'шт.', 100);
    INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES ('a', 'old');
    INSERT INTO locations (id, name) VALUES ('a', 'Склад А');
    INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
    VALUES ('a', 'a', NULL, NULL, 1000), ('zero', 'a', NULL, NULL, 0);
  `);
  const result = await new SqliteHomeReader(context.sqlite).getOverview();
  if (!result.ok) throw new Error(result.error.code);
  expect(result.value.summary.positionCount).toBe(1);
  expect(
    result.value.distributions.find(({ dimension }) => dimension === 'SOURCE')?.groups,
  ).toEqual([
    { key: 'old', referenceId: 'old', name: 'Старе джерело', valueMinor: 100, positionCount: 1 },
  ]);
});

it('returns a typed overflow instead of an unsafe total', async () => {
  directory = mkdtempSync(join(tmpdir(), 'home-overflow-'));
  context = openDatabase(join(directory, 'accounting.sqlite'));
  context.sqlite.exec(`
    INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
    VALUES ('a', 'A', 'А', 'шт.', 9007199254740991);
    INSERT INTO locations (id, name) VALUES ('a', 'Склад А');
    INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, quantity_milli)
    VALUES ('a', 'a', NULL, 2000);
  `);
  await expect(new SqliteHomeReader(context.sqlite).getOverview()).resolves.toMatchObject({
    ok: false,
    error: { code: 'CATALOG_VALUE_OVERFLOW' },
  });
});
