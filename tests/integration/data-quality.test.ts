import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteDataQualityReader } from '../../src/infrastructure/database/data-quality/sqlite-data-quality-reader';
import { SqliteReferenceUsageReader } from '../../src/infrastructure/database/references/sqlite-reference-usage-reader';
import type { DataQualityGroupDto } from '../../src/shared/data-quality/contract';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

function fixture(options: { seeded?: boolean } = {}) {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  if (options.seeded) seedConfiguration(sqlite);
  const reader = new SqliteDataQualityReader(sqlite, new SqliteReferenceUsageReader(sqlite));
  const card = (
    id: string,
    nomenclatureNumber: string,
    name: string,
    extra: { priceMinor?: number; active?: boolean } = {},
  ) =>
    sqlite
      .prepare(
        `INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor, is_active)
         VALUES (?, ?, ?, 'шт.', ?, ?)`,
      )
      .run(id, nomenclatureNumber, name, extra.priceMinor ?? 100, extra.active === false ? 0 : 1);
  return { sqlite, reader, card };
}

function groupsOf(reader: SqliteDataQualityReader): Map<string, DataQualityGroupDto> {
  const result = reader.groups();
  if (!result.ok) throw new Error(result.error.code);
  return new Map(result.value.map((group) => [group.code, group]));
}

function itemsOf(reader: SqliteDataQualityReader, code: string) {
  const group = groupsOf(reader).get(code);
  if (!group || !('items' in group)) throw new Error(`no group ${code}`);
  return group.items;
}

