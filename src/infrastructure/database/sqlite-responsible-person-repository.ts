import type BetterSqlite3 from 'better-sqlite3';
import type { ResponsiblePersonRepository, StoredPersonAttribute } from '../../application/ports/responsible-person-repository';
import type { GrammaticalGender } from '../../domain/inflection';

type RepositorySystem = { readonly now: () => string };
const defaultSystem: RepositorySystem = { now: () => new Date().toISOString() };

type Database = BetterSqlite3.Database;

export class SqliteResponsiblePersonRepository implements ResponsiblePersonRepository<Database> {
  public constructor(private readonly system: RepositorySystem = defaultSystem) {}

  public listAttributes(input: { transaction: Database }): readonly StoredPersonAttribute[] {
    const rows = input.transaction.prepare(`SELECT attributes.id, attributes.name, attributes.sort_order AS sortOrder,
        attributes.is_active AS isActive, hidden.attribute_id IS NULL AS showInTable
      FROM responsible_person_attributes AS attributes
      LEFT JOIN responsible_person_attributes_hidden_in_table AS hidden ON hidden.attribute_id = attributes.id
      ORDER BY attributes.sort_order`).all() as (Omit<StoredPersonAttribute, 'isActive' | 'showInTable'> & { isActive: number; showInTable: number })[];
    return rows.map((row) => ({ ...row, isActive: row.isActive === 1, showInTable: row.showInTable === 1 }));
  }

  public attributeNameTaken(input: { transaction: Database; folded: string; exceptId: string | null }): boolean {
    return input.transaction.prepare('SELECT 1 FROM responsible_person_attributes WHERE name_folded = ? AND id IS NOT ?')
      .get(input.folded, input.exceptId) !== undefined;
  }

