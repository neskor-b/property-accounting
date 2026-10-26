import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import {
  referenceForeignKeys,
  referenceTables,
} from '../../src/infrastructure/database/references/reference-foreign-keys';
import { SqliteReferenceUsageReader } from '../../src/infrastructure/database/references/sqlite-reference-usage-reader';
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
  return {
    sqlite,
    reader: new SqliteReferenceUsageReader(sqlite),
    ...createReferenceLinkFixture(sqlite),
  };
}

describe('reference usage', () => {
  it('maps every foreign key to a reference table in referenceForeignKeys', () => {
    const { sqlite } = setup();
    const kindByTable = new Map(kinds.map((kind) => [referenceTables[kind], kind] as const));
    const schemaKeys = new Set<string>();
    const tables = sqlite.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as {
      name: string;
    }[];
    for (const { name } of tables) {
      const foreignKeys = sqlite
        .prepare(`SELECT "table" AS target, "from" AS column FROM pragma_foreign_key_list(?)`)
        .all(name) as { target: string; column: string }[];
      for (const { target, column } of foreignKeys) {
        const kind = kindByTable.get(target);
        if (kind) schemaKeys.add(`${name}.${column}→${kind}`);
      }
    }
    const declaredKeys = new Set(
      kinds.flatMap((kind) =>
        referenceForeignKeys[kind].map(({ table, column }) => `${table}.${column}→${kind}`),
      ),
    );
    // The document→status link goes through document_type_statuses, so it is not a schema key of
    // its own; the declared set therefore equals the schema set exactly.
    expect([...schemaKeys].filter((key) => !declaredKeys.has(key))).toEqual([]);
    expect([...declaredKeys].filter((key) => !schemaKeys.has(key))).toEqual([]);
  });

  it('reports nothing for unused records of every kind', async () => {
    const { sqlite, reader, record } = setup();
    for (const kind of kinds) {
      const active = await record(kind, `${kind} active`);
      const inactive = await record(kind, `${kind} inactive`, false);
      expect(reader.usage(kind)).toEqual({ ok: true, value: [] });
      expect(reader.linksOf(sqlite, { kind, id: active })).toEqual([]);
      expect(reader.linksOf(sqlite, { kind, id: inactive })).toEqual([]);
      expect(reader.usedIds(kind)).toEqual(new Set());
    }
  });

  it.each([
    ['ACCOUNTING_BOOK', 'bookId'],
    ['INVENTORY_CATEGORY', 'categoryId'],
    ['INVENTORY_SOURCE', 'sourceId'],
  ] as const)('counts cards with archived ones for %s', async (kind, field) => {
    const { reader, record, card } = setup();
    const id = await record(kind, 'Запис');
    card({ [field]: id });
    card({ [field]: id, archived: true });
    expect(reader.usage(kind)).toEqual({
      ok: true,
      value: [{ recordId: id, links: [{ code: 'INVENTORY_ITEM', count: 2, archivedCount: 1 }] }],
    });
  });

  it('counts operations with drafts and assignments for a place and a person', async () => {
    const { reader, record, operation, assign } = setup();
    const place = await record('LOCATION', 'Склад');
    const other = await record('LOCATION', 'Клас');
    const person = await record('RESPONSIBLE_PERSON', 'Іваненко І. І.');
    const otherPerson = await record('RESPONSIBLE_PERSON', 'Петренко П. П.');
    operation({ state: 'POSTED', destinationLocationId: place, destinationPersonId: person });
    operation({ state: 'DRAFT', sourceLocationId: place });
    // Both sides of one operation count the record once.
    operation({
      state: 'POSTED',
      sourceLocationId: other,
      sourcePersonId: person,
      destinationLocationId: other,
      destinationPersonId: otherPerson,
    });
    assign(place, person);

    const places = reader.usage('LOCATION');
    expect(places.ok && places.value).toContainEqual({
      recordId: place,
      links: [
        { code: 'OPERATION', count: 2, draftCount: 1 },
        { code: 'LOCATION_ASSIGNMENT', count: 1 },
      ],
    });
    expect(places.ok && places.value).toContainEqual({
      recordId: other,
      links: [{ code: 'OPERATION', count: 1, draftCount: 0 }],
    });
    const people = reader.usage('RESPONSIBLE_PERSON');
    expect(people.ok && people.value).toContainEqual({
      recordId: person,
      links: [
        { code: 'OPERATION', count: 2, draftCount: 0 },
        { code: 'LOCATION_ASSIGNMENT', count: 1 },
      ],
    });
  });

  it('treats an assignment alone as a link from both sides', async () => {
    const { reader, record, assign } = setup();
    const place = await record('LOCATION', 'Склад');
    const person = await record('RESPONSIBLE_PERSON', 'Іваненко І. І.');
    assign(place, person);
    expect(reader.usage('LOCATION')).toEqual({
      ok: true,
      value: [{ recordId: place, links: [{ code: 'LOCATION_ASSIGNMENT', count: 1 }] }],
    });
    expect(reader.usage('RESPONSIBLE_PERSON')).toEqual({
      ok: true,
      value: [{ recordId: person, links: [{ code: 'LOCATION_ASSIGNMENT', count: 1 }] }],
    });
  });

  it('counts a status in the route of an inactive document type', async () => {
    const { reader, record, documentType, route, document } = setup();
    const status = await record('STATUS', 'Чернетка');
    const type = documentType(false);
    route(type, status);
    expect(reader.usage('STATUS')).toEqual({
      ok: true,
      value: [{ recordId: status, links: [{ code: 'DOCUMENT_TYPE_ROUTE', count: 1 }] }],
    });
    document({ documentTypeId: type, statusId: status });
    expect(reader.usage('STATUS')).toEqual({
      ok: true,
      value: [
        {
          recordId: status,
          links: [
            { code: 'DOCUMENT_TYPE_ROUTE', count: 1 },
            { code: 'DOCUMENT', count: 1 },
          ],
        },
      ],
    });
  });

  it('counts documents of a register', async () => {
    const { reader, record, documentType, route, document } = setup();
    const register = await record('DOCUMENT_REGISTER', 'Журнал');
    const status = await record('STATUS', 'Чернетка');
    const type = documentType(true);
    route(type, status);
    document({ documentTypeId: type, statusId: status, registerId: register });
    document({ documentTypeId: type, statusId: status, registerId: register });
    expect(reader.usage('DOCUMENT_REGISTER')).toEqual({
      ok: true,
      value: [{ recordId: register, links: [{ code: 'DOCUMENT', count: 2 }] }],
    });
  });

  it('agrees between usage and linksOf', async () => {
    const { sqlite, reader, record, card, operation, assign } = setup();
    const book = await record('ACCOUNTING_BOOK', 'Книга');
    const place = await record('LOCATION', 'Склад');
    const person = await record('RESPONSIBLE_PERSON', 'Іваненко І. І.');
    await record('LOCATION', 'Невикористане');
    card({ bookId: book });
    operation({ state: 'DRAFT', sourceLocationId: place, sourcePersonId: person });
    assign(place, person);
    for (const kind of kinds) {
      const usage = reader.usage(kind);
      if (!usage.ok) throw new Error('usage failed');
      for (const { recordId, links } of usage.value) {
        expect(reader.linksOf(sqlite, { kind, id: recordId })).toEqual(links);
      }
      expect(reader.usedIds(kind)).toEqual(new Set(usage.value.map(({ recordId }) => recordId)));
    }
  });
});
