import type BetterSqlite3 from 'better-sqlite3';
import type { ResponsiblePersonWriter } from '../../../application/responsible-people/ports';
import type { GrammaticalGender } from '../../../domain/inflection';
import type { PersonAttributeDto } from '../../../shared/responsible-people/contract';

type WriterSystem = { readonly now: () => string };
const defaultSystem: WriterSystem = { now: () => new Date().toISOString() };

type Database = BetterSqlite3.Database;

type AttributeRow = Omit<PersonAttributeDto, 'isActive' | 'showInTable'> & {
  isActive: number;
  showInTable: number;
};

/** Every requisite in display order; shared by the writer's checks and the reader's screen query. */
export function selectPersonAttributes(database: Database): readonly PersonAttributeDto[] {
  const rows = database
    .prepare(
      `SELECT attributes.id, attributes.name, attributes.sort_order AS sortOrder,
        attributes.is_active AS isActive, hidden.attribute_id IS NULL AS showInTable
      FROM responsible_person_attributes AS attributes
      LEFT JOIN responsible_person_attributes_hidden_in_table AS hidden ON hidden.attribute_id = attributes.id
      ORDER BY attributes.sort_order`,
    )
    .all() as AttributeRow[];
  return rows.map((row) => ({
    ...row,
    isActive: row.isActive === 1,
    showInTable: row.showInTable === 1,
  }));
}

/** SQLite `ResponsiblePersonWriter` over the person, requisite, gender and value tables. */
export class SqliteResponsiblePersonWriter implements ResponsiblePersonWriter<Database> {
  public constructor(private readonly system: WriterSystem = defaultSystem) {}

  public listAttributes(transaction: Database): readonly PersonAttributeDto[] {
    return selectPersonAttributes(transaction);
  }

  public attributeNameTaken(
    transaction: Database,
    input: { readonly folded: string; readonly exceptId: string | null },
  ): boolean {
    return (
      transaction
        .prepare(
          'SELECT 1 FROM responsible_person_attributes WHERE name_folded = ? AND id IS NOT ?',
        )
        .get(input.folded, input.exceptId) !== undefined
    );
  }

  public insertAttribute(
    transaction: Database,
    input: { readonly attribute: { id: string; name: string; folded: string } },
  ): PersonAttributeDto {
    const { attribute } = input;
    const now = this.system.now();
    const sortOrder = (
      transaction
        .prepare(
          'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM responsible_person_attributes',
        )
        .get() as { next: number }
    ).next;
    transaction
      .prepare(
        `INSERT INTO responsible_person_attributes (id, name, name_folded, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(attribute.id, attribute.name, attribute.folded, sortOrder, now, now);
    return { id: attribute.id, name: attribute.name, sortOrder, isActive: true, showInTable: true };
  }

  public renameAttribute(
    transaction: Database,
    input: { readonly id: string; readonly name: string; readonly folded: string },
  ): void {
    transaction
      .prepare(
        'UPDATE responsible_person_attributes SET name = ?, name_folded = ?, updated_at = ? WHERE id = ?',
      )
      .run(input.name, input.folded, this.system.now(), input.id);
  }

  public deactivateAttribute(transaction: Database, input: { readonly id: string }): void {
    transaction
      .prepare(
        'UPDATE responsible_person_attributes SET is_active = 0, updated_at = ? WHERE id = ?',
      )
      .run(this.system.now(), input.id);
  }

  public attributeUsedByTemplate(transaction: Database, input: { readonly id: string }): boolean {
    return (
      transaction
        .prepare(
          'SELECT 1 FROM document_template_person_attribute_fields WHERE attribute_id = ? LIMIT 1',
        )
        .get(input.id) !== undefined
    );
  }

  public deleteAttribute(transaction: Database, input: { readonly id: string }): void {
    transaction
      .prepare('DELETE FROM responsible_person_attribute_values WHERE attribute_id = ?')
      .run(input.id);
    transaction
      .prepare('DELETE FROM responsible_person_attributes_hidden_in_table WHERE attribute_id = ?')
      .run(input.id);
    transaction.prepare('DELETE FROM responsible_person_attributes WHERE id = ?').run(input.id);
  }

  public setAttributeShownInTable(
    transaction: Database,
    input: { readonly id: string; readonly shown: boolean },
  ): void {
    transaction
      .prepare(
        input.shown
          ? 'DELETE FROM responsible_person_attributes_hidden_in_table WHERE attribute_id = ?'
          : 'INSERT OR IGNORE INTO responsible_person_attributes_hidden_in_table (attribute_id) VALUES (?)',
      )
      .run(input.id);
  }

  public activateAttribute(transaction: Database, input: { readonly id: string }): void {
    transaction
      .prepare(
        'UPDATE responsible_person_attributes SET is_active = 1, updated_at = ? WHERE id = ?',
      )
      .run(this.system.now(), input.id);
  }

  public insertPerson(
    transaction: Database,
    input: { readonly person: { id: string; name: string } },
  ): void {
    const now = this.system.now();
    transaction
      .prepare(
        'INSERT INTO responsible_people (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
      )
      .run(input.person.id, input.person.name, now, now);
  }

  public renamePerson(
    transaction: Database,
    input: { readonly id: string; readonly name: string },
  ): boolean {
    return (
      transaction
        .prepare('UPDATE responsible_people SET name = ?, updated_at = ? WHERE id = ?')
        .run(input.name, this.system.now(), input.id).changes > 0
    );
  }

  public savePersonGender(
    transaction: Database,
    input: { readonly personId: string; readonly gender: GrammaticalGender | null },
  ): void {
    const { personId, gender } = input;
    if (gender === null) {
      transaction
        .prepare('DELETE FROM responsible_person_genders WHERE person_id = ?')
        .run(personId);
      return;
    }
    transaction
      .prepare(
        `INSERT INTO responsible_person_genders (person_id, gender) VALUES (?, ?)
      ON CONFLICT(person_id) DO UPDATE SET gender = excluded.gender`,
      )
      .run(personId, gender);
  }

  public saveAttributeValues(
    transaction: Database,
    input: {
      readonly personId: string;
      readonly upserts: readonly { attributeId: string; value: string }[];
      readonly removals: readonly string[];
    },
  ): void {
    const { personId } = input;
    const upsert =
      transaction.prepare(`INSERT INTO responsible_person_attribute_values (person_id, attribute_id, value)
      VALUES (?, ?, ?) ON CONFLICT(person_id, attribute_id) DO UPDATE SET value = excluded.value`);
    for (const change of input.upserts) upsert.run(personId, change.attributeId, change.value);
    const remove = transaction.prepare(
      'DELETE FROM responsible_person_attribute_values WHERE person_id = ? AND attribute_id = ?',
    );
    for (const attributeId of input.removals) remove.run(personId, attributeId);
  }
}
