import type BetterSqlite3 from 'better-sqlite3';
import {
  isSupportedSchemaStamp,
  migrateSchema,
  readSchemaStamp,
  schemaMigrations,
  STAMP_KEY,
} from './schema-migrations';
import { seedBuiltInExampleTemplate } from './document-templates/seed-built-in-example-template';

export const SCHEMA_STAMP = 14;

const inventoryDocumentLinkTables = `
  CREATE TABLE IF NOT EXISTS inventory_document_links (
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (inventory_item_id, document_id)
  );
  CREATE INDEX IF NOT EXISTS inventory_document_links_document_idx
    ON inventory_document_links(document_id);
`;

/** Category and source are separate card attributes; a missing row means "no category" / "no source". */
const inventoryAttributeTables = `
  CREATE TABLE IF NOT EXISTS inventory_categories (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS inventory_item_categories (
    inventory_item_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES inventory_categories(id)
  );

  CREATE INDEX IF NOT EXISTS inventory_item_categories_category_idx
    ON inventory_item_categories(category_id);

  CREATE TABLE IF NOT EXISTS inventory_sources (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS inventory_item_sources (
    inventory_item_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    source_id TEXT NOT NULL REFERENCES inventory_sources(id)
  );

  CREATE INDEX IF NOT EXISTS inventory_item_sources_source_idx
    ON inventory_item_sources(source_id);
`;

const operationHistoryIndexes = `
  CREATE INDEX IF NOT EXISTS operations_posted_order_idx
    ON operations(posted_at, id)
    WHERE state = 'POSTED';

  CREATE INDEX IF NOT EXISTS operation_lines_operation_order_idx
    ON operation_lines(operation_id, created_at, id);

  CREATE INDEX IF NOT EXISTS operation_lines_inventory_operation_idx
    ON operation_lines(inventory_item_id, operation_id, quantity_milli);
`;

const recordTagTables = `
  CREATE TABLE IF NOT EXISTS document_tags (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    label_folded TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    PRIMARY KEY (document_id, sort_order),
    UNIQUE (document_id, label_folded)
  );

  CREATE TABLE IF NOT EXISTS operation_tags (
    operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    label_folded TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    PRIMARY KEY (operation_id, sort_order),
    UNIQUE (operation_id, label_folded)
  );
`;

/** Empty, backward-compatible tables can be added to databases with the current stamp. */
const responsiblePersonAttributeTables = `
  CREATE TABLE IF NOT EXISTS responsible_person_attributes (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    name_folded TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  -- A row hides the attribute's column in the people table; no row — shown. Kept apart from the
  -- attributes table because adding a column to an existing table is not a compatible addition.
  CREATE TABLE IF NOT EXISTS responsible_person_attributes_hidden_in_table (
    attribute_id TEXT PRIMARY KEY NOT NULL REFERENCES responsible_person_attributes(id)
  );

  -- Absence of a row means "detect automatically".
  CREATE TABLE IF NOT EXISTS responsible_person_genders (
    person_id TEXT PRIMARY KEY NOT NULL REFERENCES responsible_people(id),
    gender TEXT NOT NULL CHECK (gender IN ('MASCULINE','FEMININE'))
  );

  CREATE TABLE IF NOT EXISTS responsible_person_attribute_values (
    person_id TEXT NOT NULL REFERENCES responsible_people(id),
    attribute_id TEXT NOT NULL REFERENCES responsible_person_attributes(id),
    value TEXT NOT NULL CHECK (length(value) > 0),
    PRIMARY KEY (person_id, attribute_id)
  );
`;

/**
 * Pinning a person to a place is a selection hint, not part of the balance key (decision 56).
 */
const locationPersonAssignmentTables = `
  CREATE TABLE IF NOT EXISTS location_person_assignments (
    location_id TEXT NOT NULL REFERENCES locations(id),
    person_id TEXT NOT NULL REFERENCES responsible_people(id),
    PRIMARY KEY (location_id, person_id)
  );
  CREATE INDEX IF NOT EXISTS location_person_assignments_person_idx
    ON location_person_assignments(person_id);
`;

