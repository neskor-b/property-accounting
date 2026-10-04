import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import {
  createSchema,
  SCHEMA_STAMP,
} from '../../src/infrastructure/database/create-schema';
import { getDatabasePath } from '../../src/infrastructure/paths';
import { seedConfiguration } from '../support/seed-configuration';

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

function openBareDatabase(): DatabaseContext {
  const path = createTestDatabasePath();
  return openTrackedDatabase(path);
}

function openTestDatabase(): DatabaseContext {
  const context = openBareDatabase();
  seedConfiguration(context.sqlite);
  return context;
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
    INSERT INTO accounting_books (id, name, is_active)
      VALUES ('book-active-flag', 'Книга', 0);
    INSERT INTO document_registers (id, name, is_active)
      VALUES ('register-active-flag', 'Журнал', 0);
    INSERT INTO inventory_categories (id, name, is_active)
      VALUES ('category-active-flag', 'Меблі', 0);
    INSERT INTO responsible_person_attributes (id, name, name_folded, sort_order, is_active, created_at, updated_at)
      VALUES ('attribute-active-flag', 'Звання', 'звання', 1, 0, 'now', 'now');
  `);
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
  it('creates document templates without a layout column', () => {
    const database = openBareDatabase();
    const columns = database.sqlite.prepare('PRAGMA table_info(document_templates)').all() as { name: string }[];
    expect(columns.map((column) => column.name)).toEqual([
      'id', 'name', 'source_file_name', 'source_bytes', 'source_sha256', 'created_at', 'updated_at',
    ]);
  });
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

  it('maps every persisted active flag to a boolean', () => {
    const context = openTestDatabase();
    seedInactiveActiveFlagRows(context);
    const seededActiveFlagRows = [
      ['inventory_items', 'inventory-active-flag'],
      ['locations', 'location-active-flag'],
      ['responsible_people', 'person-active-flag'],
      ['document_types', 'document-type-active-flag'],
      ['statuses', 'status-active-flag'],
    ] as const;
    const readActiveFlag = (table: string, id: string): boolean =>
      Boolean(
        (
          context.sqlite
            .prepare(`SELECT is_active FROM ${table} WHERE id = ?`)
            .get(id) as { is_active: number }
        ).is_active,
      );

    for (const [table, id] of seededActiveFlagRows) {
      expect.soft(readActiveFlag(table, id), `${table} inactive`).toBe(false);
    }

    for (const [table] of seededActiveFlagRows) {
      context.sqlite.exec(`UPDATE ${table} SET is_active = 1`);
    }

    for (const [table, id] of seededActiveFlagRows) {
      expect.soft(readActiveFlag(table, id), `${table} active`).toBe(true);
    }
  });

  it('rejects non-boolean integers for every active flag', () => {
    const context = openTestDatabase();
    seedInactiveActiveFlagRows(context);
    const tablesWithActiveFlag = (
      context.sqlite
        .prepare(
          "SELECT name FROM sqlite_master " +
            "WHERE type = 'table' AND sql LIKE '%is_active%' ORDER BY name",
        )
        .all() as { name: string }[]
    ).map((row) => row.name);

    expect(tablesWithActiveFlag.length).toBeGreaterThan(0);
    for (const table of tablesWithActiveFlag) {
      expect
        .soft(
          () =>
            context.sqlite.prepare(`UPDATE ${table} SET is_active = 2`).run(),
          table,
        )
        .toThrow();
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

  it('rejects an inventory book id absent from accounting_books', () => {
    const context = openTestDatabase();

    expect(() =>
      context.sqlite
        .prepare(
          `INSERT INTO inventory_items
            (id, inventory_number, name, unit, unit_price_minor, book_id)
            VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run('inventory-bad-book', '10004', 'Стелаж', 'шт.', 1000, 'no-such-book'),
    ).toThrow();
  });

  it('creates the complete schema and preserves it when the database is reopened', () => {
    const databasePath = createTestDatabasePath();
    const initialContext = openTrackedDatabase(databasePath);
    seedConfiguration(initialContext.sqlite);

    const tableNames = initialContext.sqlite
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name`,
      )
      .all()
      .map((row) => (row as { name: string }).name);
    expect(tableNames).toEqual([
      'accounting_books',
      'app_metadata',
      'balances',
      'document_links',
      'document_registers',
      'document_tags',
      'document_template_field_cases',
      'document_template_field_kinds',
      'document_template_field_roles',
      'document_template_inventory_attribute_fields',
      'document_template_person_attribute_fields',
      'document_template_roles',
      'document_templates',
      'document_type_statuses',
      'document_types',
      'documents',
      'generated_documents',
      'inventory_categories',
      'inventory_document_links',
      'inventory_item_categories',
      'inventory_item_service_starts',
      'inventory_items',
      'locations',
      'operation_lines',
      'operation_tags',
      'operation_type_document_types',
      'operation_types',
      'operations',
      'responsible_people',
      'responsible_person_attribute_values',
      'responsible_person_attributes',
      'responsible_person_attributes_hidden_in_table',
      'responsible_person_genders',
      'statuses',
    ]);

    const schemaMetadata = initialContext.sqlite
      .prepare('SELECT value FROM app_metadata WHERE key = ?')
      .get('schema_stamp');
    expect(schemaMetadata).toEqual({ value: String(SCHEMA_STAMP) });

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
        .get('schema_stamp'),
    ).toEqual({ value: String(SCHEMA_STAMP) });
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

  it('rejects TEXT and unknown values in document template field kinds', () => {
    const context = openTestDatabase();
    context.sqlite.prepare(`INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
      VALUES ('t', 'Акт', 'a.docx', x'00', 'd', 'now', 'now')`).run();
    const insert = context.sqlite.prepare("INSERT INTO document_template_field_kinds (template_id, list_name, field_name, kind) VALUES ('t', '', 'ПІБ', ?)");

    expect(() => insert.run('TEXT')).toThrow(/CHECK/);
    expect(() => insert.run('FOO')).toThrow(/CHECK/);
    expect(insert.run('DATE').changes).toBe(1);
  });

  it('stores person roles only', () => {
    const context = openTestDatabase();
    context.sqlite.prepare(`INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
      VALUES ('t', 'Акт', 'a.docx', x'00', 'd', 'now', 'now')`).run();
    const insert = context.sqlite.prepare("INSERT INTO document_template_roles (id, template_id, list_name, name, name_folded, kind, created_at) VALUES (?, 't', '', 'Здав', 'здав', ?, 'now')");

    expect(() => insert.run('r1', 'OTHER')).toThrow(/CHECK/);
    expect(() => insert.run('r3', 'INVENTORY')).toThrow(/CHECK/);
    expect(insert.run('r2', 'PERSON').changes).toBe(1);
  });

  it('deletes roles and field roles with their template', () => {
    const context = openTestDatabase();
    context.sqlite.prepare(`INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
      VALUES ('t', 'Акт', 'a.docx', x'00', 'd', 'now', 'now')`).run();
    context.sqlite.prepare("INSERT INTO document_template_roles (id, template_id, list_name, name, name_folded, kind, created_at) VALUES ('r1', 't', '', 'Здав', 'здав', 'PERSON', 'now')").run();
    context.sqlite.prepare("INSERT INTO document_template_field_roles (template_id, list_name, field_name, role_id) VALUES ('t', '', 'ПІБ', 'r1')").run();

    context.sqlite.prepare("DELETE FROM document_templates WHERE id = 't'").run();

    expect(context.sqlite.prepare('SELECT COUNT(*) AS total FROM document_template_roles').get()).toEqual({ total: 0 });
    expect(context.sqlite.prepare('SELECT COUNT(*) AS total FROM document_template_field_roles').get()).toEqual({ total: 0 });
  });

  it('rejects NOMINATIVE and unknown values in document template field cases', () => {
    const context = openTestDatabase();
    context.sqlite.prepare(`INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
      VALUES ('t', 'Акт', 'a.docx', x'00', 'd', 'now', 'now')`).run();
    const insert = context.sqlite.prepare("INSERT INTO document_template_field_cases (template_id, list_name, field_name, grammatical_case) VALUES ('t', '', 'ПІБ', ?)");

    expect(() => insert.run('NOMINATIVE')).toThrow(/CHECK/);
    expect(() => insert.run('FOO')).toThrow(/CHECK/);
    expect(insert.run('DATIVE').changes).toBe(1);
  });

  it('adds document template tables to an existing stamped database', () => {
    const databasePath = createTestDatabasePath();
    const original = openTrackedDatabase(databasePath);
    original.sqlite.exec('DROP TABLE responsible_person_attributes_hidden_in_table; DROP TABLE responsible_person_attribute_values; DROP TABLE responsible_person_genders; DROP TABLE responsible_person_attributes; DROP TABLE document_template_field_roles; DROP TABLE document_template_roles; DROP TABLE document_template_person_attribute_fields; DROP TABLE document_template_field_cases; DROP TABLE document_template_field_kinds; DROP TABLE generated_documents; DROP TABLE document_templates;');
    original.close();

    const reopened = openTrackedDatabase(databasePath);
    const tables = reopened.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('document_template_field_cases', 'document_template_field_kinds', 'document_template_field_roles', 'document_template_person_attribute_fields', 'document_template_roles', 'document_templates', 'generated_documents', 'responsible_person_attribute_values', 'responsible_person_attributes', 'responsible_person_attributes_hidden_in_table', 'responsible_person_genders') ORDER BY name").all();
    expect(tables).toEqual([{ name: 'document_template_field_cases' }, { name: 'document_template_field_kinds' }, { name: 'document_template_field_roles' }, { name: 'document_template_person_attribute_fields' }, { name: 'document_template_roles' }, { name: 'document_templates' }, { name: 'generated_documents' }, { name: 'responsible_person_attribute_values' }, { name: 'responsible_person_attributes' }, { name: 'responsible_person_attributes_hidden_in_table' }, { name: 'responsible_person_genders' }]);
    expect(reopened.sqlite.prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'").get()).toEqual({ value: String(SCHEMA_STAMP) });
  });

  it('adds the inventory attribute tables to an existing stamp-2 database', () => {
    const databasePath = createTestDatabasePath();
    const original = openTrackedDatabase(databasePath);
    original.sqlite.exec('DROP TABLE inventory_item_service_starts; DROP TABLE inventory_item_categories; DROP TABLE inventory_categories;');
    original.close();

    const reopened = openTrackedDatabase(databasePath);
    const tables = reopened.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('inventory_categories', 'inventory_item_categories', 'inventory_item_service_starts') ORDER BY name").all();
    expect(tables).toEqual([{ name: 'inventory_categories' }, { name: 'inventory_item_categories' }, { name: 'inventory_item_service_starts' }]);
    expect(reopened.sqlite.prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'").get()).toEqual({ value: '2' });
  });

  it('moves manual terms into service starts once', () => {
    const databasePath = createTestDatabasePath();
    const original = openTrackedDatabase(databasePath);
    original.sqlite.exec(`
      DROP TABLE inventory_item_service_starts;
      CREATE TABLE inventory_item_service_overrides (
        inventory_item_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
        period_start_date TEXT NOT NULL,
        served_since_date TEXT NOT NULL
      );
      INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
        VALUES ('item-1', 'INV-1', 'Стіл', 'шт', 100);
      INSERT INTO inventory_item_service_overrides (inventory_item_id, period_start_date, served_since_date)
        VALUES ('item-1', '2026-01-01', '2024-10-04');
    `);
    original.close();

    const starts = "SELECT inventory_item_id, period_start_date, served_since_date FROM inventory_item_service_starts";
    const oldTable = "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'inventory_item_service_overrides'";
    const expectedStarts = [{ inventory_item_id: 'item-1', period_start_date: '2026-01-01', served_since_date: '2024-10-04' }];
    const reopened = openTrackedDatabase(databasePath);
    expect(reopened.sqlite.prepare(starts).all()).toEqual(expectedStarts);
    expect(reopened.sqlite.prepare(oldTable).all()).toEqual([]);
    reopened.close();

    const again = openTrackedDatabase(databasePath);
    expect(again.sqlite.prepare(starts).all()).toEqual(expectedStarts);
    expect(again.sqlite.prepare(oldTable).all()).toEqual([]);
    expect(again.sqlite.prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'").get()).toEqual({ value: '2' });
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
    it('leaves every configuration table empty for the user to fill', () => {
      const context = openBareDatabase();
      const countOf = (table: string) =>
        (context.sqlite.prepare(`SELECT COUNT(*) AS rows FROM ${table}`).get() as { rows: number }).rows;

      expect({
        operationTypes: countOf('operation_types'),
        documentTypes: countOf('document_types'),
        statuses: countOf('statuses'),
        documentTypeStatuses: countOf('document_type_statuses'),
        operationTypeDocumentTypes: countOf('operation_type_document_types'),
      }).toEqual({
        operationTypes: 0,
        documentTypes: 0,
        statuses: 0,
        documentTypeStatuses: 0,
        operationTypeDocumentTypes: 0,
      });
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

  it('configures foreign keys and full-durability WAL settings', () => {
    const context = openTestDatabase();

    expect(context.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(context.sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(context.sqlite.pragma('synchronous', { simple: true })).toBe(2);
    expect(context.sqlite.pragma('busy_timeout', { simple: true })).toBe(5000);
  });
});

describe('baseline schema', () => {
  it('creates every table, index and trigger in one pass', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);

    const names = (sqlite
      .prepare("SELECT name FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name")
      .all() as { name: string }[]).map((row) => row.name);

    expect(names).toEqual(expect.arrayContaining([
      'accounting_books',
      'balances',
      'document_links',
      'document_registers',
      'document_type_statuses',
      'document_types',
      'documents',
      'inventory_items',
      'locations',
      'operation_lines',
      'operation_type_document_types',
      'operation_types',
      'operations',
      'responsible_people',
      'statuses',
      'balance_named_holder_unique',
      'balance_unassigned_holder_unique',
      'inventory_number_unique',
      'operation_type_name_unique',
      'operation_posted_at_insert_valid',
      'operation_posted_at_update_valid',
    ]));
    sqlite.close();
  });

  it('accounting_books table has required columns with correct defaults and constraints', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);

    const schema = sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'accounting_books'")
      .get() as { sql: string } | undefined;

    expect(schema).toBeDefined();
    expect(schema?.sql).toContain('id TEXT PRIMARY KEY NOT NULL');
    expect(schema?.sql).toContain('name TEXT NOT NULL');
    expect(schema?.sql).toContain('is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))');
    expect(schema?.sql).toContain("created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");
    expect(schema?.sql).toContain("updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");

    sqlite.close();
  });

  it('document_registers table has required columns with correct defaults and constraints', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);

    const schema = sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'document_registers'")
      .get() as { sql: string } | undefined;

    expect(schema).toBeDefined();
    expect(schema?.sql).toContain('id TEXT PRIMARY KEY NOT NULL');
    expect(schema?.sql).toContain('name TEXT NOT NULL');
    expect(schema?.sql).toContain('is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))');
    expect(schema?.sql).toContain("created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");
    expect(schema?.sql).toContain("updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");

    sqlite.close();
  });

  it('stamps the schema and is idempotent on reopen', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);
    createSchema(sqlite);

    const stamp = sqlite
      .prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'")
      .get() as { value: string } | undefined;

    expect(stamp?.value).toBe(String(SCHEMA_STAMP));
    sqlite.close();
  });

  it('refuses to open a database stamped by a newer application', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);
    sqlite
      .prepare("UPDATE app_metadata SET value = ? WHERE key = 'schema_stamp'")
      .run(String(SCHEMA_STAMP + 1));

    expect(() => createSchema(sqlite)).toThrow(/несумісн/);
    sqlite.close();
  });

  it('declares a boolean check for every active flag', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);

    const tablesWithActiveFlag = (sqlite
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND sql LIKE '%is_active%'")
      .all() as { name: string; sql: string }[]);

    expect(tablesWithActiveFlag.length).toBeGreaterThan(0);
    for (const table of tablesWithActiveFlag) {
      expect(table.sql, table.name).toMatch(/is_active IN \(0, 1\)/);
    }
    sqlite.close();
  });
});

describe('document configuration', () => {
  function open(): BetterSqlite3.Database {
    const sqlite = new BetterSqlite3(':memory:');
    sqlite.pragma('foreign_keys = ON');
    createSchema(sqlite);
    seedConfiguration(sqlite);
    return sqlite;
  }

  it('fixture document types mark only the request as not causing movement', () => {
    const sqlite = open();
    const rows = sqlite
      .prepare('SELECT id, name, causes_movement AS causesMovement FROM document_types ORDER BY id')
      .all() as { id: string; name: string; causesMovement: number }[];

    expect(rows).toHaveLength(6);
    expect(rows.filter((row) => row.causesMovement === 0)).toEqual([
      { id: 'request', name: 'Заявка', causesMovement: 0 },
    ]);
    sqlite.close();
  });

  it('a fixture route has four steps with exactly one final status', () => {
    const sqlite = open();
    const rows = sqlite
      .prepare(`SELECT document_type_id AS documentTypeId,
                       COUNT(*) AS steps,
                       SUM(is_final) AS finals
                FROM document_type_statuses
                GROUP BY document_type_id`)
      .all() as { documentTypeId: string; steps: number; finals: number }[];

    expect(rows).toHaveLength(6);
    for (const row of rows) {
      expect(row.steps, row.documentTypeId).toBe(4);
      expect(row.finals, row.documentTypeId).toBe(1);
    }
    sqlite.close();
  });

  it('the fixture basis document allowlist covers the five operation types that need one', () => {
    const sqlite = open();
    const rows = sqlite
      .prepare(`SELECT operation_type_id AS operationTypeId, document_type_id AS documentTypeId
                FROM operation_type_document_types
                ORDER BY operation_type_id, document_type_id`)
      .all();

    expect(rows).toEqual([
      { operationTypeId: 'issue-consumables', documentTypeId: 'distribution-sheet' },
      { operationTypeId: 'issue-to-unit', documentTypeId: 'demand-invoice' },
      { operationTypeId: 'receipt-external', documentTypeId: 'expense-invoice' },
      { operationTypeId: 'receipt-external', documentTypeId: 'transfer-act' },
      { operationTypeId: 'transfer-to-other-unit', documentTypeId: 'transfer-act' },
      { operationTypeId: 'write-off', documentTypeId: 'write-off-act' },
    ]);
    sqlite.close();
  });

  it('accepts a document without a number and without a date', () => {
    const sqlite = open();
    sqlite
      .prepare(`INSERT INTO documents (id, document_type_id, status_id)
                VALUES ('doc-1', 'distribution-sheet', 'drafted')`)
      .run();

    const row = sqlite
      .prepare('SELECT number, document_date AS documentDate, is_signed AS isSigned FROM documents WHERE id = ?')
      .get('doc-1');

    expect(row).toEqual({ number: null, documentDate: null, isSigned: 0 });
    sqlite.close();
  });

  it('stores the registration entry number as free text but the register as a reference', () => {
    const sqlite = open();
    sqlite.exec(`INSERT INTO document_registers (id, name) VALUES ('register-outgoing', 'Журнал вихідних')`);
    sqlite
      .prepare(`INSERT INTO documents (id, document_type_id, status_id, register_id, register_entry_number, registered_on)
                VALUES ('doc-2', 'demand-invoice', 'drafted', 'register-outgoing', '17/б', '2026-08-14')`)
      .run();

    expect(
      sqlite.prepare('SELECT register_id AS registerId, register_entry_number AS entry FROM documents WHERE id = ?').get('doc-2'),
    ).toEqual({ registerId: 'register-outgoing', entry: '17/б' });
    sqlite.close();
  });

  it('rejects a document register id absent from document_registers', () => {
    const sqlite = open();

    expect(() =>
      sqlite
        .prepare(`INSERT INTO documents (id, document_type_id, status_id, register_id)
                  VALUES ('doc-bad-register', 'demand-invoice', 'drafted', 'no-such-register')`)
        .run(),
    ).toThrow();
    sqlite.close();
  });

  it('rejects a non-boolean signed flag', () => {
    const sqlite = open();
    expect(() =>
      sqlite
        .prepare(`INSERT INTO documents (id, document_type_id, status_id, is_signed)
                  VALUES ('doc-3', 'demand-invoice', 'drafted', 2)`)
        .run(),
    ).toThrow();
    sqlite.close();
  });

  it('rejects an allowlist row that points at a missing document type', () => {
    const sqlite = open();
    expect(() =>
      sqlite
        .prepare(`INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
                  VALUES ('write-off', 'no-such-type')`)
        .run(),
    ).toThrow();
    sqlite.close();
  });

  it('rejects the same allowlist pair twice', () => {
    const sqlite = open();
    expect(() =>
      sqlite
        .prepare(`INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
                  VALUES ('write-off', 'write-off-act')`)
        .run(),
    ).toThrow();
    sqlite.close();
  });
});
