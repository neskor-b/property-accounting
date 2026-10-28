import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { referenceTables } from '../../src/infrastructure/database/references/reference-foreign-keys';
import type { ReferenceKind } from '../../src/shared/references/contract';
import { createReferenceLinkFixture } from '../support/reference-link-fixture';

const kinds = Object.keys(referenceTables) as ReferenceKind[];
const databases: BetterSqlite3.Database[] = [];
afterEach(() => {
  for (const sqlite of databases.splice(0)) sqlite.close();
});

function setup() {
  const sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  databases.push(sqlite);
  return { sqlite, ...createReferenceLinkFixture(sqlite) };
}

function rowCounts(sqlite: BetterSqlite3.Database): Record<string, number> {
  const tables = sqlite.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as {
    name: string;
  }[];
  return Object.fromEntries(
    tables.map(({ name }) => [
      name,
      (sqlite.prepare(`SELECT COUNT(*) AS count FROM "${name}"`).get() as { count: number }).count,
    ]),
  );
}

function recordExists(sqlite: BetterSqlite3.Database, kind: ReferenceKind, id: string): boolean {
  return (
    sqlite.prepare(`SELECT 1 FROM ${referenceTables[kind]} WHERE id = ?`).get(id) !== undefined
  );
}

describe('reference deletion', () => {
  it.each(kinds.flatMap((kind) => [[kind, true] as const, [kind, false] as const]))(
    'deletes an unused %s record (active: %s)',
    async (kind, active) => {
      const { sqlite, references, record } = setup();
      const target = await record(kind, 'Зайвий', active);
      const kept = await record(kind, 'Потрібний');

      expect(await references.deletion.delete({ kind, id: target })).toEqual({
        ok: true,
        value: undefined,
      });
      expect(recordExists(sqlite, kind, target)).toBe(false);
      expect(recordExists(sqlite, kind, kept)).toBe(true);
    },
  );

  it('deletes a person together with requisite values and gender, keeping requisite definitions and other people', async () => {
    const { sqlite, references, record } = setup();
    const person = await record('RESPONSIBLE_PERSON', 'Іваненко І. І.');
    const other = await record('RESPONSIBLE_PERSON', 'Петренко П. П.');
    sqlite
      .prepare(
        `INSERT INTO responsible_person_attributes (id, name, name_folded, sort_order, created_at, updated_at)
         VALUES ('attribute', 'Посада', 'посада', 0, 'now', 'now')`,
      )
      .run();
    for (const id of [person, other]) {
      sqlite
        .prepare(
          `INSERT INTO responsible_person_attribute_values (person_id, attribute_id, value)
           VALUES (?, 'attribute', 'Завгосп')`,
        )
        .run(id);
      sqlite
        .prepare(
          `INSERT INTO responsible_person_genders (person_id, gender) VALUES (?, 'FEMININE')`,
        )
        .run(id);
    }

    expect(await references.deletion.delete({ kind: 'RESPONSIBLE_PERSON', id: person })).toEqual({
      ok: true,
      value: undefined,
    });

    const remaining = (table: string) =>
      sqlite.prepare(`SELECT person_id FROM ${table}`).all() as { person_id: string }[];
    expect(remaining('responsible_person_attribute_values')).toEqual([{ person_id: other }]);
    expect(remaining('responsible_person_genders')).toEqual([{ person_id: other }]);
    expect(rowCounts(sqlite).responsible_person_attributes).toBe(1);
    expect(recordExists(sqlite, 'RESPONSIBLE_PERSON', other)).toBe(true);
  });

  const linked: readonly {
    readonly name: string;
    readonly kind: ReferenceKind;
    readonly link: (fixture: ReturnType<typeof setup>, id: string) => Promise<void> | void;
  }[] = [
    {
      name: 'an archived card of a book',
      kind: 'ACCOUNTING_BOOK',
      link: (f, id) => void f.card({ bookId: id, archived: true }),
    },
    {
      name: 'a card of a category',
      kind: 'INVENTORY_CATEGORY',
      link: (f, id) => void f.card({ categoryId: id }),
    },
    {
      name: 'a card of a source',
      kind: 'INVENTORY_SOURCE',
      link: (f, id) => void f.card({ sourceId: id }),
    },
    {
      name: 'a document of a register',
      kind: 'DOCUMENT_REGISTER',
      link: async (f, id) => {
        const status = await f.record('STATUS', 'Статус');
        const type = f.documentType(true);
        f.route(type, status);
        f.document({ documentTypeId: type, statusId: status, registerId: id });
      },
    },
    {
      name: 'the route of an inactive document type',
      kind: 'STATUS',
      link: (f, id) => f.route(f.documentType(false), id),
    },
    {
      name: 'a document in a status',
      kind: 'STATUS',
      link: (f, id) => {
        const type = f.documentType(true);
        f.route(type, id);
        f.document({ documentTypeId: type, statusId: id });
      },
    },
    {
      name: 'a draft from a place',
      kind: 'LOCATION',
      link: (f, id) => f.operation({ state: 'DRAFT', sourceLocationId: id }),
    },
    {
      name: 'a posted operation into a place',
      kind: 'LOCATION',
      link: (f, id) => f.operation({ state: 'POSTED', destinationLocationId: id }),
    },
    {
      name: 'an assignment seen from the place',
      kind: 'LOCATION',
      link: async (f, id) => f.assign(id, await f.record('RESPONSIBLE_PERSON', 'Особа')),
    },
    {
      name: 'a draft from a person',
      kind: 'RESPONSIBLE_PERSON',
      link: (f, id) => f.operation({ state: 'DRAFT', sourcePersonId: id }),
    },
    {
      name: 'a posted operation to a person',
      kind: 'RESPONSIBLE_PERSON',
      link: (f, id) => f.operation({ state: 'POSTED', destinationPersonId: id }),
    },
    {
      name: 'an assignment seen from the person',
      kind: 'RESPONSIBLE_PERSON',
      link: async (f, id) => f.assign(await f.record('LOCATION', 'Місце'), id),
    },
  ];

  it.each(linked)('refuses $name and changes nothing', async ({ kind, link }) => {
    const fixture = setup();
    const id = await fixture.record(kind, 'Використаний');
    await link(fixture, id);
    const before = rowCounts(fixture.sqlite);
    const usage = fixture.references.usage.usage(kind);
    if (!usage.ok) throw new Error('usage failed');
    const links = usage.value.find(({ recordId }) => recordId === id)?.links;
    expect(links?.length).toBeGreaterThan(0);

    expect(await fixture.references.deletion.delete({ kind, id })).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_IN_USE', recordType: kind, recordId: id, links },
    });
    expect(rowCounts(fixture.sqlite)).toEqual(before);
  });

  it('refuses deletion when a link appears after usage was read', async () => {
    const fixture = setup();
    const place = await fixture.record('LOCATION', 'Склад');
    expect(fixture.references.usage.usage('LOCATION')).toEqual({ ok: true, value: [] });
    fixture.operation({ state: 'DRAFT', sourceLocationId: place });

    expect(await fixture.references.deletion.delete({ kind: 'LOCATION', id: place })).toMatchObject(
      { ok: false, error: { code: 'CATALOG_RECORD_IN_USE' } },
    );
    expect(recordExists(fixture.sqlite, 'LOCATION', place)).toBe(true);
  });

  it('reports CATALOG_RECORD_NOT_FOUND for a missing id and for an id of another kind', async () => {
    const fixture = setup();
    const book = await fixture.record('ACCOUNTING_BOOK', 'Книга');
    const before = rowCounts(fixture.sqlite);

    for (const request of [
      { kind: 'ACCOUNTING_BOOK', id: 'missing' },
      { kind: 'LOCATION', id: book },
    ] as const) {
      expect(await fixture.references.deletion.delete(request)).toMatchObject({
        ok: false,
        error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: request.kind, recordId: request.id },
      });
    }
    expect(rowCounts(fixture.sqlite)).toEqual(before);
  });

  it('deletes an unused document type with its status route and keeps the statuses and other types', async () => {
    const { sqlite, references, record, documentType, route } = setup();
    const status = await record('STATUS', 'Чернетка');
    const target = documentType(true);
    const kept = documentType(false);
    route(target, status);
    route(kept, status);

    expect(await references.deletion.delete({ kind: 'DOCUMENT_TYPE', id: target })).toEqual({
      ok: true,
      value: undefined,
    });

    expect(sqlite.prepare('SELECT id FROM document_types').all()).toEqual([{ id: kept }]);
    expect(sqlite.prepare('SELECT document_type_id FROM document_type_statuses').all()).toEqual([
      { document_type_id: kept },
    ]);
    expect(recordExists(sqlite, 'STATUS', status)).toBe(true);
  });

  it('deletes an unused operation type with its allow-list and keeps the document types', async () => {
    const { sqlite, references, documentType, operationType, allowDocumentType } = setup();
    const type = documentType(true);
    const target = operationType();
    const kept = operationType();
    allowDocumentType(target, type);
    allowDocumentType(kept, type);

    expect(await references.deletion.delete({ kind: 'OPERATION_TYPE', id: target })).toEqual({
      ok: true,
      value: undefined,
    });

    expect(sqlite.prepare('SELECT id FROM operation_types').all()).toEqual([{ id: kept }]);
    expect(
      sqlite.prepare('SELECT operation_type_id FROM operation_type_document_types').all(),
    ).toEqual([{ operation_type_id: kept }]);
    expect(sqlite.prepare('SELECT id FROM document_types').all()).toEqual([{ id: type }]);
  });

  it('counts group usage once and blocks deleting its document types, then cascades operation type deletion', async () => {
    const { sqlite, references, documentType, operationType } = setup();
    const type = documentType(true);
    const other = documentType(true);
    const operation = operationType();
    sqlite
      .prepare('INSERT INTO operation_type_basis_groups VALUES (?, ?, ?)')
      .run(operation, 'g', 'Підстава');
    for (const id of [type, other])
      sqlite
        .prepare('INSERT INTO operation_type_basis_group_types VALUES (?, ?, ?)')
        .run(operation, 'g', id);
    expect(await references.deletion.delete({ kind: 'DOCUMENT_TYPE', id: type })).toMatchObject({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_IN_USE',
        links: [{ code: 'ALLOWED_OPERATION_TYPE', count: 1 }],
      },
    });
    expect(await references.deletion.delete({ kind: 'OPERATION_TYPE', id: operation })).toEqual({
      ok: true,
      value: undefined,
    });
    expect(sqlite.prepare('SELECT * FROM operation_type_basis_group_types').all()).toEqual([]);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
  });

  const linkedTypes: readonly {
    readonly name: string;
    readonly kind: 'DOCUMENT_TYPE' | 'OPERATION_TYPE';
    readonly link: (fixture: ReturnType<typeof setup>, id: string) => Promise<void> | void;
  }[] = [
    {
      name: 'a document of a document type',
      kind: 'DOCUMENT_TYPE',
      link: async (f, id) => {
        const status = await f.record('STATUS', 'Статус');
        f.route(id, status);
        f.document({ documentTypeId: id, statusId: status });
      },
    },
    {
      name: 'an operation type that allows a document type',
      kind: 'DOCUMENT_TYPE',
      link: (f, id) => f.allowDocumentType(f.operationType(), id),
    },
    {
      name: 'a posted operation of an operation type',
      kind: 'OPERATION_TYPE',
      link: (f, id) => f.operation({ state: 'POSTED', operationTypeId: id }),
    },
    {
      name: 'a draft of an operation type',
      kind: 'OPERATION_TYPE',
      link: (f, id) => f.operation({ state: 'DRAFT', operationTypeId: id }),
    },
    {
      name: 'a template role side naming an operation type',
      kind: 'OPERATION_TYPE',
      link: (f, id) => f.templateSetting({ operationTypeId: id, roleSides: 1, fieldSources: 0 }),
    },
    {
      name: 'a template field source naming an operation type',
      kind: 'OPERATION_TYPE',
      link: (f, id) => f.templateSetting({ operationTypeId: id, roleSides: 0, fieldSources: 1 }),
    },
  ];

  it.each(linkedTypes)('refuses $name and changes nothing', async ({ kind, link }) => {
    const fixture = setup();
    const id = kind === 'DOCUMENT_TYPE' ? fixture.documentType(true) : fixture.operationType();
    await link(fixture, id);
    const before = rowCounts(fixture.sqlite);

    expect(await fixture.references.deletion.delete({ kind, id })).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_IN_USE', recordType: kind, recordId: id },
    });
    expect(rowCounts(fixture.sqlite)).toEqual(before);
  });

  it('reports CATALOG_RECORD_NOT_FOUND for a type id of the other configuration kind', async () => {
    const fixture = setup();
    const documentTypeId = fixture.documentType(true);
    const before = rowCounts(fixture.sqlite);

    expect(
      await fixture.references.deletion.delete({ kind: 'OPERATION_TYPE', id: documentTypeId }),
    ).toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND' } });
    expect(rowCounts(fixture.sqlite)).toEqual(before);
  });
});
