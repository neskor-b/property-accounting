import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import { getDatabasePath } from '../../src/infrastructure/paths';

const testDatabaseContexts: DatabaseContext[] = [];
const testDatabaseDirectories = new Set<string>();

function createTestDatabasePath(): string {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-db-'));
  testDatabaseDirectories.add(directory);
  return join(directory, 'accounting.sqlite');
}

function openTrackedDatabase(path: string): DatabaseContext {
  const context = openDatabase(path);
  testDatabaseContexts.push(context);
  return context;
}

function openTestDatabase(): DatabaseContext {
  const path = createTestDatabasePath();
  return openTrackedDatabase(path);
}

function seedBalanceReferences(context: DatabaseContext): void {
  context.sqlite
    .prepare(
      `INSERT INTO inventory_items
        (id, inventory_number, name, unit, unit_price_minor)
        VALUES (?, ?, ?, ?, ?)`,
    )
    .run('inventory-a', '10001', 'Стіл', 'шт.', 120000);
  context.sqlite
    .prepare('INSERT INTO locations (id, name) VALUES (?, ?)')
    .run('location-a', 'Склад');
}

function writeSchemaVersionFixture(path: string, version: string): void {
  const sqlite = new BetterSqlite3(path);
  try {
    sqlite.exec(`
      CREATE TABLE app_metadata (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
    sqlite
      .prepare('INSERT INTO app_metadata (key, value) VALUES (?, ?)')
      .run('schema_version', version);
  } finally {
    sqlite.close();
  }
}

afterEach(() => {
  for (const context of testDatabaseContexts.splice(0)) {
    context.close();
  }
  for (const directory of testDatabaseDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
  testDatabaseDirectories.clear();
});

describe('database schema', () => {
  it('places the database in the injected Electron user-data directory', () => {
    expect(getDatabasePath('/var/app-data')).toBe(
      '/var/app-data/property-accounting.sqlite',
    );
  });

  it('stores inventory numbers as text and rejects duplicate active numbers', () => {
    const context = openTestDatabase();
    context.sqlite
      .prepare(
        `INSERT INTO inventory_items
          (id, inventory_number, name, unit, unit_price_minor, is_active)
          VALUES (?, ?, ?, ?, ?, 1)`,
      )
      .run('a', '11160641706814400000', 'Тренажер', 'к-т', 900000000);

    const stored = context.sqlite
      .prepare(
        `SELECT inventory_number, typeof(inventory_number) AS storage_type
         FROM inventory_items WHERE id = ?`,
      )
      .get('a') as { inventory_number: string; storage_type: string };

    expect(stored).toEqual({
      inventory_number: '11160641706814400000',
      storage_type: 'text',
    });
    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO inventory_items
            (id, inventory_number, name, unit, unit_price_minor, is_active)
            VALUES (?, ?, ?, ?, ?, 1)`,
        )
        .run('b', '11160641706814400000', 'Дубль', 'к-т', 900000000),
    ).toThrow();
  });

  it('allows an archived inventory number to be reused by an active item', () => {
    const context = openTestDatabase();
    const insertInventoryItem = context.sqlite.prepare(
      `INSERT INTO inventory_items
        (id, inventory_number, name, unit, unit_price_minor, is_active)
        VALUES (?, ?, ?, ?, ?, ?)`,
    );

    insertInventoryItem.run('archived', '10002', 'Старий стіл', 'шт.', 10000, 1);
    context.sqlite
      .prepare('UPDATE inventory_items SET is_active = 0 WHERE id = ?')
      .run('archived');

    expect(() =>
      insertInventoryItem.run(
        'active',
        '10002',
        'Новий стіл',
        'шт.',
        12000,
        1,
      ),
    ).not.toThrow();
  });

  it('rejects fractional inventory prices', () => {
    const context = openTestDatabase();

    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO inventory_items
            (id, inventory_number, name, unit, unit_price_minor)
            VALUES (?, ?, ?, ?, ?)`,
        )
        .run('fractional-price', '10003', 'Шафа', 'шт.', 125.5),
    ).toThrow();
  });

  it('creates the complete schema and preserves it when the database is reopened', () => {
    const databasePath = createTestDatabasePath();
    const initialContext = openTrackedDatabase(databasePath);

    const tableNames = initialContext.sqlite
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name`,
      )
      .all()
      .map((row) => (row as { name: string }).name);
    expect(tableNames).toEqual([
      'app_metadata',
      'balances',
      'document_links',
      'document_type_statuses',
      'document_types',
      'documents',
      'inventory_items',
      'locations',
      'operation_lines',
      'operations',
      'responsible_people',
      'statuses',
    ]);

    const schemaMetadata = initialContext.sqlite
      .prepare('SELECT value FROM app_metadata WHERE key = ?')
      .get('schema_version');
    expect(schemaMetadata).toEqual({ value: '1' });

    initialContext.sqlite
      .prepare('INSERT INTO locations (id, name) VALUES (?, ?)')
      .run('location-a', 'Склад');
    initialContext.close();

    const reopenedContext = openTrackedDatabase(databasePath);
    expect(
      reopenedContext.sqlite
        .prepare('SELECT name FROM locations WHERE id = ?')
        .get('location-a'),
    ).toEqual({ name: 'Склад' });
    expect(
      reopenedContext.sqlite
        .prepare('SELECT value FROM app_metadata WHERE key = ?')
        .get('schema_version'),
    ).toEqual({ value: '1' });
  });

  it('stores operation quantities as positive integer units', () => {
    const context = openTestDatabase();
    seedBalanceReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO operations
          (id, kind, state, operation_date, destination_location_id)
          VALUES (?, ?, ?, ?, ?)`,
      )
      .run('operation-a', 'RECEIPT', 'DRAFT', '2026-08-12', 'location-a');

    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operation_lines
            (id, operation_id, inventory_item_id, quantity)
            VALUES (?, ?, ?, ?)`,
        )
        .run('line-zero', 'operation-a', 'inventory-a', 0),
    ).toThrow();
    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operation_lines
            (id, operation_id, inventory_item_id, quantity)
            VALUES (?, ?, ?, ?)`,
        )
        .run('line-negative', 'operation-a', 'inventory-a', -1),
    ).toThrow();

    context.sqlite
      .prepare(
        `INSERT INTO operation_lines
          (id, operation_id, inventory_item_id, quantity)
          VALUES (?, ?, ?, ?)`,
      )
      .run('line-positive', 'operation-a', 'inventory-a', 3);
    expect(
      context.sqlite
        .prepare(
          `SELECT quantity, typeof(quantity) AS storage_type
           FROM operation_lines WHERE id = ?`,
        )
        .get('line-positive'),
    ).toEqual({ quantity: 3, storage_type: 'integer' });
  });

  it('rejects fractional operation quantities', () => {
    const context = openTestDatabase();
    seedBalanceReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO operations
          (id, kind, state, operation_date, destination_location_id)
          VALUES (?, ?, ?, ?, ?)`,
      )
      .run('operation-fractional', 'RECEIPT', 'DRAFT', '2026-08-12', 'location-a');

    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operation_lines
            (id, operation_id, inventory_item_id, quantity)
            VALUES (?, ?, ?, ?)`,
        )
        .run(
          'line-fractional',
          'operation-fractional',
          'inventory-a',
          1.5,
        ),
    ).toThrow();
  });

  it('allows zero balances and rejects negative balances', () => {
    const context = openTestDatabase();
    seedBalanceReferences(context);

    context.sqlite
      .prepare(
        `INSERT INTO balances
          (inventory_item_id, location_id, quantity)
          VALUES (?, ?, ?)`,
      )
      .run('inventory-a', 'location-a', 0);
    expect(() =>
      context.sqlite
        .prepare(
          `UPDATE balances SET quantity = ?
           WHERE inventory_item_id = ? AND location_id = ?`,
        )
        .run(-1, 'inventory-a', 'location-a'),
    ).toThrow();
  });

  it('rejects fractional balances', () => {
    const context = openTestDatabase();
    seedBalanceReferences(context);

    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO balances
            (inventory_item_id, location_id, quantity)
            VALUES (?, ?, ?)`,
        )
        .run('inventory-a', 'location-a', 0.5),
    ).toThrow();
  });

  it.each(['1junk', '01', '1.0', ' 1'])(
    'rejects noncanonical schema version metadata %j',
    (schemaVersion) => {
      const databasePath = createTestDatabasePath();
      writeSchemaVersionFixture(databasePath, schemaVersion);

      expect(() => openTrackedDatabase(databasePath)).toThrow();
    },
  );

  it('rejects a schema version newer than this application supports', () => {
    const databasePath = createTestDatabasePath();
    writeSchemaVersionFixture(databasePath, '2');

    expect(() => openTrackedDatabase(databasePath)).toThrow();
  });

  it('configures foreign keys and full-durability WAL settings', () => {
    const context = openTestDatabase();

    expect(context.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(context.sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(context.sqlite.pragma('synchronous', { simple: true })).toBe(2);
    expect(context.sqlite.pragma('busy_timeout', { simple: true })).toBe(5000);
  });
});
