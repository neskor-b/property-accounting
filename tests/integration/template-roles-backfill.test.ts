import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { backfillTemplateRoles } from '../../src/infrastructure/database/backfill-template-roles';
import { createSchema } from '../../src/infrastructure/database/create-schema';

const databases: BetterSqlite3.Database[] = [];

function database(): BetterSqlite3.Database {
  const sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  sqlite.prepare(`INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
    VALUES ('t', 'Акт', 'a.docx', x'00', 'd', 'now', 'now')`).run();
  sqlite.prepare(`INSERT INTO responsible_person_attributes (id, name, name_folded, sort_order, is_active, created_at, updated_at)
    VALUES ('rank', 'Звання', 'звання', 1, 1, 'now', 'now')`).run();
  databases.push(sqlite);
  return sqlite;
}

function run(sqlite: BetterSqlite3.Database): void {
  let next = 0;
  backfillTemplateRoles({ sqlite, createId: () => `role-${++next}-${Math.random()}`, now: () => '2026-10-02T09:00:00.000Z' });
}

function kind(sqlite: BetterSqlite3.Database, list: string, name: string, value: string): void {
  sqlite.prepare("INSERT INTO document_template_field_kinds (template_id, list_name, field_name, kind) VALUES ('t', ?, ?, ?)").run(list, name, value);
}

function roles(sqlite: BetterSqlite3.Database): { list: string; name: string; kind: string }[] {
  return sqlite.prepare('SELECT list_name AS list, name, kind FROM document_template_roles ORDER BY list_name, name').all() as { list: string; name: string; kind: string }[];
}

function bindings(sqlite: BetterSqlite3.Database): { list: string; field: string; role: string }[] {
  return sqlite.prepare(`SELECT f.list_name AS list, f.field_name AS field, r.name AS role
    FROM document_template_field_roles f JOIN document_template_roles r ON r.id = f.role_id ORDER BY f.list_name, f.field_name`)
    .all() as { list: string; field: string; role: string }[];
}

afterEach(() => {
  for (const sqlite of databases.splice(0)) sqlite.close();
});

describe('backfillTemplateRoles', () => {
  it('gives every unbound person field its own role named after the field', () => {
    const sqlite = database();
    kind(sqlite, '', 'ПІБ_здав', 'RESPONSIBLE_PERSON');
    sqlite.prepare("INSERT INTO document_template_person_attribute_fields (template_id, list_name, field_name, attribute_id) VALUES ('t', '', 'Звання_здав', 'rank')").run();

    run(sqlite);

    expect(roles(sqlite)).toEqual([
      { list: '', name: 'ПІБ_здав', kind: 'PERSON' },
      { list: '', name: 'Звання_здав', kind: 'PERSON' },
    ].sort((a, b) => a.name.localeCompare(b.name)));
    expect(bindings(sqlite)).toEqual([
      { list: '', field: 'ПІБ_здав', role: 'ПІБ_здав' },
      { list: '', field: 'Звання_здав', role: 'Звання_здав' },
    ].sort((a, b) => a.field.localeCompare(b.field)));
  });

  it('creates no role for inventory fields', () => {
    const sqlite = database();
    kind(sqlite, '', 'Назва', 'INVENTORY_NAME');
    kind(sqlite, 'Позиції', 'Ціна', 'INVENTORY_PRICE');

    run(sqlite);

    expect(roles(sqlite)).toEqual([]);
    expect(bindings(sqlite)).toEqual([]);
  });

  it('removes inventory roles and their bindings left by an earlier build, keeping the fields', () => {
    // A database opened by a build that still had inventory roles: its schema accepted the kind.
    const sqlite = new BetterSqlite3(':memory:');
    databases.push(sqlite);
    sqlite.pragma('foreign_keys = ON');
    sqlite.exec(`
      CREATE TABLE document_template_roles (id TEXT PRIMARY KEY NOT NULL, template_id TEXT NOT NULL, list_name TEXT NOT NULL,
        name TEXT NOT NULL, name_folded TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE document_template_field_roles (template_id TEXT NOT NULL, list_name TEXT NOT NULL, field_name TEXT NOT NULL,
        role_id TEXT NOT NULL REFERENCES document_template_roles(id) ON DELETE CASCADE, PRIMARY KEY (template_id, list_name, field_name));
      CREATE TABLE document_template_field_kinds (template_id TEXT NOT NULL, list_name TEXT NOT NULL, field_name TEXT NOT NULL, kind TEXT NOT NULL);
      CREATE TABLE document_template_person_attribute_fields (template_id TEXT NOT NULL, list_name TEXT NOT NULL, field_name TEXT NOT NULL, attribute_id TEXT NOT NULL);
      INSERT INTO document_template_roles VALUES ('inv', 't', 'Позиції', 'Майно', 'майно', 'INVENTORY', 'now'), ('p', 't', '', 'Здав', 'здав', 'PERSON', 'now');
      INSERT INTO document_template_field_kinds VALUES ('t', 'Позиції', 'Назва', 'INVENTORY_NAME'), ('t', '', 'ПІБ', 'RESPONSIBLE_PERSON');
      INSERT INTO document_template_field_roles VALUES ('t', 'Позиції', 'Назва', 'inv'), ('t', '', 'ПІБ', 'p');
    `);

    run(sqlite);

    expect(roles(sqlite)).toEqual([{ list: '', name: 'Здав', kind: 'PERSON' }]);
    expect(bindings(sqlite)).toEqual([{ list: '', field: 'ПІБ', role: 'Здав' }]);
    expect(sqlite.prepare('SELECT field_name AS name, kind FROM document_template_field_kinds ORDER BY field_name').all())
      .toEqual([{ name: 'Назва', kind: 'INVENTORY_NAME' }, { name: 'ПІБ', kind: 'RESPONSIBLE_PERSON' }]);
  });

  it('leaves bound fields and text fields alone', () => {
    const sqlite = database();
    sqlite.prepare(`INSERT INTO document_template_roles (id, template_id, list_name, name, name_folded, kind, created_at)
      VALUES ('r0', 't', '', 'Здав', 'здав', 'PERSON', 'now')`).run();
    kind(sqlite, '', 'ПІБ', 'RESPONSIBLE_PERSON');
    sqlite.prepare("INSERT INTO document_template_field_roles (template_id, list_name, field_name, role_id) VALUES ('t', '', 'ПІБ', 'r0')").run();
    kind(sqlite, '', 'Дата', 'DATE');

    run(sqlite);

    expect(roles(sqlite)).toEqual([{ list: '', name: 'Здав', kind: 'PERSON' }]);
    expect(bindings(sqlite)).toEqual([{ list: '', field: 'ПІБ', role: 'Здав' }]);
  });

  it('changes nothing when run twice', () => {
    const sqlite = database();
    kind(sqlite, '', 'ПІБ', 'RESPONSIBLE_PERSON');
    kind(sqlite, '', 'Назва', 'INVENTORY_NAME');
    run(sqlite);
    const before = [roles(sqlite), bindings(sqlite)];

    run(sqlite);

    expect([roles(sqlite), bindings(sqlite)]).toEqual(before);
  });
});
