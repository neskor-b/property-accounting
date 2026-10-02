import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { ManageResponsiblePeople } from '../../src/application/use-cases/responsible-people/manage-responsible-people';
import { ManageResponsiblePersonAttributes } from '../../src/application/use-cases/responsible-people/manage-responsible-person-attributes';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteResponsiblePeopleQueries } from '../../src/infrastructure/database/sqlite-responsible-people-queries';
import { SqliteResponsiblePersonRepository } from '../../src/infrastructure/database/sqlite-responsible-person-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

const databases: BetterSqlite3.Database[] = [];
afterEach(() => { for (const sqlite of databases.splice(0)) sqlite.close(); });

function flow() {
  const sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  databases.push(sqlite);
  let counter = 0;
  const createId = () => `id-${++counter}`;
  const transactions = new SqliteTransactionRunner(sqlite);
  const repository = new SqliteResponsiblePersonRepository();
  return {
    sqlite,
    attributes: new ManageResponsiblePersonAttributes(transactions, repository, createId),
    people: new ManageResponsiblePeople(transactions, repository, new SqliteResponsiblePeopleQueries(sqlite), createId),
  };
}

async function twoAttributes(f: ReturnType<typeof flow>) {
  const rank = await f.attributes.create('Звання');
  const post = await f.attributes.create('Посада');
  if (!rank.ok || !post.ok) throw new Error('attribute setup failed');
  return { rank: rank.value.id, post: post.value.id };
}

