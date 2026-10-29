/**
 * Forward schema migrations. `schemaMigrations` lists one step per stamp, starting at
 * `OLDEST_MIGRATABLE_STAMP`; `migrateSchema` applies the steps a database still needs, each step
 * and its stamp bump in one transaction, and throws when a step fails (the database then keeps its
 * previous stamp and schema). An applied step is never edited: a schema change adds a step and
 * the same change to the baseline DDL in `create-schema.ts`.
 */
import type BetterSqlite3 from 'better-sqlite3';

export const STAMP_KEY = 'schema_stamp';

export const OLDEST_MIGRATABLE_STAMP = 5;

export type SchemaMigration = {
  /** The stamp this step upgrades from; it leaves the database at `from + 1`. */
  readonly from: number;
  readonly sql: string;
};

export const schemaMigrations: readonly SchemaMigration[] = [
  {
    from: 5,
    sql: `
      CREATE TABLE document_template_operation_quantity_fields (
        template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
        list_name TEXT NOT NULL,
        field_name TEXT NOT NULL,
        PRIMARY KEY (template_id, list_name, field_name)
      );
      CREATE TABLE document_template_role_sides (
        role_id TEXT NOT NULL REFERENCES document_template_roles(id) ON DELETE CASCADE,
        operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
        side TEXT NOT NULL CHECK (side IN ('SOURCE', 'DESTINATION')),
        PRIMARY KEY (role_id, operation_type_id)
      );
      CREATE TABLE document_template_field_sources (
        template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
        operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
        field_name TEXT NOT NULL,
        source TEXT NOT NULL CHECK (source IN ('SOURCE', 'DESTINATION', 'OPERATION_DATE', 'DOCUMENT_DATE')),
        PRIMARY KEY (template_id, operation_type_id, field_name)
      );
      CREATE TABLE generated_document_operations (
        generated_document_id TEXT PRIMARY KEY NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
        operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE
      );
      CREATE INDEX generated_document_operations_by_operation
        ON generated_document_operations(operation_id);
    `,
  },
  {
    from: 6,
    sql: `
      CREATE TABLE document_template_inventory_attribute_fields_old AS
        SELECT template_id, list_name, field_name, attribute
        FROM document_template_inventory_attribute_fields;
      DROP TABLE document_template_inventory_attribute_fields;
      CREATE TABLE document_template_inventory_attribute_fields (
        template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
        list_name TEXT NOT NULL,
        field_name TEXT NOT NULL,
        attribute TEXT NOT NULL CHECK (attribute IN ('CATEGORY', 'SERVICE_START', 'SERVICE_TERM')),
        PRIMARY KEY (template_id, list_name, field_name)
      );
      INSERT INTO document_template_inventory_attribute_fields
        SELECT template_id, list_name, field_name, attribute
        FROM document_template_inventory_attribute_fields_old;
      DROP TABLE document_template_inventory_attribute_fields_old;
    `,
  },
  {
    from: 7,
    sql: `
      CREATE TABLE inventory_sources (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE inventory_item_sources (
        inventory_item_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
        source_id TEXT NOT NULL REFERENCES inventory_sources(id)
      );

      CREATE INDEX inventory_item_sources_source_idx
        ON inventory_item_sources(source_id);
    `,
  },
  {
    from: 8,
    sql: `
      ALTER TABLE inventory_items RENAME COLUMN inventory_number TO nomenclature_number;
      DROP INDEX inventory_number_unique;
      CREATE UNIQUE INDEX nomenclature_number_unique
        ON inventory_items(nomenclature_number);

      CREATE TABLE document_template_field_kinds_old AS
        SELECT template_id, list_name, field_name, kind
        FROM document_template_field_kinds;
      DROP TABLE document_template_field_kinds;
      CREATE TABLE document_template_field_kinds (
        template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
        list_name TEXT NOT NULL,
        field_name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('DATE','RESPONSIBLE_PERSON','LOCATION','ACCOUNTING_BOOK','DOCUMENT_REGISTER','INVENTORY_NAME','INVENTORY_NOMENCLATURE_NUMBER','INVENTORY_UNIT','INVENTORY_PRICE')),
        PRIMARY KEY (template_id, list_name, field_name)
      );
      INSERT INTO document_template_field_kinds
        SELECT template_id, list_name, field_name,
          CASE kind WHEN 'INVENTORY_NUMBER' THEN 'INVENTORY_NOMENCLATURE_NUMBER' ELSE kind END
        FROM document_template_field_kinds_old;
      DROP TABLE document_template_field_kinds_old;
    `,
  },
  {
    from: 9,
    sql: `
      ALTER TABLE inventory_items ADD COLUMN inventory_number TEXT;
      CREATE UNIQUE INDEX inventory_number_unique
        ON inventory_items(inventory_number);

      CREATE TABLE document_template_field_kinds_old AS
        SELECT template_id, list_name, field_name, kind
        FROM document_template_field_kinds;
      DROP TABLE document_template_field_kinds;
      CREATE TABLE document_template_field_kinds (
        template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
        list_name TEXT NOT NULL,
        field_name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('DATE','RESPONSIBLE_PERSON','LOCATION','ACCOUNTING_BOOK','DOCUMENT_REGISTER','INVENTORY_NAME','INVENTORY_NOMENCLATURE_NUMBER','INVENTORY_NUMBER','INVENTORY_UNIT','INVENTORY_PRICE')),
        PRIMARY KEY (template_id, list_name, field_name)
      );
      INSERT INTO document_template_field_kinds
        SELECT template_id, list_name, field_name, kind
        FROM document_template_field_kinds_old;
      DROP TABLE document_template_field_kinds_old;
    `,
  },
  {
    from: 10,
    sql: `
      ALTER TABLE operation_type_document_types ADD COLUMN is_required INTEGER NOT NULL DEFAULT 0
        CONSTRAINT operation_type_document_type_required_boolean CHECK (is_required IN (0, 1));
      UPDATE operation_type_document_types SET is_required = 1
      WHERE operation_type_id IN (
        SELECT operation_types.id FROM operation_types
        WHERE operation_types.basis_document_required = 1
          AND (SELECT COUNT(*) FROM operation_type_document_types AS allowed
               WHERE allowed.operation_type_id = operation_types.id) = 1);
      ALTER TABLE operation_types DROP COLUMN basis_document_required;
    `,
  },
  {
    from: 11,
    sql: `
      CREATE TABLE operation_basis_documents (
        operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
        document_id TEXT NOT NULL REFERENCES documents(id),
        PRIMARY KEY (operation_id, document_id)
      );
      CREATE INDEX operation_basis_documents_document_idx ON operation_basis_documents(document_id);
      INSERT INTO operation_basis_documents (operation_id, document_id)
        SELECT id, document_id FROM operations WHERE document_id IS NOT NULL;
      ALTER TABLE operations DROP COLUMN document_id;
    `,
  },
  {
    from: 12,
    sql: `
      CREATE TABLE operation_type_basis_groups (
        operation_type_id TEXT NOT NULL REFERENCES operation_types(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        PRIMARY KEY (operation_type_id, id)
      );
      CREATE TABLE operation_type_basis_group_types (
        operation_type_id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        document_type_id TEXT NOT NULL REFERENCES document_types(id),
        PRIMARY KEY (operation_type_id, document_type_id),
        FOREIGN KEY (operation_type_id, group_id) REFERENCES operation_type_basis_groups(operation_type_id, id) ON DELETE CASCADE
      );
`,
  },
  {
    from: 13,
    sql: `
  CREATE TABLE document_template_computed_fields (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    computation_json TEXT NOT NULL CHECK (json_valid(computation_json)),
    PRIMARY KEY (template_id, list_name, field_name)
  );
`,
  },
];

