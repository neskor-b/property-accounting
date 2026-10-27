import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteHomeReader } from '../../src/infrastructure/database/home/sqlite-home-reader';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
const directories: string[] = [];

function openBareDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-home-'));
  directories.push(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  return context;
}

function openTestDatabase(): DatabaseContext {
  const context = openBareDatabase();
  seedConfiguration(context.sqlite);
  return context;
}

afterEach(() => {
  for (const context of contexts.splice(0)) context.close();
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe('home dashboard queries', () => {
  it('returns empty statistics and the configured quick actions', async () => {
    const result = await new SqliteHomeReader(openTestDatabase().sqlite).getOverview();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.code);
    const content = result.value;

    expect(content.summary).toEqual({
      positionCount: 0,
      totalValueMinor: 0,
      locationCount: 0,
      responsiblePersonCount: 0,
    });
    expect(content.distributions).toHaveLength(6);
    expect(content.distributions.every(({ groups }) => groups.length === 0)).toBe(true);
    expect(content.quickActions).toHaveLength(6);
  });

  it("sums a holder's value over all of the holder's shares", async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('item-a', 'A', 'Бронежилет', 'шт.', 100);
      INSERT INTO locations (id, name) VALUES ('location-a', 'Підрозділ А');
      INSERT INTO responsible_people (id, name) VALUES ('person-petro', 'Петро'), ('person-ivan', 'Іван');
      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
      VALUES
        ('item-a', 'location-a', 'person-petro', NULL, 1000),
        ('item-a', 'location-a', 'person-petro', '2026-10-05', 2000),
        ('item-a', 'location-a', 'person-ivan', NULL, 1000);
    `);

    const result = await new SqliteHomeReader(context.sqlite).getOverview();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.code);
    const content = result.value;

    expect(content.summary).toMatchObject({ positionCount: 1, totalValueMinor: 400 });
    expect(
      content.distributions
        .find(({ dimension }) => dimension === 'PERSON')
        ?.groups.map(({ referenceId, name, valueMinor, positionCount }) => ({
          referenceId,
          name,
          valueMinor,
          positionCount,
        }))
        .sort((a, b) => b.valueMinor - a.valueMinor),
    ).toEqual([
      { referenceId: 'person-petro', name: 'Петро', valueMinor: 300, positionCount: 1 },
      { referenceId: 'person-ivan', name: 'Іван', valueMinor: 100, positionCount: 1 },
    ]);
  });

  it('aggregates all positive holders with exact value allocation', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('item-a', 'A', 'А', 'шт.', 1), ('item-b', 'B', 'Б', 'шт.', 100);
      INSERT INTO locations (id, name) VALUES ('location-b', 'Склад Б'), ('location-a', 'Склад А');
      INSERT INTO responsible_people (id, name) VALUES ('person-a', 'Олена');
      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES
        ('item-a', 'location-b', NULL, 500),
        ('item-a', 'location-a', 'person-a', 500),
        ('item-b', 'location-a', 'person-a', 1000);
    `);

    const result = await new SqliteHomeReader(context.sqlite).getOverview();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.code);
    const content = result.value;

    expect(content.summary).toEqual({
      positionCount: 2,
      totalValueMinor: 101,
      locationCount: 2,
      responsiblePersonCount: 1,
    });
    expect(
      content.distributions
        .find(({ dimension }) => dimension === 'PERSON')
        ?.groups.map(({ referenceId, name, valueMinor, positionCount }) => ({
          referenceId,
          name,
          valueMinor,
          positionCount,
        }))
        .sort((a, b) => b.valueMinor - a.valueMinor),
    ).toEqual([
      { referenceId: 'person-a', name: 'Олена', valueMinor: 101, positionCount: 2 },
      { referenceId: null, name: 'Не закріплено', valueMinor: 0, positionCount: 1 },
    ]);
    expect(
      content.distributions
        .find(({ dimension }) => dimension === 'LOCATION')
        ?.groups.map((row) => row.valueMinor)
        .sort((a, b) => b - a),
    ).toEqual([101, 0]);
  });

  it('limits reminder groups to five while preserving total count and creation order', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO document_types (id, name, causes_movement) VALUES ('reminder-type', 'Рух', 1);
      INSERT INTO statuses (id, name) VALUES ('reminder-status', 'Оформлено');
      INSERT INTO document_type_statuses (document_type_id, status_id, sort_order)
      VALUES ('reminder-type', 'reminder-status', 0);
    `);
    for (let index = 0; index < 6; index += 1) {
      context.sqlite
        .prepare(
          `
        INSERT INTO documents (id, document_type_id, number, status_id, created_at, updated_at)
        VALUES (?, 'reminder-type', ?, 'reminder-status', ?, ?)
      `,
        )
        .run(
          `unsigned-${index}`,
          `N-${index}`,
          `2026-08-0${index + 1}T00:00:00.000Z`,
          `2026-08-0${index + 1}T00:00:00.000Z`,
        );
    }

    const result = await new SqliteHomeReader(context.sqlite).getReminders();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.code);
    const content = result.value;

    expect(content.unsignedDocuments.totalCount).toBe(6);
    expect(content.unsignedDocuments.items).toHaveLength(5);
    expect(content.unsignedDocuments.items.map((item) => item.documentId)).toEqual([
      'unsigned-5',
      'unsigned-4',
      'unsigned-3',
      'unsigned-2',
      'unsigned-1',
    ]);
  });

  it('counts nothing on a database whose configuration was never filled', async () => {
    const context = openBareDatabase();

    await expect(new SqliteHomeReader(context.sqlite).getConfigurationCounts()).resolves.toEqual({
      ok: true,
      value: {
        activeStatusCount: 0,
        activeDocumentTypeCount: 0,
        activeOperationTypeCount: 0,
        activeLocationCount: 0,
      },
    });
    await expect(new SqliteHomeReader(context.sqlite).getOverview()).resolves.toMatchObject({
      ok: true,
      value: { quickActions: [] },
    });
    await expect(
      new SqliteHomeReader(context.sqlite).getRelationships({
        primaryDimension: 'SOURCE',
        secondaryDimension: 'PERSON',
      }),
    ).resolves.toEqual({
      ok: true,
      value: { primaryDimension: 'SOURCE', secondaryDimension: 'PERSON', groups: [] },
    });
  });

  it('counts only active configuration records', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO locations (id, name) VALUES ('warehouse', 'Склад');
      UPDATE statuses SET is_active = 0 WHERE id = 'closed';
    `);

    await expect(new SqliteHomeReader(context.sqlite).getConfigurationCounts()).resolves.toEqual({
      ok: true,
      value: {
        activeStatusCount: 3,
        activeDocumentTypeCount: 6,
        activeOperationTypeCount: 6,
        activeLocationCount: 1,
      },
    });
  });
});
