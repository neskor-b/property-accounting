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

  it('migrates a stamp-7 database adding empty source tables and keeping every card', () => {
    createSchema5Database(sqlite);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 7),
    );
    expect(readSchemaStamp(sqlite)).toBe(7);
    sqlite.exec(`INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor,
      is_active, created_at, updated_at) VALUES ('item-1', 'INV-1', 'Шафа', 'шт', 100, 1, 'x', 'x');`);
    migrateSchema(sqlite, schemaMigrations);
    expect(readSchemaStamp(sqlite)).toBe(SCHEMA_STAMP);
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM inventory_sources').get()).toEqual({ c: 0 });
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM inventory_item_sources').get()).toEqual({
      c: 0,
    });
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM inventory_items').get()).toEqual({ c: 1 });
  });

  it('migrates a stamp-8 database renaming the card number and its template field kind', () => {
    createSchema5Database(sqlite);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 8),
    );
    expect(readSchemaStamp(sqlite)).toBe(8);
    sqlite.exec(`
      INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
        VALUES ('item-1', 'INV-1', 'Шафа', 'шт', 100);
      INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256,
        created_at, updated_at)
        VALUES ('tpl-1', 'Акт', 'act.docx', x'00', 'sha', '2026-01-01', '2026-01-01');
      INSERT INTO document_template_field_kinds (template_id, list_name, field_name, kind)
        VALUES ('tpl-1', '', 'Номер', 'INVENTORY_NUMBER'),
               ('tpl-1', 'Позиції', 'Назва', 'INVENTORY_NAME');
    `);

    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 9),
    );

    expect(readSchemaStamp(sqlite)).toBe(9);
    expect(
      sqlite.prepare('SELECT id, nomenclature_number AS number FROM inventory_items').all(),
    ).toEqual([{ id: 'item-1', number: 'INV-1' }]);
    expect(
      sqlite
        .prepare(
          'SELECT list_name, field_name, kind FROM document_template_field_kinds ORDER BY list_name',
        )
        .all(),
    ).toEqual([
      { list_name: '', field_name: 'Номер', kind: 'INVENTORY_NOMENCLATURE_NUMBER' },
      { list_name: 'Позиції', field_name: 'Назва', kind: 'INVENTORY_NAME' },
    ]);
    expect(() =>
      sqlite.exec(
        "INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor) VALUES ('item-2', 'INV-1', 'Стіл', 'шт', 100)",
      ),
    ).toThrow(/UNIQUE/u);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
  });

  it('migrates a stamp-9 database adding a nullable unique inventory number', () => {
    createSchema5Database(sqlite);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 9),
    );
    expect(readSchemaStamp(sqlite)).toBe(9);
    sqlite.exec(`
      INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
        VALUES ('item-1', '000125', 'Шафа', 'шт', 100), ('item-2', 'INV-2', 'Стіл', 'шт', 100);
      INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256,
        created_at, updated_at)
        VALUES ('tpl-1', 'Акт', 'act.docx', x'00', 'sha', '2026-01-01', '2026-01-01');
      INSERT INTO document_template_field_kinds (template_id, list_name, field_name, kind)
        VALUES ('tpl-1', '', 'Номер', 'INVENTORY_NOMENCLATURE_NUMBER');
    `);

    migrateSchema(sqlite, schemaMigrations);

    expect(readSchemaStamp(sqlite)).toBe(SCHEMA_STAMP);
    expect(
      sqlite
        .prepare(
          'SELECT id, nomenclature_number AS nomenclature, inventory_number AS inventory FROM inventory_items ORDER BY id',
        )
        .all(),
    ).toEqual([
      { id: 'item-1', nomenclature: '000125', inventory: null },
      { id: 'item-2', nomenclature: 'INV-2', inventory: null },
    ]);
    sqlite.exec(
      "INSERT INTO inventory_items (id, nomenclature_number, inventory_number, name, unit, unit_price_minor) VALUES ('item-3', 'N3', NULL, 'А', 'шт', 1), ('item-4', 'N4', NULL, 'Б', 'шт', 1), ('item-5', 'N5', 'X', 'В', 'шт', 1)",
    );
    expect(() =>
      sqlite.exec(
        "INSERT INTO inventory_items (id, nomenclature_number, inventory_number, name, unit, unit_price_minor) VALUES ('item-6', 'N6', 'X', 'Г', 'шт', 1)",
      ),
    ).toThrow(/UNIQUE/u);
    expect(sqlite.prepare('SELECT kind FROM document_template_field_kinds').all()).toEqual([
      { kind: 'INVENTORY_NOMENCLATURE_NUMBER' },
    ]);
    sqlite.exec(
      "INSERT INTO document_template_field_kinds (template_id, list_name, field_name, kind) VALUES ('tpl-1', '', 'Інв', 'INVENTORY_NUMBER')",
    );
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
  });

  it('moves the basis requirement onto the list of a stamp-10 database', () => {
    createSchema5Database(sqlite);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 10),
    );
    expect(readSchemaStamp(sqlite)).toBe(10);
    sqlite.exec(`
      INSERT INTO document_types (id, name, causes_movement, requires_number, requires_document_date,
        requires_register, requires_register_entry_number)
        VALUES ('dt-1', 'Акт', 1, 0, 0, 0, 0), ('dt-2', 'Накладна', 1, 0, 0, 0, 0),
               ('dt-3', 'Відомість', 1, 0, 0, 0, 0);
      INSERT INTO operation_types (id, name, primitive, basis_document_required)
        VALUES ('type-a', 'А', 'INCOMING', 1), ('type-b', 'Б', 'OUTGOING', 1),
               ('type-c', 'В', 'TRANSFER', 0);
      INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
        VALUES ('type-a', 'dt-1'), ('type-b', 'dt-1'), ('type-b', 'dt-2'), ('type-c', 'dt-3');
    `);

    migrateSchema(sqlite, schemaMigrations);

    expect(
      sqlite
        .prepare(
          `SELECT operation_type_id AS typeId, document_type_id AS documentTypeId, is_required AS required
           FROM operation_type_document_types ORDER BY operation_type_id, document_type_id`,
        )
        .all(),
    ).toEqual([
      { typeId: 'type-a', documentTypeId: 'dt-1', required: 1 },
      { typeId: 'type-b', documentTypeId: 'dt-1', required: 0 },
      { typeId: 'type-b', documentTypeId: 'dt-2', required: 0 },
      { typeId: 'type-c', documentTypeId: 'dt-3', required: 0 },
    ]);
    expect(
      sqlite
        .prepare("SELECT name FROM pragma_table_info('operation_types') WHERE name = ?")
        .all('basis_document_required'),
    ).toEqual([]);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
  });

  const basisFixtureSql = `
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад');
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('item-1', 'N1', 'Стіл', 'шт.', 100);
    INSERT INTO statuses (id, name) VALUES ('drafted', 'Оформлено');
    INSERT INTO document_type_statuses (document_type_id, status_id, sort_order)
      VALUES ('dt-1', 'drafted', 0);
    INSERT INTO documents (id, document_type_id, status_id) VALUES ('doc-1', 'dt-1', 'drafted');
    INSERT INTO operations (id, operation_type_id, state, operation_date, document_id, posted_at,
      destination_location_id)
      VALUES ('op-1', 'type-a', 'POSTED', '2026-01-10', 'doc-1', '2026-01-10T10:00:00.000Z', 'loc-1'),
             ('op-2', 'type-a', 'DRAFT', '2026-01-11', NULL, NULL, 'loc-1');
    INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli)
      VALUES ('line-1', 'op-1', 'item-1', 1000), ('line-2', 'op-2', 'item-1', 1000);
  `;
  const basisRows = () =>
    sqlite
      .prepare(
        'SELECT operation_id AS operationId, document_id AS documentId FROM operation_basis_documents',
      )
      .all();
  const operationColumns = () =>
    sqlite
      .prepare("SELECT name FROM pragma_table_info('operations') WHERE name = 'document_id'")
      .all();

  it('moves operation basis documents into their own table', () => {
    createSchema5Database(sqlite);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 11),
    );
    expect(readSchemaStamp(sqlite)).toBe(11);
    sqlite.exec(`
      INSERT INTO document_types (id, name, causes_movement, requires_number, requires_document_date,
        requires_register, requires_register_entry_number)
        VALUES ('dt-1', 'Акт', 1, 0, 0, 0, 0);
      INSERT INTO operation_types (id, name, primitive) VALUES ('type-a', 'А', 'INCOMING');
      ${basisFixtureSql}
    `);
    const before = counts(sqlite);

    migrateSchema(sqlite, schemaMigrations);

    expect(readSchemaStamp(sqlite)).toBe(SCHEMA_STAMP);
    expect(basisRows()).toEqual([{ operationId: 'op-1', documentId: 'doc-1' }]);
    expect(operationColumns()).toEqual([]);
    expect(counts(sqlite)).toEqual(before);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    const fresh = new BetterSqlite3(':memory:');
    createSchema(fresh);
    expect(normalizedSchema(sqlite)).toEqual(normalizedSchema(fresh));
    fresh.close();
  });

  it('restores a populated stamp-12 database without rewriting singles or operation bases', () => {
    createSchema5Database(sqlite);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 10),
    );
    sqlite.exec(`INSERT INTO document_types (id, name) VALUES ('dt-1', 'Акт');
      INSERT INTO operation_types (id, name, primitive, basis_document_required) VALUES ('type-a', 'Рух', 'INCOMING', 1);
      INSERT INTO operation_type_document_types (operation_type_id, document_type_id) VALUES ('type-a', 'dt-1');
      ${basisFixtureSql}`);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 12),
    );
    expect(readSchemaStamp(sqlite)).toBe(12);
    const before = {
      counts: counts(sqlite),
      bases: basisRows(),
      singles: sqlite.prepare('SELECT * FROM operation_type_document_types').all(),
    };
    createSchema(sqlite);
    expect(readSchemaStamp(sqlite)).toBe(SCHEMA_STAMP);
    expect({
      counts: counts(sqlite),
      bases: basisRows(),
      singles: sqlite.prepare('SELECT * FROM operation_type_document_types').all(),
    }).toEqual(before);
    expect(sqlite.prepare('SELECT * FROM operation_type_basis_groups').all()).toEqual([]);
    sqlite.exec(`INSERT INTO operation_type_basis_groups VALUES ('type-a', 'g', 'Підстава');
      INSERT INTO operation_type_basis_group_types VALUES ('type-a', 'g', 'dt-1');`);
    sqlite.exec("INSERT INTO document_types (id, name) VALUES ('dt-unused', 'Інший акт')");
    expect(() =>
      sqlite.exec(
        "INSERT INTO operation_type_basis_group_types VALUES ('type-a', 'missing', 'dt-unused')",
      ),
    ).toThrow('FOREIGN KEY constraint failed');
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    sqlite.exec("DELETE FROM operation_type_basis_groups WHERE id = 'g'");
    expect(sqlite.prepare('SELECT * FROM operation_type_basis_group_types').all()).toEqual([]);
    const fresh = new BetterSqlite3(':memory:');
    createSchema(fresh);
    expect(normalizedSchema(sqlite)).toEqual(normalizedSchema(fresh));
    fresh.close();
  });

  it('restores a stamp-10 backup with its basis documents and required flag', () => {
    createSchema5Database(sqlite);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from < 10),
    );
    expect(readSchemaStamp(sqlite)).toBe(10);
    sqlite.exec(`
      INSERT INTO document_types (id, name, causes_movement, requires_number, requires_document_date,
        requires_register, requires_register_entry_number)
        VALUES ('dt-1', 'Акт', 1, 0, 0, 0, 0);
      INSERT INTO operation_types (id, name, primitive, basis_document_required)
        VALUES ('type-a', 'А', 'INCOMING', 1);
      INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
        VALUES ('type-a', 'dt-1');
      ${basisFixtureSql}
    `);

    createSchema(sqlite);

    expect(readSchemaStamp(sqlite)).toBe(SCHEMA_STAMP);
    expect(basisRows()).toEqual([{ operationId: 'op-1', documentId: 'doc-1' }]);
    expect(
      sqlite
        .prepare(
          'SELECT document_type_id AS documentTypeId, is_required AS required FROM operation_type_document_types',
        )
        .all(),
    ).toEqual([{ documentTypeId: 'dt-1', required: 1 }]);
    expect(operationColumns()).toEqual([]);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    const fresh = new BetterSqlite3(':memory:');
    createSchema(fresh);
    expect(normalizedSchema(sqlite)).toEqual(normalizedSchema(fresh));
    fresh.close();
  });

  it('migrates a stamp-6 database keeping its bindings and generated documents', () => {
    createSchema5Database(sqlite);
    migrateSchema(
      sqlite,
      schemaMigrations.filter((step) => step.from === 5),
    );
    expect(readSchemaStamp(sqlite)).toBe(6);
    sqlite.exec(`
      INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256,
        created_at, updated_at)
        VALUES ('tpl-1', 'Акт', 'act.docx', x'00FF0D0A', 'sha', '2026-01-01', '2026-01-01');
      INSERT INTO document_template_inventory_attribute_fields
        (template_id, list_name, field_name, attribute)
        VALUES ('tpl-1', '', 'Категорія', 'CATEGORY'),
               ('tpl-1', '', 'Строк', 'SERVICE_TERM'),
               ('tpl-1', 'Позиції', 'Строк', 'SERVICE_TERM');
      INSERT INTO generated_documents (id, template_id, template_name, title, file_name,
        file_bytes, input_values, created_at, updated_at)
        VALUES ('gen-1', 'tpl-1', 'Акт', 'Акт 1', 'act.docx', x'0A0B', '{"Строк":"1 рік"}',
          '2026-01-02', '2026-01-02');
    `);
    const attributeRows = () =>
      sqlite
        .prepare(
          'SELECT template_id, list_name, field_name, attribute FROM document_template_inventory_attribute_fields ORDER BY list_name, field_name',
        )
        .all();
    const documentRows = () =>
      sqlite
        .prepare('SELECT hex(file_bytes) AS bytes, input_values FROM generated_documents; ')
        .all();
    const templateBytes = () =>
      sqlite.prepare('SELECT hex(source_bytes) AS bytes FROM document_templates').all();
    const before = {
      attributes: attributeRows(),
      documents: documentRows(),
      template: templateBytes(),
    };

    createSchema(sqlite);

    expect(readSchemaStamp(sqlite)).toBe(SCHEMA_STAMP);
    expect(SCHEMA_STAMP).toBe(14);
    expect({
      attributes: attributeRows(),
      documents: documentRows(),
      template: templateBytes(),
    }).toEqual(before);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    sqlite
      .prepare(
        "INSERT INTO document_template_inventory_attribute_fields (template_id, list_name, field_name, attribute) VALUES ('tpl-1', '', 'Початок', 'SERVICE_START')",
      )
      .run();
    sqlite.prepare("DELETE FROM document_templates WHERE id = 'tpl-1'").run();
    expect(attributeRows()).toEqual([]);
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
    expect([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(isSupportedSchemaStamp)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });
});
