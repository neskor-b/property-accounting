import type BetterSqlite3 from 'better-sqlite3';

const SCHEMA_VERSION_KEY = 'schema_version';

const migrations = [
  {
    version: 1,
    sql: `
      CREATE TABLE inventory_items (
        id TEXT PRIMARY KEY NOT NULL,
        inventory_number TEXT NOT NULL,
        name TEXT NOT NULL,
        unit TEXT NOT NULL,
        unit_price_minor INTEGER NOT NULL
          CONSTRAINT inventory_unit_price_nonnegative CHECK (unit_price_minor >= 0),
        book_number TEXT,
        sheet TEXT,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE UNIQUE INDEX inventory_active_number_unique
      ON inventory_items(inventory_number)
      WHERE is_active = 1;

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
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE statuses (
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
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (document_type_id, status_id),
        UNIQUE (document_type_id, sort_order)
      );

      CREATE TABLE documents (
        id TEXT PRIMARY KEY NOT NULL,
        document_type_id TEXT NOT NULL,
        number TEXT NOT NULL,
        document_date TEXT NOT NULL,
        status_id TEXT NOT NULL,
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

      CREATE TABLE operations (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL CONSTRAINT operation_kind_valid
          CHECK (kind IN ('OPENING', 'RECEIPT', 'TRANSFER', 'WRITEOFF', 'DISPOSAL')),
        state TEXT NOT NULL CONSTRAINT operation_state_valid
          CHECK (state IN ('DRAFT', 'POSTED')),
        operation_date TEXT NOT NULL,
        document_id TEXT REFERENCES documents(id),
        note TEXT,
        source_location_id TEXT REFERENCES locations(id),
        source_person_id TEXT REFERENCES responsible_people(id),
        destination_location_id TEXT REFERENCES locations(id),
        destination_person_id TEXT REFERENCES responsible_people(id),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE operation_lines (
        id TEXT PRIMARY KEY NOT NULL,
        operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
        inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
        quantity INTEGER NOT NULL CONSTRAINT operation_line_quantity_positive
          CHECK (quantity > 0),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE balances (
        inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
        location_id TEXT NOT NULL REFERENCES locations(id),
        responsible_person_id TEXT REFERENCES responsible_people(id),
        quantity INTEGER NOT NULL CONSTRAINT balance_quantity_nonnegative
          CHECK (quantity >= 0),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE UNIQUE INDEX balance_named_holder_unique
      ON balances(inventory_item_id, location_id, responsible_person_id)
      WHERE responsible_person_id IS NOT NULL;

      CREATE UNIQUE INDEX balance_unassigned_holder_unique
      ON balances(inventory_item_id, location_id)
      WHERE responsible_person_id IS NULL;
    `,
  },
  {
    version: 2,
    sql: `
      ALTER TABLE inventory_items RENAME TO inventory_items_v1;
      ALTER TABLE operation_lines RENAME TO operation_lines_v1;
      ALTER TABLE balances RENAME TO balances_v1;

      CREATE TABLE inventory_items (
        id TEXT PRIMARY KEY NOT NULL,
        inventory_number TEXT NOT NULL,
        name TEXT NOT NULL,
        unit TEXT NOT NULL,
        unit_price_minor INTEGER NOT NULL
          CONSTRAINT inventory_unit_price_integer
            CHECK (typeof(unit_price_minor) = 'integer')
          CONSTRAINT inventory_unit_price_nonnegative CHECK (unit_price_minor >= 0),
        book_number TEXT,
        sheet TEXT,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE operation_lines (
        id TEXT PRIMARY KEY NOT NULL,
        operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
        inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
        quantity INTEGER NOT NULL
          CONSTRAINT operation_line_quantity_integer
            CHECK (typeof(quantity) = 'integer')
          CONSTRAINT operation_line_quantity_positive CHECK (quantity > 0),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE TABLE balances (
        inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
        location_id TEXT NOT NULL REFERENCES locations(id),
        responsible_person_id TEXT REFERENCES responsible_people(id),
        quantity INTEGER NOT NULL
          CONSTRAINT balance_quantity_integer CHECK (typeof(quantity) = 'integer')
          CONSTRAINT balance_quantity_nonnegative CHECK (quantity >= 0),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      INSERT INTO inventory_items (
        id,
        inventory_number,
        name,
        unit,
        unit_price_minor,
        book_number,
        sheet,
        is_active,
        created_at,
        updated_at
      )
      SELECT
        id,
        inventory_number,
        name,
        unit,
        unit_price_minor,
        book_number,
        sheet,
        is_active,
        created_at,
        updated_at
      FROM inventory_items_v1;

      INSERT INTO operation_lines (
        id,
        operation_id,
        inventory_item_id,
        quantity,
        created_at
      )
      SELECT
        id,
        operation_id,
        inventory_item_id,
        quantity,
        created_at
      FROM operation_lines_v1;

      INSERT INTO balances (
        inventory_item_id,
        location_id,
        responsible_person_id,
        quantity,
        updated_at
      )
      SELECT
        inventory_item_id,
        location_id,
        responsible_person_id,
        quantity,
        updated_at
      FROM balances_v1;

      DROP TABLE operation_lines_v1;
      DROP TABLE balances_v1;
      DROP TABLE inventory_items_v1;

      CREATE UNIQUE INDEX inventory_active_number_unique
      ON inventory_items(inventory_number)
      WHERE is_active = 1;

      CREATE UNIQUE INDEX balance_named_holder_unique
      ON balances(inventory_item_id, location_id, responsible_person_id)
      WHERE responsible_person_id IS NOT NULL;

      CREATE UNIQUE INDEX balance_unassigned_holder_unique
      ON balances(inventory_item_id, location_id)
      WHERE responsible_person_id IS NULL;

    `,
  },
  {
    version: 3,
    sql: `
      -- The first operation writer stored its technical UTC timestamp here.
      -- The date prefix is the only recoverable business-date fallback.
      UPDATE operations
      SET operation_date = substr(operation_date, 1, 10)
      WHERE length(operation_date) = 24
        AND operation_date GLOB
          '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z';
    `,
  },
  {
    version: 4,
    sql: `
      ALTER TABLE document_type_statuses
      ADD COLUMN is_final INTEGER NOT NULL DEFAULT 0
        CONSTRAINT document_type_status_is_final_boolean CHECK (is_final IN (0, 1));
    `,
  },
] as const;

