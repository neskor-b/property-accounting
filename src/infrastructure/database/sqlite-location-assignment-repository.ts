import type BetterSqlite3 from 'better-sqlite3';
import type {
  AssignableState,
  LocationAssignmentRepository,
} from '../../application/ports/location-assignment-repository';

type Database = BetterSqlite3.Database;
type StateRow = { id: string; isActive: number };

export class SqliteLocationAssignmentRepository implements LocationAssignmentRepository<Database> {
  public listLocationStates(input: {
    transaction: Database;
    ids: readonly string[];
  }): readonly AssignableState[] {
    return this.listStates(input.transaction, 'locations', input.ids);
  }

  public listPersonStates(input: {
    transaction: Database;
    ids: readonly string[];
  }): readonly AssignableState[] {
    return this.listStates(input.transaction, 'responsible_people', input.ids);
  }

  public listLocationIdsOfPerson(input: {
    transaction: Database;
    personId: string;
  }): readonly string[] {
    return (
      input.transaction
        .prepare('SELECT location_id AS id FROM location_person_assignments WHERE person_id = ?')
        .all(input.personId) as { id: string }[]
    ).map((row) => row.id);
  }

  public listPersonIdsOfLocation(input: {
    transaction: Database;
    locationId: string;
  }): readonly string[] {
    return (
      input.transaction
        .prepare('SELECT person_id AS id FROM location_person_assignments WHERE location_id = ?')
        .all(input.locationId) as { id: string }[]
    ).map((row) => row.id);
  }

  public replaceLocationsOfPerson(input: {
    transaction: Database;
    personId: string;
    locationIds: readonly string[];
  }): void {
    const { transaction, personId } = input;
    transaction
      .prepare('DELETE FROM location_person_assignments WHERE person_id = ?')
      .run(personId);
    const insert = transaction.prepare(
      'INSERT INTO location_person_assignments (location_id, person_id) VALUES (?, ?)',
    );
    for (const locationId of input.locationIds) insert.run(locationId, personId);
  }

  public replacePeopleOfLocation(input: {
    transaction: Database;
    locationId: string;
    personIds: readonly string[];
  }): void {
    const { transaction, locationId } = input;
    transaction
      .prepare('DELETE FROM location_person_assignments WHERE location_id = ?')
      .run(locationId);
    const insert = transaction.prepare(
      'INSERT INTO location_person_assignments (location_id, person_id) VALUES (?, ?)',
    );
    for (const personId of input.personIds) insert.run(locationId, personId);
  }

  // One query for any number of ids: the ids travel as a single JSON parameter, so neither a loop of
  // lookups nor SQLite's bound-variable limit applies. `table` is a literal chosen by this class.
  private listStates(
    transaction: Database,
    table: 'locations' | 'responsible_people',
    ids: readonly string[],
  ): readonly AssignableState[] {
    const rows = transaction
      .prepare(
        `SELECT id, is_active AS isActive FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`,
      )
      .all(JSON.stringify([...new Set(ids)])) as StateRow[];
    return rows.map((row) => ({ id: row.id, isActive: row.isActive === 1 }));
  }
}
