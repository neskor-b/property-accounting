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

describe('person attribute deletion', () => {
  it.each([false, true])(
    'deletes all values and visibility settings (inactive=%s), keeping people and other attributes',
    async (inactive) => {
      const f = flow();
      const { rank, post } = await twoAttributes(f);
      for (const name of ['Особа 1', 'Особа 2']) {
        expect(
          await f.people.create({
            name,
            gender: 'FEMININE',
            attributeValues: [
              { attributeId: rank, value: 'солдат' },
              { attributeId: post, value: 'водій' },
            ],
            locationIds: [],
          }),
        ).toMatchObject({ ok: true });
      }
      f.sqlite.prepare('UPDATE responsible_people SET is_active = 0 WHERE name = ?').run('Особа 2');
      await f.attributes.setShownInTable({ id: rank, shown: false });
      if (inactive) await f.attributes.deactivate(rank);
      expect(await f.attributes.delete(rank)).toEqual({ ok: true, value: undefined });
      expect(await f.queries.listAttributes()).toMatchObject({ ok: true, value: [{ id: post }] });
      expect(
        f.sqlite.prepare('SELECT * FROM responsible_person_attributes_hidden_in_table').all(),
      ).toEqual([]);
      const people = await f.queries.list({ includeInactive: true });
      expect(people.ok && people.value).toHaveLength(2);
      expect(
        people.ok &&
          people.value.every(
            (person) =>
              person.gender === 'FEMININE' &&
              person.attributeValues.length === 1 &&
              person.attributeValues[0].attributeId === post,
          ),
      ).toBe(true);
      expect(await f.attributes.create('Звання')).toMatchObject({ ok: true });
      expect(f.sqlite.pragma('foreign_key_check')).toEqual([]);
    },
  );

  it('blocks a template-bound attribute without changing data, then permits deletion after unbinding', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    await f.people.create({
      name: 'Особа',
      gender: null,
      attributeValues: [{ attributeId: rank, value: 'солдат' }],
      locationIds: [],
    });
    await f.attributes.setShownInTable({ id: rank, shown: false });
    f.sqlite
      .prepare(
        `INSERT INTO document_templates
      (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
      VALUES ('template', 'Шаблон', 'template.docx', X'00', 'hash', '', '')`,
      )
      .run();
    f.sqlite
      .prepare(
        `INSERT INTO document_template_person_attribute_fields
      (template_id, list_name, field_name, attribute_id) VALUES ('template', '', 'Звання', ?)`,
      )
      .run(rank);
    expect(await f.attributes.delete(rank)).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_IN_USE' },
    });
    expect(
      f.sqlite
        .prepare('SELECT value FROM responsible_person_attribute_values WHERE attribute_id = ?')
        .all(rank),
    ).toEqual([{ value: 'солдат' }]);
    expect(
      f.sqlite
        .prepare('SELECT attribute_id FROM responsible_person_attributes_hidden_in_table')
        .all(),
    ).toEqual([{ attribute_id: rank }]);
    expect(await f.queries.listAttributes()).toMatchObject({ ok: true, value: [{ id: rank }, {}] });
    f.sqlite.prepare('DELETE FROM document_template_person_attribute_fields').run();
    expect(await f.attributes.delete(rank)).toEqual({ ok: true, value: undefined });
  });

  it('reports a missing attribute', async () => {
    const f = flow();
    expect(await f.attributes.delete('missing')).toMatchObject({
      ok: false,
      error: { code: 'PERSON_ATTRIBUTE_NOT_FOUND' },
    });
  });

  it('rolls back all changes if storage fails midway', async () => {
    const f = flow();
    const { rank } = await twoAttributes(f);
    await f.people.create({
      name: 'Особа',
      gender: null,
      attributeValues: [{ attributeId: rank, value: 'солдат' }],
      locationIds: [],
    });
    await f.attributes.setShownInTable({ id: rank, shown: false });
    f.sqlite
      .exec(`CREATE TRIGGER prevent_attribute_delete BEFORE DELETE ON responsible_person_attributes
      BEGIN SELECT RAISE(ABORT, 'storage failure'); END;`);
    expect(await f.attributes.delete(rank)).toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });
    expect(
      f.sqlite
        .prepare('SELECT value FROM responsible_person_attribute_values WHERE attribute_id = ?')
        .all(rank),
    ).toEqual([{ value: 'солдат' }]);
    expect(
      f.sqlite
        .prepare('SELECT attribute_id FROM responsible_person_attributes_hidden_in_table')
        .all(),
    ).toEqual([{ attribute_id: rank }]);
    expect(await f.queries.listAttributes()).toMatchObject({ ok: true, value: [{ id: rank }, {}] });
  });
});
