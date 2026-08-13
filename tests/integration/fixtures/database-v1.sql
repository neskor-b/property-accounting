CREATE TABLE app_metadata (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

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

INSERT INTO app_metadata (key, value) VALUES ('schema_version', '1');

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
) VALUES (
  'inventory-v1',
  '10004',
  'Стілець v1',
  'шт.',
  25000,
  '7',
  '12',
  1,
  '2026-08-01T10:20:30.000Z',
  '2026-08-02T11:21:31.000Z'
);

INSERT INTO locations (
  id,
  name,
  is_active,
  created_at,
  updated_at
) VALUES (
  'location-v1',
  'Склад v1',
  1,
  '2026-08-01T10:20:30.000Z',
  '2026-08-02T11:21:31.000Z'
);

INSERT INTO responsible_people (
  id,
  name,
  is_active,
  created_at,
  updated_at
) VALUES (
  'person-v1',
  'Відповідальна особа v1',
  1,
  '2026-08-01T10:20:30.000Z',
  '2026-08-02T11:21:31.000Z'
);

INSERT INTO operations (
  id,
  kind,
  state,
  operation_date,
  note,
  destination_location_id,
  destination_person_id,
  created_at,
  updated_at
) VALUES (
  'operation-v1',
  'RECEIPT',
  'POSTED',
  '2026-08-03',
  'Операція v1',
  'location-v1',
  'person-v1',
  '2026-08-03T09:00:00.000Z',
  '2026-08-03T09:00:01.000Z'
);

INSERT INTO operation_lines (
  id,
  operation_id,
  inventory_item_id,
  quantity,
  created_at
) VALUES (
  'line-v1',
  'operation-v1',
  'inventory-v1',
  3,
  '2026-08-03T09:00:00.000Z'
);

INSERT INTO balances (
  inventory_item_id,
  location_id,
  responsible_person_id,
  quantity,
  updated_at
) VALUES (
  'inventory-v1',
  'location-v1',
  'person-v1',
  3,
  '2026-08-03T09:00:01.000Z'
);