const documentTemplateTables = `
  CREATE TABLE IF NOT EXISTS document_templates (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    source_file_name TEXT NOT NULL,
    source_bytes BLOB NOT NULL,
    source_sha256 TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS generated_documents (
    id TEXT PRIMARY KEY NOT NULL,
    template_id TEXT REFERENCES document_templates(id) ON DELETE SET NULL,
    template_name TEXT NOT NULL,
    document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_bytes BLOB NOT NULL,
    input_values TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS generated_documents_by_template ON generated_documents(template_id);
  CREATE INDEX IF NOT EXISTS generated_documents_by_document ON generated_documents(document_id);

  -- list_name = '' addresses a field outside any list.
  CREATE TABLE IF NOT EXISTS document_template_computed_fields (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    computation_json TEXT NOT NULL CHECK (json_valid(computation_json)),
    PRIMARY KEY (template_id, list_name, field_name)
  );

  CREATE TABLE IF NOT EXISTS document_template_field_kinds (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('DATE','RESPONSIBLE_PERSON','LOCATION','ACCOUNTING_BOOK','DOCUMENT_REGISTER','INVENTORY_NAME','INVENTORY_NOMENCLATURE_NUMBER','INVENTORY_NUMBER','INVENTORY_UNIT','INVENTORY_PRICE')),
    PRIMARY KEY (template_id, list_name, field_name)
  );

  -- A field bound to a person attribute; mutually exclusive with document_template_field_kinds.
  -- The attribute may later be deactivated: the binding stays.
  CREATE TABLE IF NOT EXISTS document_template_person_attribute_fields (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    attribute_id TEXT NOT NULL REFERENCES responsible_person_attributes(id),
    PRIMARY KEY (template_id, list_name, field_name)
  );

  -- A field bound to an inventory card attribute that has no place in the field-kind CHECK above:
  -- changing a CHECK is not a compatible addition, so these kinds live in a table of their own.
  -- Mutually exclusive with document_template_field_kinds and the person attribute table.
  CREATE TABLE IF NOT EXISTS document_template_inventory_attribute_fields (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    attribute TEXT NOT NULL CHECK (attribute IN ('CATEGORY', 'SERVICE_START', 'SERVICE_TERM')),
    PRIMARY KEY (template_id, list_name, field_name)
  );

  -- list_name = '' addresses a field outside any list. NOMINATIVE is the absence of a row.
  CREATE TABLE IF NOT EXISTS document_template_field_cases (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    grammatical_case TEXT NOT NULL CHECK (grammatical_case IN ('GENITIVE','DATIVE','ACCUSATIVE','ABLATIVE','LOCATIVE','VOCATIVE')),
    PRIMARY KEY (template_id, list_name, field_name)
  );

  -- list_name = '' is the scope outside any list. name_folded is name.toLocaleLowerCase('uk-UA'): NOCASE does not fold Cyrillic.
  CREATE TABLE IF NOT EXISTS document_template_roles (
    id TEXT PRIMARY KEY NOT NULL,
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    name TEXT NOT NULL,
    name_folded TEXT NOT NULL,
    -- Always PERSON: inventory roles were dropped, and a database opened by the build that had them
    -- keeps the wider check; the column stays so that database still accepts new roles.
    kind TEXT NOT NULL CHECK (kind = 'PERSON'),
    created_at TEXT NOT NULL,
    UNIQUE (template_id, list_name, name_folded)
  );

  CREATE TABLE IF NOT EXISTS document_template_field_roles (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    role_id TEXT NOT NULL REFERENCES document_template_roles(id) ON DELETE CASCADE,
    PRIMARY KEY (template_id, list_name, field_name)
  );
`;

/** Canonical accounting tables for fresh databases and the controlled schema-4 candidate transition. */
export const serviceDateAccountingSchema = `
  CREATE TABLE operation_lines (
    id TEXT PRIMARY KEY NOT NULL,
    operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    -- Historical provenance retained only for converted journal lines.
    service_operation_id TEXT REFERENCES operations(id),
    served_since TEXT,
    quantity_milli INTEGER NOT NULL
      CONSTRAINT operation_line_quantity_integer
        CHECK (typeof(quantity_milli) = 'integer')
      CONSTRAINT operation_line_quantity_positive CHECK (quantity_milli > 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  ${operationHistoryIndexes}

  CREATE INDEX operation_lines_service_operation_idx
    ON operation_lines(service_operation_id)
    WHERE service_operation_id IS NOT NULL;

  CREATE TABLE operation_line_service_origins (
    original_line_id TEXT PRIMARY KEY NOT NULL,
    operation_line_id TEXT NOT NULL REFERENCES operation_lines(id) ON DELETE CASCADE,
    service_operation_id TEXT REFERENCES operations(id),
    quantity_milli INTEGER NOT NULL
      CHECK (typeof(quantity_milli) = 'integer' AND quantity_milli > 0),
    created_at TEXT NOT NULL
  );
  CREATE INDEX operation_line_service_origins_service_idx
    ON operation_line_service_origins(service_operation_id);

  CREATE TABLE balances (
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    location_id TEXT NOT NULL REFERENCES locations(id),
    responsible_person_id TEXT REFERENCES responsible_people(id),
    served_since TEXT,
    quantity_milli INTEGER NOT NULL
      CONSTRAINT balance_quantity_integer
        CHECK (typeof(quantity_milli) = 'integer')
      CONSTRAINT balance_quantity_nonnegative CHECK (quantity_milli >= 0),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX balance_share_unique ON balances(
    inventory_item_id,
    location_id,
    COALESCE(responsible_person_id, ''),
    COALESCE(served_since, '')
  );

`;