/** Whether a stamp is within the chain: the oldest migratable one up to the current one. */
export function isSupportedSchemaStamp(stamp: number): boolean {
  return (
    Number.isInteger(stamp) &&
    stamp >= OLDEST_MIGRATABLE_STAMP &&
    stamp <= OLDEST_MIGRATABLE_STAMP + schemaMigrations.length
  );
}

/** The stored schema stamp, or `null` when the database has none (a database not yet created). */
export function readSchemaStamp(sqlite: BetterSqlite3.Database): number | null {
  const row = sqlite.prepare('SELECT value FROM app_metadata WHERE key = ?').get(STAMP_KEY) as
    { value: string } | undefined;
  return row ? Number(row.value) : null;
}

/**
 * Applies, in order, every step whose `from` equals the current stamp until none matches. The
 * database must already have a stamp. A failing step rolls back and rethrows.
 */
export function migrateSchema(
  sqlite: BetterSqlite3.Database,
  steps: readonly SchemaMigration[],
): void {
  for (;;) {
    const stamp = readSchemaStamp(sqlite);
    const step = steps.find((candidate) => candidate.from === stamp);
    if (step === undefined) return;
    sqlite.transaction(() => {
      sqlite.exec(step.sql);
      sqlite
        .prepare('UPDATE app_metadata SET value = ? WHERE key = ?')
        .run(String(step.from + 1), STAMP_KEY);
    })();
  }
}
