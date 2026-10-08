import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteResponsiblePersonWriter } from '../../src/infrastructure/database/responsible-people/sqlite-responsible-person-writer';

const databases: BetterSqlite3.Database[] = [];
afterEach(() => {
  for (const sqlite of databases.splice(0)) sqlite.close();
});

function setup() {
  const sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  databases.push(sqlite);
  let counter = 0;
  const repository = new SqliteResponsiblePersonWriter({
    now: () => `2026-10-02T09:00:0${counter++}.000Z`,
  });
  const addAttribute = (name: string) =>
    repository.insertAttribute(sqlite, {
      attribute: { id: `attr-${name}`, name, folded: name.toLocaleLowerCase('uk-UA') },
    });
  return { sqlite, repository, addAttribute };
}

describe('SqliteResponsiblePersonWriter', () => {
  it('numbers new attributes in increasing sort order', () => {
    const { repository, sqlite, addAttribute } = setup();
    expect(addAttribute('Звання')).toMatchObject({ name: 'Звання', sortOrder: 1, isActive: true });
    expect(addAttribute('Посада')).toMatchObject({ sortOrder: 2 });
    expect(repository.listAttributes(sqlite).map((attribute) => attribute.name)).toEqual([
      'Звання',
      'Посада',
    ]);
  });

  it('detects a taken name regardless of case and honours exceptId', () => {
    const { repository, sqlite, addAttribute } = setup();
    addAttribute('Звання');
    expect(repository.attributeNameTaken(sqlite, { folded: 'звання', exceptId: null })).toBe(true);
    expect(
      repository.attributeNameTaken(sqlite, { folded: 'звання', exceptId: 'attr-Звання' }),
    ).toBe(false);
    expect(repository.attributeNameTaken(sqlite, { folded: 'посада', exceptId: null })).toBe(false);
  });

  it('renames an attribute', () => {
    const { repository, sqlite, addAttribute } = setup();
    addAttribute('Звання');
    repository.renameAttribute(sqlite, {
      id: 'attr-Звання',
      name: 'Військове звання',
      folded: 'військове звання',
    });
    expect(repository.listAttributes(sqlite)).toMatchObject([{ name: 'Військове звання' }]);
  });

  it('deactivating keeps the stored values', () => {
    const { repository, sqlite, addAttribute } = setup();
    addAttribute('Звання');
    repository.insertPerson(sqlite, { person: { id: 'person-1', name: 'Нескорожений Б.С.' } });
    repository.saveAttributeValues(sqlite, {
      personId: 'person-1',
      upserts: [{ attributeId: 'attr-Звання', value: 'солдат' }],
      removals: [],
    });

    repository.deactivateAttribute(sqlite, { id: 'attr-Звання' });

    expect(repository.listAttributes(sqlite)).toMatchObject([{ isActive: false }]);
    expect(sqlite.prepare('SELECT value FROM responsible_person_attribute_values').all()).toEqual([
      { value: 'солдат' },
    ]);
  });

  it('shows an attribute in the table until it is hidden', () => {
    const { repository, sqlite, addAttribute } = setup();
    expect(addAttribute('Звання')).toMatchObject({ showInTable: true });
    repository.setAttributeShownInTable(sqlite, { id: 'attr-Звання', shown: false });
    expect(repository.listAttributes(sqlite)).toMatchObject([{ showInTable: false }]);
    repository.setAttributeShownInTable(sqlite, { id: 'attr-Звання', shown: false });
    repository.setAttributeShownInTable(sqlite, { id: 'attr-Звання', shown: true });
    expect(repository.listAttributes(sqlite)).toMatchObject([{ showInTable: true }]);
  });

  it('activating restores a deactivated attribute', () => {
    const { repository, sqlite, addAttribute } = setup();
    addAttribute('Звання');
    repository.deactivateAttribute(sqlite, { id: 'attr-Звання' });
    repository.activateAttribute(sqlite, { id: 'attr-Звання' });
    expect(repository.listAttributes(sqlite)).toMatchObject([{ isActive: true }]);
  });

  it('replaces and removes values', () => {
    const { repository, sqlite, addAttribute } = setup();
    addAttribute('Звання');
    repository.insertPerson(sqlite, { person: { id: 'person-1', name: 'Нескорожений Б.С.' } });
    const save = (upserts: { attributeId: string; value: string }[], removals: string[]) =>
      repository.saveAttributeValues(sqlite, { personId: 'person-1', upserts, removals });
    save([{ attributeId: 'attr-Звання', value: 'солдат' }], []);
    save([{ attributeId: 'attr-Звання', value: 'старший солдат' }], []);
    expect(sqlite.prepare('SELECT value FROM responsible_person_attribute_values').all()).toEqual([
      { value: 'старший солдат' },
    ]);
    save([], ['attr-Звання']);
    expect(
      sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_person_attribute_values').get(),
    ).toEqual({ total: 0 });
  });

  it('renames a person and reports whether it exists', () => {
    const { repository, sqlite } = setup();
    repository.insertPerson(sqlite, { person: { id: 'person-1', name: 'Стара' } });
    expect(repository.renamePerson(sqlite, { id: 'person-1', name: 'Нова' })).toBe(true);
    expect(repository.renamePerson(sqlite, { id: 'missing', name: 'Нова' })).toBe(false);
    expect(sqlite.prepare('SELECT name FROM responsible_people').all()).toEqual([{ name: 'Нова' }]);
  });

  it('saving a null gender removes it', () => {
    const { repository, sqlite } = setup();
    repository.insertPerson(sqlite, { person: { id: 'person-1', name: 'Іваненко' } });
    repository.savePersonGender(sqlite, { personId: 'person-1', gender: 'FEMININE' });
    expect(sqlite.prepare('SELECT gender FROM responsible_person_genders').all()).toEqual([
      { gender: 'FEMININE' },
    ]);
    repository.savePersonGender(sqlite, { personId: 'person-1', gender: 'MASCULINE' });
    expect(sqlite.prepare('SELECT gender FROM responsible_person_genders').all()).toEqual([
      { gender: 'MASCULINE' },
    ]);
    repository.savePersonGender(sqlite, { personId: 'person-1', gender: null });
    expect(
      sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_person_genders').get(),
    ).toEqual({ total: 0 });
  });

  it('rejects an empty value and an unknown gender in the schema', () => {
    const { sqlite, repository, addAttribute } = setup();
    addAttribute('Звання');
    repository.insertPerson(sqlite, { person: { id: 'person-1', name: 'Іваненко' } });
    expect(() =>
      sqlite
        .prepare(
          "INSERT INTO responsible_person_attribute_values (person_id, attribute_id, value) VALUES ('person-1', 'attr-Звання', '')",
        )
        .run(),
    ).toThrow(/CHECK/);
    expect(() =>
      sqlite
        .prepare(
          "INSERT INTO responsible_person_genders (person_id, gender) VALUES ('person-1', 'OTHER')",
        )
        .run(),
    ).toThrow(/CHECK/);
  });
});
