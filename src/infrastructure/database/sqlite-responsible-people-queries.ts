import type BetterSqlite3 from 'better-sqlite3';
import type { ResponsiblePeopleQueries, ResponsiblePersonDto } from '../../application/ports/responsible-people-queries';

type Row = {
  id: string; name: string; isActive: number; updatedAt: string;
  gender: ResponsiblePersonDto['gender']; valuesJson: string;
};

export class SqliteResponsiblePeopleQueries implements ResponsiblePeopleQueries {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public list(input: { includeInactive: boolean }): readonly ResponsiblePersonDto[] {
    const rows = this.sqlite.prepare(`SELECT
        people.id, people.name, people.is_active AS isActive, people.updated_at AS updatedAt,
        genders.gender,
        (SELECT json_group_array(json_object('attributeId', attribute_id, 'value', value))
           FROM (SELECT attribute_id, value FROM responsible_person_attribute_values
                 WHERE person_id = people.id ORDER BY attribute_id)) AS valuesJson
      FROM responsible_people AS people
      LEFT JOIN responsible_person_genders AS genders ON genders.person_id = people.id
      ${input.includeInactive ? '' : 'WHERE people.is_active = 1'}
      ORDER BY people.name, people.id`).all() as Row[];
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      isActive: row.isActive === 1,
      updatedAt: row.updatedAt,
      gender: row.gender,
      attributeValues: JSON.parse(row.valuesJson) as ResponsiblePersonDto['attributeValues'],
    }));
  }
}