describe('data quality reader', () => {
  it('returns the nine groups, empty, in a fixed order on an empty database', () => {
    const { reader } = fixture();

    expect(reader.groups()).toEqual({
      ok: true,
      value: [
        { code: 'CARD_WITHOUT_INVENTORY_NUMBER', items: [] },
        { code: 'CARD_WITHOUT_NOMENCLATURE_NUMBER', items: [] },
        { code: 'CARD_WITHOUT_ACCOUNTING_BOOK', items: [] },
        { code: 'CARD_WITHOUT_CATEGORY', items: [] },
        { code: 'CARD_WITHOUT_SOURCE', items: [] },
        { code: 'CARD_WITHOUT_PRICE', items: [] },
        { code: 'SIMILAR_CARD_NAMES', clusters: [] },
        { code: 'PERSON_WITHOUT_BALANCE', items: [] },
        { code: 'UNUSED_REFERENCE', items: [] },
      ],
    });
  });

  it('finds missing numbers independently, excludes archived cards and accepts generated numbers', () => {
    const { sqlite, reader, card } = fixture();
    card('empty', '', 'Порожній');
    card('spaces', '   ', 'Пробіли');
    card('generated', 'GEN-INV-123', 'Згенерований');
    card('filled', 'N-1', 'Заповнений');
    card('archived', ' ', 'Архівний', { active: false });
    sqlite.exec(`
      UPDATE inventory_items SET inventory_number = '' WHERE id = 'empty';
      UPDATE inventory_items SET inventory_number = '   ' WHERE id = 'spaces';
      UPDATE inventory_items SET inventory_number = 'I-1' WHERE id = 'filled';
    `);
    const ids = (code: string) =>
      itemsOf(reader, code).map((target) =>
        target.kind === 'CARD' ? target.inventoryItemId : null,
      );

    expect(ids('CARD_WITHOUT_INVENTORY_NUMBER')).toEqual(['empty', 'spaces', 'generated']);
    expect(ids('CARD_WITHOUT_NOMENCLATURE_NUMBER')).toEqual(['empty', 'spaces']);
  });

  it('lists active cards with no accounting book and leaves out assigned and archived ones', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`INSERT INTO accounting_books (id, name) VALUES ('book', 'Книга №1')`);
    card('a', 'N-A', 'Без книги');
    card('b', 'N-B', 'З книгою');
    card('c', 'N-C', 'Архівна', { active: false });
    sqlite.exec(`UPDATE inventory_items SET book_id = 'book' WHERE id = 'b'`);

    expect(itemsOf(reader, 'CARD_WITHOUT_ACCOUNTING_BOOK')).toEqual([
      { kind: 'CARD', inventoryItemId: 'a', nomenclatureNumber: 'N-A', name: 'Без книги' },
    ]);
  });

  it('lists active cards with no category and leaves out categorized and archived ones', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`INSERT INTO inventory_categories (id, name) VALUES ('cat', 'Меблі')`);
    card('a', 'N-A', 'Без категорії');
    card('b', 'N-B', 'З категорією');
    card('c', 'N-C', 'Архівна', { active: false });
    sqlite.exec(
      `INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('b', 'cat')`,
    );

    expect(itemsOf(reader, 'CARD_WITHOUT_CATEGORY')).toEqual([
      { kind: 'CARD', inventoryItemId: 'a', nomenclatureNumber: 'N-A', name: 'Без категорії' },
    ]);
  });

  it('lists active cards with no source and leaves out assigned and archived ones', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`INSERT INTO inventory_sources (id, name) VALUES ('source', 'Закупівля')`);
    card('a', 'N-A', 'Без джерела');
    card('b', 'N-B', 'З джерелом');
    card('c', 'N-C', 'Архівна', { active: false });
    sqlite.exec(
      `INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES ('b', 'source')`,
    );

    expect(itemsOf(reader, 'CARD_WITHOUT_SOURCE')).toEqual([
      { kind: 'CARD', inventoryItemId: 'a', nomenclatureNumber: 'N-A', name: 'Без джерела' },
    ]);
  });

  it('lists active cards with a zero price and leaves out priced and archived ones', () => {
    const { reader, card } = fixture();
    card('a', 'N-A', 'Без ціни', { priceMinor: 0 });
    card('b', 'N-B', 'З ціною', { priceMinor: 1 });
    card('c', 'N-C', 'Архівна без ціни', { priceMinor: 0, active: false });

    expect(
      itemsOf(reader, 'CARD_WITHOUT_PRICE').map((item) =>
        item.kind === 'CARD' ? item.inventoryItemId : null,
      ),
    ).toEqual(['a']);
  });

  it('clusters active cards with similar names and leaves out numbered variants and archived twins', () => {
    const { reader, card } = fixture();
    card('1', 'N-1', 'Стіл');
    card('2', 'N-2', 'стіл ');
    card('3', 'N-3', 'Стіл.');
    card('4', 'N-4', 'Бронежилет А1');
    card('5', 'N-5', 'Бронежилет А2');
    card('6', 'N-6', 'Стіл', { active: false });
    card('7', 'N-7', "Об'єкт");
    card('8', 'N-8', 'Обєкт');

    const group = groupsOf(reader).get('SIMILAR_CARD_NAMES');
    if (!group || !('clusters' in group)) throw new Error('no clusters');

    expect(
      group.clusters.map((cluster) => cluster.map((member) => member.inventoryItemId)),
    ).toEqual([
      ['7', '8'],
      ['1', '2', '3'],
    ]);
  });

  it('lists active people with no positive balance anywhere', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`
      INSERT INTO locations (id, name) VALUES ('loc', 'Склад');
      INSERT INTO responsible_people (id, name, is_active) VALUES
        ('holder', 'Має майно', 1), ('empty', 'Без майна', 1),
        ('zero', 'Лише нуль', 1), ('off', 'Неактивна', 0);
    `);
    card('a', 'N-A', 'Річ');
    sqlite.exec(`
      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
      VALUES ('a', 'loc', 'holder', NULL, 1000), ('a', 'loc', 'zero', NULL, 0);
    `);

    expect(itemsOf(reader, 'PERSON_WITHOUT_BALANCE')).toEqual([
      { kind: 'PERSON', personId: 'empty', name: 'Без майна' },
      { kind: 'PERSON', personId: 'zero', name: 'Лише нуль' },
    ]);
  });

  it('lists active books and categories that no card uses, archived cards counting as use', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`
      INSERT INTO accounting_books (id, name, is_active) VALUES
        ('used', 'Книга з картками', 1), ('archived-use', 'Книга з архівною', 1),
        ('free', 'Порожня книга', 1), ('off', 'Неактивна книга', 0);
      INSERT INTO inventory_categories (id, name, is_active) VALUES
        ('c-used', 'Використана', 1), ('c-free', 'Вільна', 1), ('c-off', 'Неактивна', 0);
    `);
    card('a', 'N-A', 'Одна');
    card('b', 'N-B', 'Архівна', { active: false });
    sqlite.exec(`
      UPDATE inventory_items SET book_id = 'used' WHERE id = 'a';
      UPDATE inventory_items SET book_id = 'archived-use' WHERE id = 'b';
      INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('a', 'c-used');
    `);

    expect(itemsOf(reader, 'UNUSED_REFERENCE')).toEqual([
      { kind: 'REFERENCE', referenceKind: 'ACCOUNTING_BOOK', name: 'Порожня книга' },
      { kind: 'REFERENCE', referenceKind: 'INVENTORY_CATEGORY', name: 'Вільна' },
    ]);
  });

  it('treats a place with a balance, an operation or an assigned person as used', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`
      INSERT INTO operation_types (id, name, primitive) VALUES ('opening', 'Початковий залишок', 'INCOMING');
      INSERT INTO locations (id, name, is_active) VALUES
        ('with-balance', 'З залишком', 1), ('with-draft', 'З чернеткою', 1),
        ('with-person', 'З особою', 1), ('free', 'Вільне', 1), ('off', 'Неактивне', 0);
      INSERT INTO responsible_people (id, name) VALUES ('p', 'Особа');
      INSERT INTO location_person_assignments (location_id, person_id) VALUES ('with-person', 'p');
      INSERT INTO operations (id, operation_type_id, state, operation_date, destination_location_id)
      VALUES ('draft', 'opening', 'DRAFT', '2026-03-01', 'with-draft');
      INSERT INTO operations (id, operation_type_id, state, operation_date, destination_location_id, posted_at)
      VALUES ('posted', 'opening', 'POSTED', '2026-03-01', 'with-balance', '2026-03-01T10:00:00.000Z');
    `);
    card('a', 'N-A', 'Річ');
    sqlite.exec(`
      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
      VALUES ('a', 'with-balance', NULL, NULL, 1000);
    `);

    expect(itemsOf(reader, 'UNUSED_REFERENCE')).toEqual([
      { kind: 'LOCATION', locationId: 'free', name: 'Вільне' },
    ]);
  });

  it('lists active registers without documents and statuses outside every route', () => {
    const { sqlite, reader } = fixture({ seeded: true });
    sqlite.exec(`
      INSERT INTO document_registers (id, name, is_active) VALUES
        ('R-used', 'Журнал із документами', 1), ('R-free', 'Порожній журнал', 1), ('R-off', 'Неактивний', 0);
      INSERT INTO statuses (id, name, is_active) VALUES ('orphan', 'Без маршруту', 1), ('orphan-off', 'Неактивний', 0);
      INSERT INTO documents (id, document_type_id, status_id, register_id)
      VALUES ('d1', 'demand-invoice', 'drafted', 'R-used');
    `);

    expect(itemsOf(reader, 'UNUSED_REFERENCE')).toEqual([
      { kind: 'REFERENCE', referenceKind: 'DOCUMENT_REGISTER', name: 'Порожній журнал' },
      { kind: 'REFERENCE', referenceKind: 'STATUS', name: 'Без маршруту' },
    ]);
  });

  it('changes nothing in the database', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`INSERT INTO responsible_people (id, name) VALUES ('p', 'Особа')`);
    card('a', 'N-A', 'Стіл', { priceMinor: 0 });
    card('b', 'N-B', 'стіл');
    const tables = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .pluck()
      .all() as string[];
    const snapshot = () =>
      tables.map((table) => [
        table,
        sqlite.prepare(`SELECT COUNT(*) FROM "${table}"`).pluck().get() as number,
      ]);
    const before = snapshot();

    reader.groups();
    reader.groups();

    expect(snapshot()).toEqual(before);
  });
});
