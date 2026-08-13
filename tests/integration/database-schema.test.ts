import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { getTableConfig, SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import {
  documentTypes,
  inventoryItems,
  locations,
  responsiblePeople,
  statuses,
} from '../../src/infrastructure/database/schema';
import { getDatabasePath } from '../../src/infrastructure/paths';

const testDatabaseContexts: DatabaseContext[] = [];
const testDatabaseDirectories = new Set<string>();
const databaseV1Fixture = readFileSync(
  join(process.cwd(), 'tests/integration/fixtures/database-v1.sql'),
  'utf8',
);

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

function seedInactiveActiveFlagRows(context: DatabaseContext): void {
  context.sqlite.exec(`
    INSERT INTO inventory_items
      (id, inventory_number, name, unit, unit_price_minor, is_active)
      VALUES ('inventory-active-flag', 'active-flag', 'Стіл', 'шт.', 120000, 0);
    INSERT INTO locations (id, name, is_active)
      VALUES ('location-active-flag', 'Склад', 0);
    INSERT INTO responsible_people (id, name, is_active)
      VALUES ('person-active-flag', 'Відповідальна особа', 0);
    INSERT INTO document_types (id, name, is_active)
      VALUES ('document-type-active-flag', 'Накладна', 0);
    INSERT INTO statuses (id, name, is_active)
      VALUES ('status-active-flag', 'Чернетка', 0);
  `);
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

function createDatabaseV1Fixture(path: string): void {
  const sqlite = new BetterSqlite3(path);
  try {
    sqlite.pragma('foreign_keys = ON');
    sqlite.exec(databaseV1Fixture);
  } finally {
    sqlite.close();
  }
}

function createMalformedDatabaseV3Fixture(path: string): void {
  const sqlite = new BetterSqlite3(path);
  try {
    sqlite.exec(databaseV1Fixture);
    sqlite.exec(`
      ALTER TABLE document_type_statuses ADD COLUMN is_final TEXT;
      UPDATE app_metadata SET value = '3' WHERE key = 'schema_version';
    `);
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

  it('rejects a reused inventory number even when the card is archived', () => {
    const context = openTestDatabase();
    const insertInventoryItem = context.sqlite.prepare(
      `INSERT INTO inventory_items
        (id, inventory_number, name, unit, unit_price_minor, is_active)
        VALUES (?, ?, ?, ?, ?, ?)`,
    );

    insertInventoryItem.run('archived', '10002', 'Старий стіл', 'шт.', 10000, 0);

    expect(() =>
      insertInventoryItem.run(
        'active',
        '10002',
        'Новий стіл',
        'шт.',
        12000,
        1,
      ),
    ).toThrow();
  });

  it('declares a typed boolean check for every active flag', () => {
    const activeFlagCheckContracts = [
      [
        inventoryItems,
        'inventory_is_active_boolean',
        '"inventory_items"."is_active" IN (0, 1)',
      ],
      [
        locations,
        'location_is_active_boolean',
        '"locations"."is_active" IN (0, 1)',
      ],
      [
        responsiblePeople,
        'responsible_person_is_active_boolean',
        '"responsible_people"."is_active" IN (0, 1)',
      ],
      [
        documentTypes,
        'document_type_is_active_boolean',
        '"document_types"."is_active" IN (0, 1)',
      ],
      [
        statuses,
        'status_is_active_boolean',
        '"statuses"."is_active" IN (0, 1)',
      ],
    ] as const;
    const dialect = new SQLiteSyncDialect();

    for (const [table, checkName, expectedSql] of activeFlagCheckContracts) {
      const configuredCheck = getTableConfig(table).checks.find(
        (tableCheck) => tableCheck.name === checkName,
      );
      expect.soft(configuredCheck, `${checkName} exists`).toBeDefined();
      if (configuredCheck) {
        expect.soft(dialect.sqlToQuery(configuredCheck.value).sql).toBe(expectedSql);
      }
    }
  });

  it('maps every persisted active flag to a boolean', () => {
    const context = openTestDatabase();
    seedInactiveActiveFlagRows(context);
    const readActiveFlags = () => ({
      inventoryItem: context.db
        .select({ isActive: inventoryItems.isActive })
        .from(inventoryItems)
        .get()?.isActive,
      location: context.db
        .select({ isActive: locations.isActive })
        .from(locations)
        .get()?.isActive,
      responsiblePerson: context.db
        .select({ isActive: responsiblePeople.isActive })
        .from(responsiblePeople)
        .get()?.isActive,
      documentType: context.db
        .select({ isActive: documentTypes.isActive })
        .from(documentTypes)
        .get()?.isActive,
      status: context.db
        .select({ isActive: statuses.isActive })
        .from(statuses)
        .get()?.isActive,
    });

    expect(readActiveFlags()).toEqual({
      inventoryItem: false,
      location: false,
      responsiblePerson: false,
      documentType: false,
      status: false,
    });

    context.sqlite.exec(`
      UPDATE inventory_items SET is_active = 1;
      UPDATE locations SET is_active = 1;
      UPDATE responsible_people SET is_active = 1;
      UPDATE document_types SET is_active = 1;
      UPDATE statuses SET is_active = 1;
    `);
    expect(readActiveFlags()).toEqual({
      inventoryItem: true,
      location: true,
      responsiblePerson: true,
      documentType: true,
      status: true,
    });
  });

  it('rejects non-boolean integers for every active flag', () => {
    const context = openTestDatabase();
    seedInactiveActiveFlagRows(context);
    const invalidActiveFlagUpdates = [
      context.sqlite.prepare(
        "UPDATE inventory_items SET is_active = 2 WHERE id = 'inventory-active-flag'",
      ),
      context.sqlite.prepare(
        "UPDATE locations SET is_active = 2 WHERE id = 'location-active-flag'",
      ),
      context.sqlite.prepare(
        "UPDATE responsible_people SET is_active = 2 WHERE id = 'person-active-flag'",
      ),
      context.sqlite.prepare(
        "UPDATE document_types SET is_active = 2 WHERE id = 'document-type-active-flag'",
      ),
      context.sqlite.prepare(
        "UPDATE statuses SET is_active = 2 WHERE id = 'status-active-flag'",
      ),
    ];

    for (const updateActiveFlag of invalidActiveFlagUpdates) {
      expect.soft(() => updateActiveFlag.run()).toThrow();
    }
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
      'operation_types',
      'operations',
      'responsible_people',
      'statuses',
    ]);

    const schemaMetadata = initialContext.sqlite
      .prepare('SELECT value FROM app_metadata WHERE key = ?')
      .get('schema_version');
    expect(schemaMetadata).toEqual({ value: '6' });

    initialContext.sqlite
      .prepare('INSERT INTO locations (id, name) VALUES (?, ?)')
      .run('location-a', 'Склад');
    initialContext.sqlite
      .prepare(
        `UPDATE operation_types
         SET basis_document_required = 0
         WHERE id = 'receipt-external'`,
      )
      .run();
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
    ).toEqual({ value: '6' });
    expect(
      reopenedContext.sqlite
        .prepare(
          `SELECT basis_document_required AS required
           FROM operation_types
           WHERE id = 'receipt-external'`,
        )
        .get(),
    ).toEqual({ required: 0 });
  });

  it('requires posting timestamps to match operation lifecycle state', () => {
    const context = openTestDatabase();

    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operations (id, operation_type_id, state, operation_date)
           VALUES ('posted-without-time', 'opening', 'POSTED', '2026-08-13')`,
        )
        .run(),
    ).toThrow('operation posted_at must match state');
    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operations
             (id, operation_type_id, state, operation_date, posted_at)
           VALUES
             ('timed-draft', 'opening', 'DRAFT', '2026-08-13',
              '2026-08-13T10:00:00.000Z')`,
        )
        .run(),
    ).toThrow('operation posted_at must match state');
  });

  it('upgrades a populated v1 database without losing relational data', () => {
    const databasePath = createTestDatabasePath();
    createDatabaseV1Fixture(databasePath);

    const context = openTrackedDatabase(databasePath);
    const retainedRelation = context.sqlite
      .prepare(
        `SELECT
           inventory_items.inventory_number,
           inventory_items.name AS inventory_name,
           inventory_items.unit_price_minor,
           inventory_items.book_number,
           inventory_items.sheet,
           inventory_items.created_at AS inventory_created_at,
           operations.operation_type_id,
           operations.state,
           operations.posted_at,
           operation_lines.quantity_milli AS line_quantity_milli,
           balances.quantity_milli AS balance_quantity_milli,
           locations.name AS location_name,
           responsible_people.name AS person_name
         FROM operation_lines
         JOIN operations ON operations.id = operation_lines.operation_id
         JOIN inventory_items
           ON inventory_items.id = operation_lines.inventory_item_id
         JOIN balances
           ON balances.inventory_item_id = inventory_items.id
         JOIN locations ON locations.id = balances.location_id
         JOIN responsible_people
           ON responsible_people.id = balances.responsible_person_id
         WHERE operation_lines.id = ?`,
      )
      .get('line-v1');

    expect(retainedRelation).toEqual({
      inventory_number: '10004',
      inventory_name: 'Стілець v1',
      unit_price_minor: 25000,
      book_number: '7',
      sheet: '12',
      inventory_created_at: '2026-08-01T10:20:30.000Z',
      operation_type_id: 'receipt-external',
      state: 'POSTED',
      posted_at: '2026-08-03T09:00:00.000Z',
      line_quantity_milli: 3000,
      balance_quantity_milli: 3000,
      location_name: 'Склад v1',
      person_name: 'Відповідальна особа v1',
    });
    expect(context.sqlite.pragma('foreign_key_check')).toEqual([]);
    expect(context.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(
      context.sqlite
        .prepare('SELECT value FROM app_metadata WHERE key = ?')
        .get('schema_version'),
    ).toEqual({ value: '6' });
  });

  it('refuses to certify a malformed pre-existing v4 finality column', () => {
    const databasePath = createTestDatabasePath();
    createMalformedDatabaseV3Fixture(databasePath);

    expect(() => openTrackedDatabase(databasePath)).toThrow(
      'Invalid is_final column contract',
    );

    const sqlite = new BetterSqlite3(databasePath);
    try {
      expect(
        sqlite
          .prepare("SELECT value FROM app_metadata WHERE key = 'schema_version'")
          .get(),
      ).toEqual({ value: '3' });
    } finally {
      sqlite.close();
    }
  });

  it('enforces integer storage after upgrading a v1 database', () => {
    const databasePath = createTestDatabasePath();
    createDatabaseV1Fixture(databasePath);
    const context = openTrackedDatabase(databasePath);

    expect.soft(() =>
      context.sqlite
        .prepare('UPDATE inventory_items SET unit_price_minor = ? WHERE id = ?')
        .run(25000.5, 'inventory-v1'),
    ).toThrow();
    expect.soft(() =>
      context.sqlite
        .prepare('UPDATE operation_lines SET quantity_milli = ? WHERE id = ?')
        .run(3.5, 'line-v1'),
    ).toThrow();
    expect.soft(() =>
      context.sqlite
        .prepare(
          `UPDATE balances SET quantity_milli = ?
           WHERE inventory_item_id = ?
             AND location_id = ?
             AND responsible_person_id = ?`,
        )
        .run(3.5, 'inventory-v1', 'location-v1', 'person-v1'),
    ).toThrow();
  });

  it('preserves foreign-key and uniqueness policies when upgrading v1', () => {
    const databasePath = createTestDatabasePath();
    createDatabaseV1Fixture(databasePath);
    const context = openTrackedDatabase(databasePath);

    expect.soft(() =>
      context.sqlite
        .prepare(
          `INSERT INTO inventory_items
            (id, inventory_number, name, unit, unit_price_minor)
            VALUES (?, ?, ?, ?, ?)`,
        )
        .run('inventory-duplicate', '10004', 'Дубль', 'шт.', 25000),
    ).toThrow();
    expect.soft(() =>
      context.sqlite
        .prepare(
          `INSERT INTO balances
            (inventory_item_id, location_id, responsible_person_id, quantity_milli)
            VALUES (?, ?, ?, ?)`,
        )
        .run('inventory-v1', 'location-v1', 'person-v1', 1),
    ).toThrow();

    const insertUnassignedBalance = context.sqlite.prepare(
      `INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
        VALUES (?, ?, NULL, ?)`,
    );
    insertUnassignedBalance.run('inventory-v1', 'location-v1', 1);
    expect.soft(() =>
      insertUnassignedBalance.run('inventory-v1', 'location-v1', 1),
    ).toThrow();

    expect.soft(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operation_lines
            (id, operation_id, inventory_item_id, quantity_milli)
            VALUES (?, ?, ?, ?)`,
        )
        .run('line-broken', 'missing-operation', 'inventory-v1', 1),
    ).toThrow();
    expect.soft(() =>
      context.sqlite
        .prepare(
          `INSERT INTO balances
            (inventory_item_id, location_id, responsible_person_id, quantity_milli)
            VALUES (?, ?, ?, ?)`,
        )
        .run('inventory-v1', 'missing-location', 'person-v1', 1),
    ).toThrow();

    context.sqlite
      .prepare('DELETE FROM operations WHERE id = ?')
      .run('operation-v1');
    expect(
      context.sqlite
        .prepare('SELECT COUNT(*) AS count FROM operation_lines WHERE id = ?')
        .get('line-v1'),
    ).toEqual({ count: 0 });
  });

  it('stores operation quantities as positive integer milli-units', () => {
    const context = openTestDatabase();
    seedBalanceReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO operations
          (id, operation_type_id, state, operation_date, destination_location_id)
          VALUES (?, ?, ?, ?, ?)`,
      )
      .run('operation-a', 'receipt-external', 'DRAFT', '2026-08-12', 'location-a');

    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operation_lines
            (id, operation_id, inventory_item_id, quantity_milli)
            VALUES (?, ?, ?, ?)`,
        )
        .run('line-zero', 'operation-a', 'inventory-a', 0),
    ).toThrow();
    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operation_lines
            (id, operation_id, inventory_item_id, quantity_milli)
            VALUES (?, ?, ?, ?)`,
        )
        .run('line-negative', 'operation-a', 'inventory-a', -1),
    ).toThrow();

    context.sqlite
      .prepare(
        `INSERT INTO operation_lines
          (id, operation_id, inventory_item_id, quantity_milli)
          VALUES (?, ?, ?, ?)`,
      )
      .run('line-positive', 'operation-a', 'inventory-a', 3000);
    expect(
      context.sqlite
        .prepare(
          `SELECT quantity_milli, typeof(quantity_milli) AS storage_type
           FROM operation_lines WHERE id = ?`,
        )
        .get('line-positive'),
    ).toEqual({ quantity_milli: 3000, storage_type: 'integer' });
  });

  it('rejects fractional operation quantities', () => {
    const context = openTestDatabase();
    seedBalanceReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO operations
          (id, operation_type_id, state, operation_date, destination_location_id)
          VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        'operation-fractional',
        'receipt-external',
        'DRAFT',
        '2026-08-12',
        'location-a',
      );

    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO operation_lines
            (id, operation_id, inventory_item_id, quantity_milli)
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
          (inventory_item_id, location_id, quantity_milli)
          VALUES (?, ?, ?)`,
      )
      .run('inventory-a', 'location-a', 0);
    expect(() =>
      context.sqlite
        .prepare(
          `UPDATE balances SET quantity_milli = ?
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
            (inventory_item_id, location_id, quantity_milli)
            VALUES (?, ?, ?)`,
        )
        .run('inventory-a', 'location-a', 0.5),
    ).toThrow();
  });

  describe('schema version 6', () => {
    it('seeds six operation types mapped to three primitives', () => {
      const context = openTestDatabase();
      const rows = context.sqlite
        .prepare('SELECT id, primitive FROM operation_types ORDER BY id')
        .all();

      expect(rows).toEqual([
        { id: 'issue-consumables', primitive: 'OUTGOING' },
        { id: 'issue-to-unit', primitive: 'TRANSFER' },
        { id: 'opening', primitive: 'INCOMING' },
        { id: 'receipt-external', primitive: 'INCOMING' },
        { id: 'transfer-to-other-unit', primitive: 'OUTGOING' },
        { id: 'write-off', primitive: 'OUTGOING' },
      ]);
    });

    it('rejects a fourth primitive', () => {
      const context = openTestDatabase();

      expect(() =>
        context.sqlite
          .prepare(
            `INSERT INTO operation_types (id, name, primitive, basis_document_required)
             VALUES ('bogus', 'Вигадка', 'REVALUATION', 0)`,
          )
          .run(),
      ).toThrow();
    });

    it('rejects a fractional quantity in balances', () => {
      const context = openTestDatabase();
      seedBalanceReferences(context);

      expect(() =>
        context.sqlite
          .prepare(
            `INSERT INTO balances (inventory_item_id, location_id, quantity_milli)
             VALUES ('inventory-a', 'location-a', 1.5)`,
          )
          .run(),
      ).toThrow();
    });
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
    writeSchemaVersionFixture(databasePath, '7');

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
