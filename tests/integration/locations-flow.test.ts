import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { LocationCommands } from '../../src/application/locations/location-commands';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteLocationAssignmentWriter } from '../../src/infrastructure/database/locations/sqlite-location-assignment-writer';
import { SqliteLocationWriter } from '../../src/infrastructure/database/locations/sqlite-location-writer';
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
  sqlite
    .prepare("INSERT INTO locations (id, name) VALUES ('loc-a', 'Склад'), ('loc-b', 'Підрозділ')")
    .run();
  sqlite
    .prepare(
      `INSERT INTO responsible_people (id, name, created_at, updated_at) VALUES
    ('p-1', 'Іваненко', '2026-10-01', '2026-10-01'),
    ('p-2', 'Петренко', '2026-10-01', '2026-10-01'),
    ('p-3', 'Сидоренко', '2026-10-01', '2026-10-01')`,
    )
    .run();
  const locations = new LocationCommands(
    new SqliteTransactionRunner(sqlite),
    new SqliteLocationWriter({ now: () => '2026-10-08T00:00:00.000Z' }),
    new SqliteLocationAssignmentWriter(),
  );
  const rows = () =>
    sqlite
      .prepare(
        'SELECT location_id AS locationId, person_id AS personId FROM location_person_assignments ORDER BY location_id, person_id',
      )
      .all();
  const nameOf = (id: string) =>
    (sqlite.prepare('SELECT name FROM locations WHERE id = ?').get(id) as { name: string }).name;
  return { sqlite, locations, rows, nameOf };
}

const ok = { ok: true, value: undefined };

describe('LocationCommands.update', () => {
  it('renames the location and sets its people in one call', async () => {
    const f = flow();
    expect(
      await f.locations.update({ id: 'loc-a', name: '  Новий склад ', personIds: ['p-2', 'p-1'] }),
    ).toEqual(ok);
    expect(f.nameOf('loc-a')).toBe('Новий склад');
    expect(f.rows()).toEqual([
      { locationId: 'loc-a', personId: 'p-1' },
      { locationId: 'loc-a', personId: 'p-2' },
    ]);
  });

  it('makes the assignments exactly the requested set and leaves other locations alone', async () => {
    const f = flow();
    await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-1'] });
    await f.locations.update({ id: 'loc-b', name: 'Підрозділ', personIds: ['p-1'] });
    expect(
      await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-2', 'p-3'] }),
    ).toEqual(ok);
    expect(f.rows()).toEqual([
      { locationId: 'loc-a', personId: 'p-2' },
      { locationId: 'loc-a', personId: 'p-3' },
      { locationId: 'loc-b', personId: 'p-1' },
    ]);
    expect(await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: [] })).toEqual(ok);
    expect(f.rows()).toEqual([{ locationId: 'loc-b', personId: 'p-1' }]);
  });

  it('stores one row for a person repeated in the request', async () => {
    const f = flow();
    expect(
      await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-1', 'p-1'] }),
    ).toEqual(ok);
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-1' }]);
  });

  it('rejects a blank name and a missing location without writing anything', async () => {
    const f = flow();
    await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-1'] });
    expect(
      await f.locations.update({ id: 'loc-a', name: '   ', personIds: ['p-2'] }),
    ).toMatchObject({ ok: false, error: { code: 'REFERENCE_NAME_REQUIRED' } });
    expect(
      await f.locations.update({ id: 'missing', name: 'Інше', personIds: ['p-2'] }),
    ).toMatchObject({ ok: false, error: { code: 'PERSON_LOCATION_NOT_FOUND' } });
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-1' }]);
  });

  it('writes nothing when one requested person is unknown or deactivated', async () => {
    const f = flow();
    await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-1'] });
    f.sqlite.prepare("UPDATE responsible_people SET is_active = 0 WHERE id = 'p-3'").run();
    expect(
      await f.locations.update({ id: 'loc-a', name: 'Перейменовано', personIds: ['p-2', 'p-3'] }),
    ).toMatchObject({ ok: false, error: { code: 'PERSON_INACTIVE' } });
    expect(
      await f.locations.update({
        id: 'loc-a',
        name: 'Перейменовано',
        personIds: ['p-2', 'missing'],
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        recordType: 'RESPONSIBLE_PERSON',
        recordId: 'missing',
      },
    });
    expect(f.nameOf('loc-a')).toBe('Склад');
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-1' }]);
  });

  it('keeps an assignment of a person deactivated since, and lets it be removed', async () => {
    const f = flow();
    await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-1'] });
    f.sqlite.prepare("UPDATE responsible_people SET is_active = 0 WHERE id = 'p-1'").run();
    expect(
      await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-1', 'p-2'] }),
    ).toEqual(ok);
    expect(f.rows()).toEqual([
      { locationId: 'loc-a', personId: 'p-1' },
      { locationId: 'loc-a', personId: 'p-2' },
    ]);
    expect(await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-2'] })).toEqual(
      ok,
    );
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-2' }]);
  });

  it('on a deactivated location refuses new people but still renames, keeps and removes', async () => {
    const f = flow();
    await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-1', 'p-2'] });
    f.sqlite.prepare("UPDATE locations SET is_active = 0 WHERE id = 'loc-a'").run();
    expect(
      await f.locations.update({ id: 'loc-a', name: 'Склад', personIds: ['p-1', 'p-2', 'p-3'] }),
    ).toMatchObject({ ok: false, error: { code: 'PERSON_LOCATION_INACTIVE' } });
    expect(f.rows()).toHaveLength(2);
    expect(
      await f.locations.update({ id: 'loc-a', name: 'Архівний склад', personIds: ['p-1'] }),
    ).toEqual(ok);
    expect(f.nameOf('loc-a')).toBe('Архівний склад');
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-1' }]);
  });
});