/**
 * Template autofill from an operation: which quantity fields come from the operation, which side
 * of an operation type a role takes, where a field's value comes from, and which operation a
 * generated document was made from.
 */
const operationAutofillTables = `
  CREATE TABLE IF NOT EXISTS document_template_operation_quantity_fields (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    PRIMARY KEY (template_id, list_name, field_name)
  );
  CREATE TABLE IF NOT EXISTS document_template_role_sides (
    role_id TEXT NOT NULL REFERENCES document_template_roles(id) ON DELETE CASCADE,
    operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
    side TEXT NOT NULL CHECK (side IN ('SOURCE', 'DESTINATION')),
    PRIMARY KEY (role_id, operation_type_id)
  );
  CREATE TABLE IF NOT EXISTS document_template_field_sources (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
    field_name TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('SOURCE', 'DESTINATION', 'OPERATION_DATE', 'DOCUMENT_DATE')),
    PRIMARY KEY (template_id, operation_type_id, field_name)
  );
  CREATE TABLE IF NOT EXISTS generated_document_operations (
    generated_document_id TEXT PRIMARY KEY NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
    operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS generated_document_operations_by_operation
    ON generated_document_operations(operation_id);
`;

/** Complete canonical schema, also used to validate isolated transition candidates without opening a transaction. */
export const baselineSchema = `
  CREATE TABLE IF NOT EXISTS app_metadata (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  -- The last column is spelled the way ALTER TABLE ADD COLUMN stores it, so the baseline and the
  -- migrated schema stay textually identical.
  CREATE TABLE inventory_items (
    id TEXT PRIMARY KEY NOT NULL,
    nomenclature_number TEXT NOT NULL,
    name TEXT NOT NULL,
    unit TEXT NOT NULL,
    unit_price_minor INTEGER NOT NULL
      CONSTRAINT inventory_unit_price_integer
        CHECK (typeof(unit_price_minor) = 'integer')
      CONSTRAINT inventory_unit_price_nonnegative CHECK (unit_price_minor >= 0),
    book_id TEXT REFERENCES accounting_books(id),
    sheet TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) , inventory_number TEXT);

  CREATE UNIQUE INDEX nomenclature_number_unique
    ON inventory_items(nomenclature_number);

  CREATE UNIQUE INDEX inventory_number_unique
    ON inventory_items(inventory_number);

  CREATE TABLE locations (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE responsible_people (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE document_types (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    causes_movement INTEGER NOT NULL DEFAULT 1
      CONSTRAINT document_type_causes_movement_boolean
        CHECK (causes_movement IN (0, 1)),
    requires_number INTEGER NOT NULL DEFAULT 1
      CONSTRAINT document_type_requires_number_boolean
        CHECK (requires_number IN (0, 1)),
    requires_document_date INTEGER NOT NULL DEFAULT 1
      CONSTRAINT document_type_requires_document_date_boolean
        CHECK (requires_document_date IN (0, 1)),
    requires_register INTEGER NOT NULL DEFAULT 0
      CONSTRAINT document_type_requires_register_boolean
        CHECK (requires_register IN (0, 1)),
    requires_register_entry_number INTEGER NOT NULL DEFAULT 0
      CONSTRAINT document_type_requires_register_entry_boolean
        CHECK (requires_register_entry_number IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX document_type_name_unique ON document_types(name);

  CREATE TABLE statuses (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE accounting_books (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE document_registers (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE document_type_statuses (
    document_type_id TEXT NOT NULL REFERENCES document_types(id),
    status_id TEXT NOT NULL REFERENCES statuses(id),
    sort_order INTEGER NOT NULL
      CONSTRAINT document_type_status_order_nonnegative CHECK (sort_order >= 0),
    is_final INTEGER NOT NULL DEFAULT 0
      CONSTRAINT document_type_status_is_final_boolean CHECK (is_final IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (document_type_id, status_id),
    UNIQUE (document_type_id, sort_order)
  );

  CREATE TABLE documents (
    id TEXT PRIMARY KEY NOT NULL,
    document_type_id TEXT NOT NULL,
    number TEXT,
    document_date TEXT,
    status_id TEXT NOT NULL,
    register_id TEXT REFERENCES document_registers(id),
    register_entry_number TEXT,
    registered_on TEXT,
    is_signed INTEGER NOT NULL DEFAULT 0
      CONSTRAINT document_is_signed_boolean CHECK (is_signed IN (0, 1)),
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (document_type_id, status_id)
      REFERENCES document_type_statuses(document_type_id, status_id)
  );

  CREATE TABLE document_links (
    source_document_id TEXT NOT NULL REFERENCES documents(id),
    target_document_id TEXT NOT NULL REFERENCES documents(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (source_document_id, target_document_id),
    CONSTRAINT document_link_distinct_documents
      CHECK (source_document_id <> target_document_id)
  );

  CREATE TABLE operation_types (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    primitive TEXT NOT NULL
      CONSTRAINT operation_type_primitive_valid
        CHECK (primitive IN ('INCOMING', 'TRANSFER', 'OUTGOING', 'COMMISSION', 'DECOMMISSION')),
    is_active INTEGER NOT NULL DEFAULT 1
      CONSTRAINT operation_type_is_active_boolean CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX operation_type_name_unique ON operation_types(name);

  CREATE TABLE operation_type_document_types (
    operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
    document_type_id TEXT NOT NULL REFERENCES document_types(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), is_required INTEGER NOT NULL DEFAULT 0
        CONSTRAINT operation_type_document_type_required_boolean CHECK (is_required IN (0, 1)),
    PRIMARY KEY (operation_type_id, document_type_id)
  );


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

  CREATE TABLE operations (
    id TEXT PRIMARY KEY NOT NULL,
    operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
    state TEXT NOT NULL CONSTRAINT operation_state_valid
      CHECK (state IN ('DRAFT', 'POSTED')),
    operation_date TEXT NOT NULL,
    note TEXT,
    source_location_id TEXT REFERENCES locations(id),
    source_person_id TEXT REFERENCES responsible_people(id),
    destination_location_id TEXT REFERENCES locations(id),
    destination_person_id TEXT REFERENCES responsible_people(id),
    posted_at TEXT,
    edited_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TRIGGER operation_posted_at_insert_valid
  BEFORE INSERT ON operations
  WHEN (NEW.state = 'POSTED' AND NEW.posted_at IS NULL)
    OR (NEW.state = 'DRAFT' AND NEW.posted_at IS NOT NULL)
  BEGIN
    SELECT RAISE(ABORT, 'operation posted_at must match state');
  END;

  CREATE TRIGGER operation_posted_at_update_valid
  BEFORE UPDATE OF state, posted_at ON operations
  WHEN (NEW.state = 'POSTED' AND NEW.posted_at IS NULL)
    OR (NEW.state = 'DRAFT' AND NEW.posted_at IS NOT NULL)
  BEGIN
    SELECT RAISE(ABORT, 'operation posted_at must match state');
  END;

  CREATE TABLE operation_basis_documents (
    operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id),
    PRIMARY KEY (operation_id, document_id)
  );

  CREATE INDEX operation_basis_documents_document_idx ON operation_basis_documents(document_id);

  ${serviceDateAccountingSchema}

  ${inventoryDocumentLinkTables}
  ${inventoryAttributeTables}
  ${recordTagTables}
  ${responsiblePersonAttributeTables}
  ${documentTemplateTables}
  ${locationPersonAssignmentTables}
  ${operationAutofillTables}
`;

/**
 * Creates the schema on a new database, and migrates a database whose stamp lies between
 * `OLDEST_MIGRATABLE_STAMP` and the current one (`schema-migrations.ts`). Any other stamp is
 * refused with an error. A database that already has the current stamp is left untouched.
 */
export function createSchema(sqlite: BetterSqlite3.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  const stamp = readSchemaStamp(sqlite);
  if (stamp === SCHEMA_STAMP) {
    return;
  }
  if (stamp !== null) {
    if (!isSupportedSchemaStamp(stamp)) {
      throw new Error('База даних несумісна з цією версією застосунку. Створіть нову базу.');
    }
    migrateSchema(sqlite, schemaMigrations);
    return;
  }

  sqlite.transaction(() => {
    sqlite.exec(baselineSchema);
    seedBuiltInExampleTemplate(sqlite);
    sqlite
      .prepare('INSERT INTO app_metadata (key, value) VALUES (?, ?)')
      .run(STAMP_KEY, String(SCHEMA_STAMP));
  })();
}