describe('responsible people flow', () => {
  it('creates a person with gender and attribute values in one transaction', async () => {
    const f = flow();
    const { rank, post } = await twoAttributes(f);

    const created = await f.people.create({
      name: ' Іваненко Олена Петрівна ', gender: 'FEMININE',
      attributeValues: [{ attributeId: rank, value: ' солдат ' }, { attributeId: post, value: '' }],
    });
    expect(created).toMatchObject({ ok: true });
    expect(await f.people.list({ includeInactive: false })).toMatchObject({
      ok: true,
      value: [{ name: 'Іваненко Олена Петрівна', isActive: true, gender: 'FEMININE', attributeValues: [{ attributeId: rank, value: 'солдат' }] }],
    });
  });

  it('rejects an empty name and stores nothing', async () => {
    const f = flow();
    expect(await f.people.create({ name: '  ', gender: null, attributeValues: [] }))
      .toMatchObject({ ok: false, error: { code: 'REFERENCE_NAME_REQUIRED' } });
    expect(f.sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_people').get()).toEqual({ total: 0 });
  });

  it('update sets and clears gender', async () => {
    const f = flow();
    const created = await f.people.create({ name: 'Іваненко', gender: null, attributeValues: [] });
    if (!created.ok) throw new Error('create failed');
    const read = async () => {
      const list = await f.people.list({ includeInactive: false });
      return list.ok ? list.value[0].gender : 'failed';
    };

    await f.people.update({ id: created.value.id, name: 'Іваненко', gender: 'FEMININE', attributeValues: [] });
    expect(await read()).toBe('FEMININE');
    await f.people.update({ id: created.value.id, name: 'Іваненко', gender: null, attributeValues: [] });
    expect(await read()).toBeNull();
  });

  it('update fails for a missing person', async () => {
    const f = flow();
    expect(await f.people.update({ id: 'missing', name: 'Хтось', gender: null, attributeValues: [] }))
      .toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'RESPONSIBLE_PERSON', recordId: 'missing' } });
  });

  it('rejects the whole save when an attribute became inactive', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    const created = await f.people.create({ name: 'Стара назва', gender: null, attributeValues: [{ attributeId: rank, value: 'солдат' }] });
    if (!created.ok) throw new Error('create failed');
    await f.attributes.deactivate(rank);

    const result = await f.people.update({
      id: created.value.id, name: 'Нова назва', gender: 'MASCULINE', attributeValues: [{ attributeId: rank, value: 'сержант' }],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_INACTIVE' } });
    expect(f.sqlite.prepare('SELECT name FROM responsible_people').all()).toEqual([{ name: 'Стара назва' }]);
    expect(f.sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_person_genders').get()).toEqual({ total: 0 });
    expect(f.sqlite.prepare('SELECT value FROM responsible_person_attribute_values').all()).toEqual([{ value: 'солдат' }]);
  });

  it('update keeps values of inactive attributes', async () => {
    const f = flow();
    const { rank, post } = await twoAttributes(f);
    const created = await f.people.create({
      name: 'Особа', gender: null,
      attributeValues: [{ attributeId: rank, value: 'солдат' }, { attributeId: post, value: 'водій' }],
    });
    if (!created.ok) throw new Error('create failed');
    await f.attributes.deactivate(rank);

    await f.people.update({ id: created.value.id, name: 'Особа', gender: null, attributeValues: [{ attributeId: post, value: 'механік' }] });

    expect(f.sqlite.prepare('SELECT attribute_id AS attributeId, value FROM responsible_person_attribute_values ORDER BY attribute_id').all())
      .toEqual([{ attributeId: rank, value: 'солдат' }, { attributeId: post, value: 'механік' }].sort((a, b) => a.attributeId.localeCompare(b.attributeId)));
  });

  it('removes a value when it is blank', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    const created = await f.people.create({ name: 'Особа', gender: null, attributeValues: [{ attributeId: rank, value: 'солдат' }] });
    if (!created.ok) throw new Error('create failed');

    await f.people.update({ id: created.value.id, name: 'Особа', gender: null, attributeValues: [{ attributeId: rank, value: '  ' }] });

    expect(f.sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_person_attribute_values').get()).toEqual({ total: 0 });
  });

  it('lists inactive people only on request, with their values', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    await f.people.create({ name: 'Активна', gender: null, attributeValues: [{ attributeId: rank, value: 'солдат' }] });
    f.sqlite.prepare("INSERT INTO responsible_people (id, name, is_active) VALUES ('old', 'Стара', 0)").run();

    const active = await f.people.list({ includeInactive: false });
    const all = await f.people.list({ includeInactive: true });
    expect(active.ok && active.value.map((person) => person.name)).toEqual(['Активна']);
    expect(all.ok && all.value.map((person) => person.name)).toEqual(['Активна', 'Стара']);
    expect(all.ok && all.value[1]).toMatchObject({ gender: null, attributeValues: [] });
  });

  it('renames an attribute and rejects a name already taken', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    expect(await f.attributes.rename({ id: rank, name: 'посада' })).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_NAME_TAKEN' } });
    expect(await f.attributes.create(' ЗВАННЯ ')).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_NAME_TAKEN' } });
    expect(await f.attributes.rename({ id: rank, name: 'Військове звання' })).toMatchObject({ ok: true });
    expect(await f.attributes.rename({ id: rank, name: '  ' }))
      .toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_NAME_REQUIRED' } });
    expect(await f.attributes.rename({ id: 'missing', name: 'Нова' })).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' } });
  });

  it('moves an attribute and keeps the order at the edge', async () => {
    const f = flow();
    const { rank, post } = await twoAttributes(f);
    const names = async () => {
      const list = await f.attributes.list();
      return list.ok ? list.value.map((attribute) => attribute.name) : [];
    };

    expect(await f.attributes.move({ id: rank, direction: 'UP' })).toEqual({ ok: true, value: undefined });
    expect(await names()).toEqual(['Звання', 'Посада']);
    expect(await f.attributes.move({ id: post, direction: 'DOWN' })).toEqual({ ok: true, value: undefined });
    expect(await names()).toEqual(['Звання', 'Посада']);
    await f.attributes.move({ id: rank, direction: 'DOWN' });
    expect(await names()).toEqual(['Посада', 'Звання']);
    expect(await f.attributes.move({ id: 'missing', direction: 'UP' })).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' } });
  });

  it('sets whether an attribute is shown in the table', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    expect(await f.attributes.list()).toMatchObject({ ok: true, value: [{ showInTable: true }, { showInTable: true }] });

    expect(await f.attributes.setShownInTable({ id: rank, shown: false })).toEqual({ ok: true, value: undefined });
    expect(await f.attributes.list()).toMatchObject({ ok: true, value: [{ id: rank, showInTable: false }, { showInTable: true }] });
    expect(await f.attributes.setShownInTable({ id: 'missing', shown: true })).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' } });
  });

  it('activates a deactivated attribute and keeps its values', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    const created = await f.people.create({ name: 'Особа', gender: null, attributeValues: [{ attributeId: rank, value: 'солдат' }] });
    if (!created.ok) throw new Error('create failed');
    await f.attributes.deactivate(rank);

    expect(await f.attributes.activate(rank)).toEqual({ ok: true, value: undefined });
    expect(await f.attributes.list()).toMatchObject({ ok: true, value: [{ id: rank, isActive: true }, { isActive: true }] });
    expect(await f.people.list({ includeInactive: false })).toMatchObject({ ok: true, value: [{ attributeValues: [{ attributeId: rank, value: 'солдат' }] }] });
    expect(await f.attributes.activate('missing')).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' } });
  });

  it('moves an active attribute past a deactivated neighbour', async () => {
    const f = flow();
    const { rank, post } = await twoAttributes(f);
    const third = await f.attributes.create('Підрозділ');
    if (!third.ok) throw new Error('create failed');
    await f.attributes.deactivate(post);

    await f.attributes.move({ id: third.value.id, direction: 'UP' });

    const list = await f.attributes.list();
    expect(list.ok && list.value.filter((attribute) => attribute.isActive).map((attribute) => attribute.name)).toEqual(['Підрозділ', 'Звання']);
    expect(list.ok && list.value.map((attribute) => attribute.id)).toContain(rank);
  });

  it('deactivates an attribute and reports a missing one', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    expect(await f.attributes.deactivate(rank)).toEqual({ ok: true, value: undefined });
    expect(await f.attributes.list()).toMatchObject({ ok: true, value: [{ id: rank, isActive: false }, { isActive: true }] });
    expect(await f.attributes.deactivate('missing')).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' } });
  });
});
