import type BetterSqlite3 from 'better-sqlite3';
import type { ResponsiblePeopleReader } from '../../../application/responsible-people/ports';
import type {
  PersonAttributeDto,
  ResponsiblePersonDto,
} from '../../../shared/responsible-people/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';
import { selectPersonAttributes } from './sqlite-responsible-person-writer';

type Row = {
  id: string;
  name: string;
  isActive: number;
  updatedAt: string;
  gender: ResponsiblePersonDto['gender'];
  valuesJson: string;
};

/** SQLite `ResponsiblePeopleReader`; a storage error becomes `StorageFailure`. */
export class SqliteResponsiblePeopleReader implements ResponsiblePeopleReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public listPeople(input: { readonly includeInactive: boolean }) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => this.selectPeople(input.includeInactive),
    });
  }

  public listAttributes() {
    return readOrStorageFailure<readonly PersonAttributeDto[]>({
      sqlite: this.sqlite,
      read: () => selectPersonAttributes(this.sqlite),
    });
  }

  private selectPeople(includeInactive: boolean): readonly ResponsiblePersonDto[] {
    const rows = this.sqlite
      .prepare(
        `SELECT
        people.id, people.name, people.is_active AS isActive, people.updated_at AS updatedAt,
        genders.gender,
        (SELECT json_group_array(json_object('attributeId', attribute_id, 'value', value))
           FROM (SELECT attribute_id, value FROM responsible_person_attribute_values
                 WHERE person_id = people.id ORDER BY attribute_id)) AS valuesJson
      FROM responsible_people AS people
      LEFT JOIN responsible_person_genders AS genders ON genders.person_id = people.id
      ${includeInactive ? '' : 'WHERE people.is_active = 1'}
      ORDER BY people.name, people.id`,
      )
      .all() as Row[];
    const locationIdsByPerson = new Map<string, string[]>();
    const assignments = this.sqlite
      .prepare(
        'SELECT person_id AS personId, location_id AS locationId FROM location_person_assignments ORDER BY location_id',
      )
      .all() as { personId: string; locationId: string }[];
    for (const { personId, locationId } of assignments) {
      const ids = locationIdsByPerson.get(personId) ?? [];
      ids.push(locationId);
      locationIdsByPerson.set(personId, ids);
    }
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      isActive: row.isActive === 1,
      updatedAt: row.updatedAt,
      gender: row.gender,
      locationIds: locationIdsByPerson.get(row.id) ?? [],
      attributeValues: JSON.parse(row.valuesJson) as ResponsiblePersonDto['attributeValues'],
    }));
  }
}