const SUPPORTED_SCHEMA_VERSION = migrations[migrations.length - 1]?.version ?? 0;
const CANONICAL_SCHEMA_VERSION = /^(0|[1-9]\d*)$/u;

function readSchemaVersion(sqlite: BetterSqlite3.Database): number {
  const row = sqlite
    .prepare('SELECT value FROM app_metadata WHERE key = ?')
    .get(SCHEMA_VERSION_KEY) as { value: string } | undefined;

  if (row === undefined) {
    return 0;
  }

  if (!CANONICAL_SCHEMA_VERSION.test(row.value)) {
    throw new Error(`Invalid database schema version: ${row.value}`);
  }

  const version = Number(row.value);
  if (!Number.isSafeInteger(version)) {
    throw new Error(`Invalid database schema version: ${row.value}`);
  }
  if (version > SUPPORTED_SCHEMA_VERSION) {
    throw new Error(
      `Database schema version ${version} is newer than supported version ${SUPPORTED_SCHEMA_VERSION}`,
    );
  }
  return version;
}

function writeSchemaVersion(
  sqlite: BetterSqlite3.Database,
  version: number,
): void {
  sqlite
    .prepare(
      `INSERT INTO app_metadata (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(SCHEMA_VERSION_KEY, String(version));
}

export function migrateDatabase(sqlite: BetterSqlite3.Database): void {
  const foreignKeysWereEnabled =
    sqlite.pragma('foreign_keys', { simple: true }) === 1;

  if (foreignKeysWereEnabled) {
    sqlite.pragma('foreign_keys = OFF');
  }

  try {
    sqlite.transaction(() => {
      sqlite.exec(`
        CREATE TABLE IF NOT EXISTS app_metadata (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);

      let currentVersion = readSchemaVersion(sqlite);
      for (const migration of migrations) {
        if (migration.version <= currentVersion) {
          continue;
        }
        const finalStatusColumnAlreadyExists = migration.version === 4 &&
          (sqlite.pragma('table_info(document_type_statuses)') as { name: string }[])
            .some(({ name }) => name === 'is_final');
        if (!finalStatusColumnAlreadyExists) {
          sqlite.exec(migration.sql);
        }
        writeSchemaVersion(sqlite, migration.version);
        currentVersion = migration.version;
      }

      const foreignKeyViolations = sqlite.pragma(
        'foreign_key_check',
      ) as readonly unknown[];
      if (foreignKeyViolations.length > 0) {
        throw new Error('Database migration left broken foreign-key references');
      }
    })();
  } finally {
    if (foreignKeysWereEnabled) {
      sqlite.pragma('foreign_keys = ON');
    }
  }
}
