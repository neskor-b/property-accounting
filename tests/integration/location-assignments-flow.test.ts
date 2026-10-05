import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { ManageLocationAssignments } from '../../src/application/use-cases/responsible-people/manage-location-assignments';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteResponsiblePersonRepository } from '../../src/infrastructure/database/sqlite-responsible-person-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

const databases: BetterSqlite3.Database[] = [];
afterEach(() => { for (const sqlite of databases.splice(0)) sqlite.close(); });

function flow() {
  const sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  databases.push(sqlite);
  sqlite.prepare("INSERT INTO locations (id, name) VALUES ('loc-a', 'Склад'), ('loc-b', 'Підрозділ')").run();
  sqlite.prepare(`INSERT INTO responsible_people (id, name, created_at, updated_at)
    VALUES ('p-1', 'Іваненко', '2026-10-01', '2026-10-01'), ('p-2', 'Петренко', '2026-10-01', '2026-10-01')`).run();
  const assignments = new ManageLocationAssignments(new SqliteTransactionRunner(sqlite), new SqliteResponsiblePersonRepository());
  const rows = () => sqlite
    .prepare('SELECT location_id AS locationId, person_id AS personId FROM location_person_assignments ORDER BY location_id, person_id')
    .all();
  return { sqlite, assignments, rows };
}

describe('location assignments flow', () => {
  it('assigns an active person to an active location', async () => {
    const f = flow();
    expect(await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1'] })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-1' }]);
  });

  it('treats a repeated assignment of the same pair as success with one row', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1'] });
    expect(await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1'] })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-1' }]);
  });

  it('rejects an unknown location, an unknown person and writes nothing', async () => {
    const f = flow();
    expect(await f.assignments.assign({ locationId: 'missing', personIds: ['p-1'] }))
      .toMatchObject({ ok: false, error: { code: 'PERSON_LOCATION_NOT_FOUND' } });
    expect(await f.assignments.assign({ locationId: 'loc-a', personIds: ['missing'] }))
      .toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'RESPONSIBLE_PERSON', recordId: 'missing' } });
    expect(f.rows()).toEqual([]);
  });

  it('rejects a new assignment to a deactivated location but lets the existing one be removed', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1'] });
    f.sqlite.prepare("UPDATE locations SET is_active = 0 WHERE id IN ('loc-a', 'loc-b')").run();
    expect(await f.assignments.assign({ locationId: 'loc-b', personIds: ['p-1'] }))
      .toMatchObject({ ok: false, error: { code: 'PERSON_LOCATION_INACTIVE' } });
    expect(await f.assignments.unassign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([]);
  });

  it('rejects a deactivated person for a new assignment but lets an existing one be removed', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1'] });
    f.sqlite.prepare("UPDATE responsible_people SET is_active = 0 WHERE id = 'p-1'").run();
    expect(await f.assignments.assign({ locationId: 'loc-b', personIds: ['p-1'] }))
      .toMatchObject({ ok: false, error: { code: 'PERSON_INACTIVE' } });
    expect(await f.assignments.unassign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([]);
  });

  it('assigns several people in one call', async () => {
    const f = flow();
    expect(await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-2', 'p-1'] })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([
      { locationId: 'loc-a', personId: 'p-1' },
      { locationId: 'loc-a', personId: 'p-2' },
    ]);
  });

  it('stores one row for a person repeated in the request and keeps an already assigned pair', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1'] });
    expect(await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1', 'p-2', 'p-2'] })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([
      { locationId: 'loc-a', personId: 'p-1' },
      { locationId: 'loc-a', personId: 'p-2' },
    ]);
  });

  it('writes nothing when one person in the list is unknown or deactivated', async () => {
    const f = flow();
    f.sqlite.prepare("UPDATE responsible_people SET is_active = 0 WHERE id = 'p-2'").run();
    expect(await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1', 'p-2'] }))
      .toMatchObject({ ok: false, error: { code: 'PERSON_INACTIVE' } });
    expect(await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1', 'missing'] }))
      .toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND', recordId: 'missing' } });
    expect(f.rows()).toEqual([]);
  });

  it('removes only the requested pair and treats a missing pair as success', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-1'] });
    await f.assignments.assign({ locationId: 'loc-a', personIds: ['p-2'] });
    await f.assignments.assign({ locationId: 'loc-b', personIds: ['p-1'] });
    expect(await f.assignments.unassign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(await f.assignments.unassign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([
      { locationId: 'loc-a', personId: 'p-2' },
      { locationId: 'loc-b', personId: 'p-1' },
    ]);
  });
});
