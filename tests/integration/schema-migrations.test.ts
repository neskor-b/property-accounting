import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSchema, SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import {
  isSupportedSchemaStamp,
  migrateSchema,
  OLDEST_MIGRATABLE_STAMP,
  readSchemaStamp,
  schemaMigrations,
} from '../../src/infrastructure/database/schema-migrations';
import { createSchema5Database } from '../support/schema-5-database';

const normalizedSchema = (sqlite: BetterSqlite3.Database) =>
  (
    sqlite
      .prepare(
        "SELECT type, name, tbl_name AS tableName, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
      )
      .all() as { type: string; name: string; tableName: string; sql: string | null }[]
  ).map((row) => ({
    ...row,
    sql:
      row.sql
        ?.replace(/\s+/g, ' ')
        .replace(/ IF NOT EXISTS/gi, '')
        .trim() ?? null,
  }));

const countedTables = [
  'locations',
  'responsible_people',
  'operations',
  'operation_lines',
  'balances',
  'document_templates',
  'document_template_roles',
  'generated_documents',
];

const counts = (sqlite: BetterSqlite3.Database) =>
  Object.fromEntries(
    countedTables.map((table) => [
      table,
      (sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count,
    ]),
  );

describe('schema migrations', () => {
  let sqlite: BetterSqlite3.Database;

  beforeEach(() => {
    sqlite = new BetterSqlite3(':memory:');
    sqlite.pragma('foreign_keys = ON');
  });

  afterEach(() => {
    sqlite.close();
  });

  it('migrates a stamp-5 database to the current baseline schema', () => {
    const migrated = new BetterSqlite3(':memory:');
    createSchema5Database(migrated);
    createSchema(migrated);
    const fresh = new BetterSqlite3(':memory:');
    createSchema(fresh);
    expect(normalizedSchema(migrated)).toEqual(normalizedSchema(fresh));
    expect(readSchemaStamp(migrated)).toBe(SCHEMA_STAMP);
    migrated.close();
    fresh.close();
  });

  it('keeps every row and every reference of a populated stamp-5 database', () => {
    createSchema5Database(sqlite);
    sqlite.exec(`
      INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад');
      INSERT INTO responsible_people (id, name) VALUES ('person-1', 'Іваненко І. І.');
      INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
        VALUES ('item-1', '101', 'Стіл', 'шт.', 100000);
      INSERT INTO operation_types (id, name, primitive) VALUES ('type-1', 'Надходження', 'INCOMING');
      INSERT INTO operations (id, operation_type_id, state, operation_date, posted_at,
        destination_location_id, destination_person_id)
        VALUES ('op-1', 'type-1', 'POSTED', '2026-01-10', '2026-01-10T10:00:00.000Z',
          'loc-1', 'person-1');
      INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli)
        VALUES ('line-1', 'op-1', 'item-1', 1000);
      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, quantity_milli)
        VALUES ('item-1', 'loc-1', 'person-1', 1000);
      INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256,
        created_at, updated_at)
        VALUES ('tpl-1', 'Акт', 'act.docx', x'00', 'sha', '2026-01-01', '2026-01-01');
      INSERT INTO document_template_roles (id, template_id, list_name, name, name_folded, kind,
        created_at)
        VALUES ('role-1', 'tpl-1', 'rows', 'Особа', 'особа', 'PERSON', '2026-01-01');
      INSERT INTO generated_documents (id, template_id, template_name, title, file_name,
        file_bytes, input_values, created_at, updated_at)
        VALUES ('gen-1', 'tpl-1', 'Акт', 'Акт 1', 'act.docx', x'00', '{}', '2026-01-02',
          '2026-01-02');
    `);
    const before = counts(sqlite);
    expect(before.operations).toBe(1);
    createSchema(sqlite);
    expect(counts(sqlite)).toEqual(before);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
  });

  it('leaves the stamp and the schema unchanged when a step fails', () => {
    createSchema5Database(sqlite);
    const before = normalizedSchema(sqlite);
    expect(() =>
      migrateSchema(sqlite, [
        { from: 5, sql: 'CREATE TABLE half_done (a TEXT); CREATE TABLE broken (' },
      ]),
    ).toThrow();
    expect(readSchemaStamp(sqlite)).toBe(5);
    expect(normalizedSchema(sqlite)).toEqual(before);
  });

  it('chains the steps from OLDEST_MIGRATABLE_STAMP to SCHEMA_STAMP without gaps', () => {
    expect(schemaMigrations.map((step) => step.from)).toEqual(
      Array.from(
        { length: SCHEMA_STAMP - OLDEST_MIGRATABLE_STAMP },
        (_, index) => OLDEST_MIGRATABLE_STAMP + index,
      ),
    );
  });

  it('supports exactly the stamps the chain brings to the current schema', () => {
    expect([4, 5, 6, 7].map(isSupportedSchemaStamp)).toEqual([false, true, true, false]);
  });
});
