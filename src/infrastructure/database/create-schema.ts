import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { backfillTemplateRoles } from './backfill-template-roles';

export const SCHEMA_STAMP = 2;

const STAMP_KEY = 'schema_stamp';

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

/**
 * Зворотно сумісний доважок: категорія майна і запуск експлуатації живуть
 * в окремих таблицях, тож `inventory_items` не змінюється, а штамп лишається `2`.
 * Відсутність рядка означає «без категорії» і «на зберіганні».
 */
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

  CREATE TABLE IF NOT EXISTS inventory_item_service_starts (
    inventory_item_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    period_start_date TEXT NOT NULL,
    served_since_date TEXT NOT NULL
  );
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

/**
 * Зворотно сумісний доважок, як і `operationHistoryIndexes`: порожня таблиця
 * не змінює жодного наявного запиту, тому штамп схеми лишається `2`, а наявна
 * робоча база й раніше зроблені копії доганяють схему на відкритті.
 */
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
  CREATE TABLE IF NOT EXISTS document_template_field_kinds (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('DATE','RESPONSIBLE_PERSON','LOCATION','ACCOUNTING_BOOK','DOCUMENT_REGISTER','INVENTORY_NAME','INVENTORY_NUMBER','INVENTORY_UNIT','INVENTORY_PRICE')),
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
    attribute TEXT NOT NULL CHECK (attribute IN ('CATEGORY', 'SERVICE_TERM')),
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

const baseline = `
  CREATE TABLE IF NOT EXISTS app_metadata (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE inventory_items (
    id TEXT PRIMARY KEY NOT NULL,
    inventory_number TEXT NOT NULL,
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
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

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
        CHECK (primitive IN ('INCOMING', 'TRANSFER', 'OUTGOING')),
    basis_document_required INTEGER NOT NULL DEFAULT 0
      CONSTRAINT operation_type_basis_document_required_boolean
        CHECK (basis_document_required IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1
      CONSTRAINT operation_type_is_active_boolean CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX operation_type_name_unique ON operation_types(name);

  CREATE TABLE operation_type_document_types (
    operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
    document_type_id TEXT NOT NULL REFERENCES document_types(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (operation_type_id, document_type_id)
  );

  CREATE TABLE operations (
    id TEXT PRIMARY KEY NOT NULL,
    operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
    state TEXT NOT NULL CONSTRAINT operation_state_valid
      CHECK (state IN ('DRAFT', 'POSTED')),
    operation_date TEXT NOT NULL,
    document_id TEXT REFERENCES documents(id),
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

  CREATE TABLE operation_lines (
    id TEXT PRIMARY KEY NOT NULL,
    operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    quantity_milli INTEGER NOT NULL
      CONSTRAINT operation_line_quantity_integer
        CHECK (typeof(quantity_milli) = 'integer')
      CONSTRAINT operation_line_quantity_positive CHECK (quantity_milli > 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  ${operationHistoryIndexes}

  CREATE TABLE balances (
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    location_id TEXT NOT NULL REFERENCES locations(id),
    responsible_person_id TEXT REFERENCES responsible_people(id),
    quantity_milli INTEGER NOT NULL
      CONSTRAINT balance_quantity_integer
        CHECK (typeof(quantity_milli) = 'integer')
      CONSTRAINT balance_quantity_nonnegative CHECK (quantity_milli >= 0),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX balance_named_holder_unique
    ON balances(inventory_item_id, location_id, responsible_person_id)
    WHERE responsible_person_id IS NOT NULL;

  CREATE UNIQUE INDEX balance_unassigned_holder_unique
    ON balances(inventory_item_id, location_id)
    WHERE responsible_person_id IS NULL;

  ${inventoryDocumentLinkTables}
  ${inventoryAttributeTables}
  ${recordTagTables}
  ${responsiblePersonAttributeTables}
  ${documentTemplateTables}
`;

/**
 * A manual term stored by an earlier build means the same pair — "this period, since this date" —
 * so it becomes a service start unchanged. Once the old table is gone, reopening does nothing.
 */
function moveManualTermsToServiceStarts(sqlite: BetterSqlite3.Database): void {
  const hasOverrides = sqlite
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'inventory_item_service_overrides'")
    .get();
  if (!hasOverrides) {
    return;
  }
  sqlite.transaction(() => {
    sqlite.exec(`
      INSERT INTO inventory_item_service_starts (inventory_item_id, period_start_date, served_since_date)
        SELECT inventory_item_id, period_start_date, served_since_date
        FROM inventory_item_service_overrides
        WHERE true
        ON CONFLICT (inventory_item_id) DO NOTHING;
      DROP TABLE IF EXISTS inventory_item_service_overrides;
    `);
  })();
}

function readStamp(sqlite: BetterSqlite3.Database): number | null {
  const row = sqlite
    .prepare('SELECT value FROM app_metadata WHERE key = ?')
    .get(STAMP_KEY) as { value: string } | undefined;
  return row ? Number(row.value) : null;
}

/**
 * The application has not shipped, so there is no migration chain: the schema
 * is created once in its final shape. The stamp is a compatibility marker for
 * backups, not a version counter.
 */
export function createSchema(sqlite: BetterSqlite3.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  const stamp = readStamp(sqlite);
  if (stamp !== null && stamp !== SCHEMA_STAMP) {
    throw new Error(
      'База даних несумісна з цією версією застосунку. Створіть нову базу.',
    );
  }
  if (stamp === SCHEMA_STAMP) {
    // Backward-compatible additions only: indexes and empty tables. An older build
    // ignores them, so the stamp stays a compatibility marker rather than a version.
    sqlite.exec(`${operationHistoryIndexes}${inventoryDocumentLinkTables}${inventoryAttributeTables}${recordTagTables}${responsiblePersonAttributeTables}${documentTemplateTables}`);
    moveManualTermsToServiceStarts(sqlite);
    backfillTemplateRoles({ sqlite, createId: randomUUID, now: () => new Date().toISOString() });
    return;
  }

  sqlite.transaction(() => {
    sqlite.exec(baseline);
    sqlite
      .prepare('INSERT INTO app_metadata (key, value) VALUES (?, ?)')
      .run(STAMP_KEY, String(SCHEMA_STAMP));
  })();
}