  public insertAttribute(input: { transaction: Database; attribute: { id: string; name: string; folded: string } }): StoredPersonAttribute {
    const { transaction, attribute } = input;
    const now = this.system.now();
    const sortOrder = (transaction.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM responsible_person_attributes').get() as { next: number }).next;
    transaction.prepare(`INSERT INTO responsible_person_attributes (id, name, name_folded, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(attribute.id, attribute.name, attribute.folded, sortOrder, now, now);
    return { id: attribute.id, name: attribute.name, sortOrder, isActive: true, showInTable: true };
  }

  public renameAttribute(input: { transaction: Database; id: string; name: string; folded: string }): void {
    input.transaction.prepare('UPDATE responsible_person_attributes SET name = ?, name_folded = ?, updated_at = ? WHERE id = ?')
      .run(input.name, input.folded, this.system.now(), input.id);
  }

  public deactivateAttribute(input: { transaction: Database; id: string }): void {
    input.transaction.prepare('UPDATE responsible_person_attributes SET is_active = 0, updated_at = ? WHERE id = ?')
      .run(this.system.now(), input.id);
  }

  public attributeUsedByTemplate(input: { transaction: Database; id: string }): boolean {
    return input.transaction.prepare('SELECT 1 FROM document_template_person_attribute_fields WHERE attribute_id = ? LIMIT 1')
      .get(input.id) !== undefined;
  }

  public deleteAttribute(input: { transaction: Database; id: string }): void {
    const { transaction, id } = input;
    transaction.prepare('DELETE FROM responsible_person_attribute_values WHERE attribute_id = ?').run(id);
    transaction.prepare('DELETE FROM responsible_person_attributes_hidden_in_table WHERE attribute_id = ?').run(id);
    transaction.prepare('DELETE FROM responsible_person_attributes WHERE id = ?').run(id);
  }

  public setAttributeShownInTable(input: { transaction: Database; id: string; shown: boolean }): void {
    input.transaction.prepare(input.shown
      ? 'DELETE FROM responsible_person_attributes_hidden_in_table WHERE attribute_id = ?'
      : 'INSERT OR IGNORE INTO responsible_person_attributes_hidden_in_table (attribute_id) VALUES (?)').run(input.id);
  }

  public activateAttribute(input: { transaction: Database; id: string }): void {
    input.transaction.prepare('UPDATE responsible_person_attributes SET is_active = 1, updated_at = ? WHERE id = ?')
      .run(this.system.now(), input.id);
  }

  public insertPerson(input: { transaction: Database; person: { id: string; name: string } }): void {
    const now = this.system.now();
    input.transaction.prepare('INSERT INTO responsible_people (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(input.person.id, input.person.name, now, now);
  }

  public renamePerson(input: { transaction: Database; id: string; name: string }): boolean {
    return input.transaction.prepare('UPDATE responsible_people SET name = ?, updated_at = ? WHERE id = ?')
      .run(input.name, this.system.now(), input.id).changes > 0;
  }

  public savePersonGender(input: { transaction: Database; personId: string; gender: GrammaticalGender | null }): void {
    const { transaction, personId, gender } = input;
    if (gender === null) {
      transaction.prepare('DELETE FROM responsible_person_genders WHERE person_id = ?').run(personId);
      return;
    }
    transaction.prepare(`INSERT INTO responsible_person_genders (person_id, gender) VALUES (?, ?)
      ON CONFLICT(person_id) DO UPDATE SET gender = excluded.gender`).run(personId, gender);
  }

  public listLocationStates(input: { transaction: Database; ids: readonly string[] }): readonly { id: string; isActive: boolean }[] {
    const find = input.transaction.prepare('SELECT id, is_active AS isActive FROM locations WHERE id = ?');
    const states: { id: string; isActive: boolean }[] = [];
    for (const id of new Set(input.ids)) {
      const row = find.get(id) as { id: string; isActive: number } | undefined;
      if (row) states.push({ id: row.id, isActive: row.isActive === 1 });
    }
    return states;
  }

  public listLocationAssignments(input: { transaction: Database; personId: string }): readonly string[] {
    return (input.transaction.prepare('SELECT location_id AS locationId FROM location_person_assignments WHERE person_id = ?')
      .all(input.personId) as { locationId: string }[]).map((row) => row.locationId);
  }

  public replaceLocationAssignments(input: { transaction: Database; personId: string; locationIds: readonly string[] }): void {
    const { transaction, personId } = input;
    transaction.prepare('DELETE FROM location_person_assignments WHERE person_id = ?').run(personId);
    const insert = transaction.prepare('INSERT INTO location_person_assignments (location_id, person_id) VALUES (?, ?)');
    for (const locationId of input.locationIds) insert.run(locationId, personId);
  }

  public findPersonState(input: { transaction: Database; id: string }): { id: string; isActive: boolean } | null {
    const row = input.transaction.prepare('SELECT id, is_active AS isActive FROM responsible_people WHERE id = ?')
      .get(input.id) as { id: string; isActive: number } | undefined;
    return row ? { id: row.id, isActive: row.isActive === 1 } : null;
  }

  public addLocationAssignment(input: { transaction: Database; locationId: string; personId: string }): void {
    input.transaction.prepare('INSERT OR IGNORE INTO location_person_assignments (location_id, person_id) VALUES (?, ?)')
      .run(input.locationId, input.personId);
  }

  public removeLocationAssignment(input: { transaction: Database; locationId: string; personId: string }): void {
    input.transaction.prepare('DELETE FROM location_person_assignments WHERE location_id = ? AND person_id = ?')
      .run(input.locationId, input.personId);
  }

  public saveAttributeValues(input: {
    transaction: Database; personId: string;
    upserts: readonly { attributeId: string; value: string }[]; removals: readonly string[];
  }): void {
    const { transaction, personId } = input;
    const upsert = transaction.prepare(`INSERT INTO responsible_person_attribute_values (person_id, attribute_id, value)
      VALUES (?, ?, ?) ON CONFLICT(person_id, attribute_id) DO UPDATE SET value = excluded.value`);
    for (const change of input.upserts) upsert.run(personId, change.attributeId, change.value);
    const remove = transaction.prepare('DELETE FROM responsible_person_attribute_values WHERE person_id = ? AND attribute_id = ?');
    for (const attributeId of input.removals) remove.run(personId, attributeId);
  }
}
