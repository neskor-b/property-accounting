import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { ResponsiblePeopleCommands } from '../../src/application/responsible-people/responsible-people-commands';
import { PersonAttributeCommands } from '../../src/application/responsible-people/person-attribute-commands';
import { ResponsiblePeopleQueries } from '../../src/application/responsible-people/responsible-people-queries';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteLocationAssignmentWriter } from '../../src/infrastructure/database/locations/sqlite-location-assignment-writer';
import { SqliteResponsiblePeopleReader } from '../../src/infrastructure/database/responsible-people/sqlite-responsible-people-reader';
import { SqliteResponsiblePersonWriter } from '../../src/infrastructure/database/responsible-people/sqlite-responsible-person-writer';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

const databases: BetterSqlite3.Database[] = [];
afterEach(() => {
  for (const sqlite of databases.splice(0)) sqlite.close();
});

function flow() {
  const sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  databases.push(sqlite);
  let counter = 0;
  const createId = () => `id-${++counter}`;
  const transactions = new SqliteTransactionRunner(sqlite);
  const repository = new SqliteResponsiblePersonWriter();
  return {
    sqlite,
    queries: new ResponsiblePeopleQueries(new SqliteResponsiblePeopleReader(sqlite)),
    attributes: new PersonAttributeCommands(transactions, repository, createId),
    people: new ResponsiblePeopleCommands(
      transactions,
      repository,
      new SqliteLocationAssignmentWriter(),
      createId,
    ),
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
      name: ' Іваненко Олена Петрівна ',
      gender: 'FEMININE',
      attributeValues: [
        { attributeId: rank, value: ' солдат ' },
        { attributeId: post, value: '' },
      ],
      locationIds: [],
    });
    expect(created).toMatchObject({ ok: true });
    expect(await f.queries.list({ includeInactive: false })).toMatchObject({
      ok: true,
      value: [
        {
          name: 'Іваненко Олена Петрівна',
          isActive: true,
          gender: 'FEMININE',
          attributeValues: [{ attributeId: rank, value: 'солдат' }],
        },
      ],
    });
  });

  it('rejects an empty name and stores nothing', async () => {
    const f = flow();
    expect(
      await f.people.create({ name: '  ', gender: null, attributeValues: [], locationIds: [] }),
    ).toMatchObject({ ok: false, error: { code: 'REFERENCE_NAME_REQUIRED' } });
    expect(f.sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_people').get()).toEqual({
      total: 0,
    });
  });

  it('update sets and clears gender', async () => {
    const f = flow();
    const created = await f.people.create({
      name: 'Іваненко',
      gender: null,
      attributeValues: [],
      locationIds: [],
    });
    if (!created.ok) throw new Error('create failed');
    const read = async () => {
      const list = await f.queries.list({ includeInactive: false });
      return list.ok ? list.value[0].gender : 'failed';
    };

    await f.people.update({
      id: created.value.id,
      name: 'Іваненко',
      gender: 'FEMININE',
      attributeValues: [],
      locationIds: [],
    });
    expect(await read()).toBe('FEMININE');
    await f.people.update({
      id: created.value.id,
      name: 'Іваненко',
      gender: null,
      attributeValues: [],
      locationIds: [],
    });
    expect(await read()).toBeNull();
  });

  it('update fails for a missing person', async () => {
    const f = flow();
    expect(
      await f.people.update({
        id: 'missing',
        name: 'Хтось',
        gender: null,
        attributeValues: [],
        locationIds: [],
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        recordType: 'RESPONSIBLE_PERSON',
        recordId: 'missing',
      },
    });
  });

  it('rejects the whole save when an attribute became inactive', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    const created = await f.people.create({
      name: 'Стара назва',
      gender: null,
      attributeValues: [{ attributeId: rank, value: 'солдат' }],
      locationIds: [],
    });
    if (!created.ok) throw new Error('create failed');
    await f.attributes.deactivate(rank);

    const result = await f.people.update({
      id: created.value.id,
      name: 'Нова назва',
      gender: 'MASCULINE',
      attributeValues: [{ attributeId: rank, value: 'сержант' }],
      locationIds: [],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'PERSON_ATTRIBUTE_INACTIVE' } });
    expect(f.sqlite.prepare('SELECT name FROM responsible_people').all()).toEqual([
      { name: 'Стара назва' },
    ]);
    expect(
      f.sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_person_genders').get(),
    ).toEqual({ total: 0 });
    expect(f.sqlite.prepare('SELECT value FROM responsible_person_attribute_values').all()).toEqual(
      [{ value: 'солдат' }],
    );
  });

  it('update keeps values of inactive attributes', async () => {
    const f = flow();
    const { rank, post } = await twoAttributes(f);
    const created = await f.people.create({
      name: 'Особа',
      gender: null,
      attributeValues: [
        { attributeId: rank, value: 'солдат' },
        { attributeId: post, value: 'водій' },
      ],
      locationIds: [],
    });
    if (!created.ok) throw new Error('create failed');
    await f.attributes.deactivate(rank);

    await f.people.update({
      id: created.value.id,
      name: 'Особа',
      gender: null,
      attributeValues: [{ attributeId: post, value: 'механік' }],
      locationIds: [],
    });

    expect(
      f.sqlite
        .prepare(
          'SELECT attribute_id AS attributeId, value FROM responsible_person_attribute_values ORDER BY attribute_id',
        )
        .all(),
    ).toEqual(
      [
        { attributeId: rank, value: 'солдат' },
        { attributeId: post, value: 'механік' },
      ].sort((a, b) => a.attributeId.localeCompare(b.attributeId)),
    );
  });

  it('removes a value when it is blank', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    const created = await f.people.create({
      name: 'Особа',
      gender: null,
      attributeValues: [{ attributeId: rank, value: 'солдат' }],
      locationIds: [],
    });
    if (!created.ok) throw new Error('create failed');

    await f.people.update({
      id: created.value.id,
      name: 'Особа',
      gender: null,
      attributeValues: [{ attributeId: rank, value: '  ' }],
      locationIds: [],
    });

    expect(
      f.sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_person_attribute_values').get(),
    ).toEqual({ total: 0 });
  });

  it('lists inactive people only on request, with their values', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    await f.people.create({
      name: 'Активна',
      gender: null,
      attributeValues: [{ attributeId: rank, value: 'солдат' }],
      locationIds: [],
    });
    f.sqlite
      .prepare("INSERT INTO responsible_people (id, name, is_active) VALUES ('old', 'Стара', 0)")
      .run();

    const active = await f.queries.list({ includeInactive: false });
    const all = await f.queries.list({ includeInactive: true });
    expect(active.ok && active.value.map((person) => person.name)).toEqual(['Активна']);
    expect(all.ok && all.value.map((person) => person.name)).toEqual(['Активна', 'Стара']);
    expect(all.ok && all.value[1]).toMatchObject({ gender: null, attributeValues: [] });
  });

  it('renames an attribute and rejects a name already taken', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    expect(await f.attributes.rename({ id: rank, name: 'посада' })).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NAME_TAKEN' },
    });
    expect(await f.attributes.create(' ЗВАННЯ ')).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NAME_TAKEN' },
    });
    expect(await f.attributes.rename({ id: rank, name: 'Військове звання' })).toMatchObject({
      ok: true,
    });
    expect(await f.attributes.rename({ id: rank, name: '  ' })).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NAME_REQUIRED' },
    });
    expect(await f.attributes.rename({ id: 'missing', name: 'Нова' })).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' },
    });
  });

  it('sets whether an attribute is shown in the table', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    expect(await f.queries.listAttributes()).toMatchObject({
      ok: true,
      value: [{ showInTable: true }, { showInTable: true }],
    });

    expect(await f.attributes.setShownInTable({ id: rank, shown: false })).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await f.queries.listAttributes()).toMatchObject({
      ok: true,
      value: [{ id: rank, showInTable: false }, { showInTable: true }],
    });
    expect(await f.attributes.setShownInTable({ id: 'missing', shown: true })).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' },
    });
  });

  it('activates a deactivated attribute and keeps its values', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    const created = await f.people.create({
      name: 'Особа',
      gender: null,
      attributeValues: [{ attributeId: rank, value: 'солдат' }],
      locationIds: [],
    });
    if (!created.ok) throw new Error('create failed');
    await f.attributes.deactivate(rank);

    expect(await f.attributes.activate(rank)).toEqual({ ok: true, value: undefined });
    expect(await f.queries.listAttributes()).toMatchObject({
      ok: true,
      value: [{ id: rank, isActive: true }, { isActive: true }],
    });
    expect(await f.queries.list({ includeInactive: false })).toMatchObject({
      ok: true,
      value: [{ attributeValues: [{ attributeId: rank, value: 'солдат' }] }],
    });
    expect(await f.attributes.activate('missing')).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' },
    });
  });

  it('deactivates an attribute and reports a missing one', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    expect(await f.attributes.deactivate(rank)).toEqual({ ok: true, value: undefined });
    expect(await f.queries.listAttributes()).toMatchObject({
      ok: true,
      value: [{ id: rank, isActive: false }, { isActive: true }],
    });
    expect(await f.attributes.deactivate('missing')).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' },
    });
  });

  describe('location assignments', () => {
    function addLocations(f: ReturnType<typeof flow>, ids: readonly string[]) {
      for (const id of ids)
        f.sqlite.prepare('INSERT INTO locations (id, name) VALUES (?, ?)').run(id, `Місце ${id}`);
    }
    const assignmentRows = (f: ReturnType<typeof flow>) =>
      f.sqlite
        .prepare(
          'SELECT location_id AS locationId FROM location_person_assignments ORDER BY location_id',
        )
        .all();

    it('creates a person with locations and lists them ordered by location id', async () => {
      const f = flow();
      addLocations(f, ['loc-a', 'loc-b']);
      const created = await f.people.create({
        name: 'Іваненко',
        gender: null,
        attributeValues: [],
        locationIds: ['loc-b', 'loc-a'],
      });
      expect(created).toMatchObject({ ok: true });
      expect(await f.queries.list({ includeInactive: false })).toMatchObject({
        ok: true,
        value: [{ locationIds: ['loc-a', 'loc-b'] }],
      });
    });

    it('rejects an unknown location and stores no person', async () => {
      const f = flow();
      expect(
        await f.people.create({
          name: 'Іваненко',
          gender: null,
          attributeValues: [],
          locationIds: ['missing'],
        }),
      ).toMatchObject({ ok: false, error: { code: 'PERSON_LOCATION_NOT_FOUND' } });
      expect(f.sqlite.prepare('SELECT COUNT(*) AS total FROM responsible_people').get()).toEqual({
        total: 0,
      });
    });

    it('keeps an assignment to a deactivated location when the person is edited', async () => {
      const f = flow();
      addLocations(f, ['loc-a']);
      const created = await f.people.create({
        name: 'Іваненко',
        gender: null,
        attributeValues: [],
        locationIds: ['loc-a'],
      });
      if (!created.ok) throw new Error('create failed');
      f.sqlite.prepare('UPDATE locations SET is_active = 0 WHERE id = ?').run('loc-a');

      const updated = await f.people.update({
        id: created.value.id,
        name: 'Іваненко Олена',
        gender: null,
        attributeValues: [],
        locationIds: ['loc-a'],
      });
      expect(updated).toEqual({ ok: true, value: undefined });
      expect(await f.queries.list({ includeInactive: false })).toMatchObject({
        ok: true,
        value: [{ name: 'Іваненко Олена', locationIds: ['loc-a'] }],
      });
    });

    it('rejects a new assignment to a deactivated location and keeps the person unchanged', async () => {
      const f = flow();
      addLocations(f, ['loc-c']);
      f.sqlite.prepare('UPDATE locations SET is_active = 0 WHERE id = ?').run('loc-c');
      const created = await f.people.create({
        name: 'Іваненко',
        gender: null,
        attributeValues: [],
        locationIds: [],
      });
      if (!created.ok) throw new Error('create failed');

      expect(
        await f.people.update({
          id: created.value.id,
          name: 'Інше імʼя',
          gender: null,
          attributeValues: [],
          locationIds: ['loc-c'],
        }),
      ).toMatchObject({ ok: false, error: { code: 'PERSON_LOCATION_INACTIVE' } });
      expect(await f.queries.list({ includeInactive: false })).toMatchObject({
        ok: true,
        value: [{ name: 'Іваненко', locationIds: [] }],
      });
    });

    it('stores one row for a location repeated in the request', async () => {
      const f = flow();
      addLocations(f, ['loc-a']);
      expect(
        await f.people.create({
          name: 'Іваненко',
          gender: null,
          attributeValues: [],
          locationIds: ['loc-a', 'loc-a'],
        }),
      ).toMatchObject({ ok: true });
      expect(assignmentRows(f)).toEqual([{ locationId: 'loc-a' }]);
    });

    it('removes every assignment when update sends an empty list', async () => {
      const f = flow();
      addLocations(f, ['loc-a', 'loc-b']);
      const created = await f.people.create({
        name: 'Іваненко',
        gender: null,
        attributeValues: [],
        locationIds: ['loc-a', 'loc-b'],
      });
      if (!created.ok) throw new Error('create failed');
      await f.people.update({
        id: created.value.id,
        name: 'Іваненко',
        gender: null,
        attributeValues: [],
        locationIds: [],
      });
      expect(assignmentRows(f)).toEqual([]);
    });
  });
});
