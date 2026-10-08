import type BetterSqlite3 from 'better-sqlite3';
import type {
  AssignableState,
  LocationAssignmentWriter,
} from '../../../application/locations/ports';

type Database = BetterSqlite3.Database;
type StateRow = { id: string; isActive: number };

/** SQLite `LocationAssignmentWriter` over `location_person_assignments`. */
export class SqliteLocationAssignmentWriter implements LocationAssignmentWriter<Database> {
  public listLocationStates(
    transaction: Database,
    input: { readonly ids: readonly string[] },
  ): readonly AssignableState[] {
    return this.listStates(transaction, 'locations', input.ids);
  }

  public listPersonStates(
    transaction: Database,
    input: { readonly ids: readonly string[] },
  ): readonly AssignableState[] {
    return this.listStates(transaction, 'responsible_people', input.ids);
  }

  public listLocationIdsOfPerson(
    transaction: Database,
    input: { readonly personId: string },
  ): readonly string[] {
    return (
      transaction
        .prepare('SELECT location_id AS id FROM location_person_assignments WHERE person_id = ?')
        .all(input.personId) as { id: string }[]
    ).map((row) => row.id);
  }

  public listPersonIdsOfLocation(
    transaction: Database,
    input: { readonly locationId: string },
  ): readonly string[] {
    return (
      transaction
        .prepare('SELECT person_id AS id FROM location_person_assignments WHERE location_id = ?')
        .all(input.locationId) as { id: string }[]
    ).map((row) => row.id);
  }

  public replaceLocationsOfPerson(
    transaction: Database,
    input: { readonly personId: string; readonly locationIds: readonly string[] },
  ): void {
    transaction
      .prepare('DELETE FROM location_person_assignments WHERE person_id = ?')
      .run(input.personId);
    const insert = transaction.prepare(
      'INSERT INTO location_person_assignments (location_id, person_id) VALUES (?, ?)',
    );
    for (const locationId of input.locationIds) insert.run(locationId, input.personId);
  }

  public replacePeopleOfLocation(
    transaction: Database,
    input: { readonly locationId: string; readonly personIds: readonly string[] },
  ): void {
    transaction
      .prepare('DELETE FROM location_person_assignments WHERE location_id = ?')
      .run(input.locationId);
    const insert = transaction.prepare(
      'INSERT INTO location_person_assignments (location_id, person_id) VALUES (?, ?)',
    );
    for (const personId of input.personIds) insert.run(input.locationId, personId);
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
