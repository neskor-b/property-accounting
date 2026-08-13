import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const utcTimestampDefault = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

export const inventoryItems = sqliteTable(
  'inventory_items',
  {
    id: text('id').primaryKey(),
    inventoryNumber: text('inventory_number').notNull(),
    name: text('name').notNull(),
    unit: text('unit').notNull(),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    bookNumber: text('book_number'),
    sheet: text('sheet'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    uniqueIndex('inventory_number_unique').on(table.inventoryNumber),
    check(
      'inventory_unit_price_integer',
      sql`typeof(${table.unitPriceMinor}) = 'integer'`,
    ),
    check('inventory_unit_price_nonnegative', sql`${table.unitPriceMinor} >= 0`),
    check('inventory_is_active_boolean', sql`${table.isActive} IN (0, 1)`),
  ],
);

export const locations = sqliteTable(
  'locations',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    check('location_is_active_boolean', sql`${table.isActive} IN (0, 1)`),
  ],
);

export const responsiblePeople = sqliteTable(
  'responsible_people',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    check(
      'responsible_person_is_active_boolean',
      sql`${table.isActive} IN (0, 1)`,
    ),
  ],
);

export const documentTypes = sqliteTable(
  'document_types',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    check('document_type_is_active_boolean', sql`${table.isActive} IN (0, 1)`),
  ],
);

export const statuses = sqliteTable(
  'statuses',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    check('status_is_active_boolean', sql`${table.isActive} IN (0, 1)`),
  ],
);

export const documentTypeStatuses = sqliteTable(
  'document_type_statuses',
  {
    documentTypeId: text('document_type_id')
      .notNull()
      .references(() => documentTypes.id),
    statusId: text('status_id')
      .notNull()
      .references(() => statuses.id),
    sortOrder: integer('sort_order').notNull(),
    isFinal: integer('is_final', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    primaryKey({ columns: [table.documentTypeId, table.statusId] }),
    uniqueIndex('document_type_status_order_unique').on(
      table.documentTypeId,
      table.sortOrder,
    ),
    check('document_type_status_order_nonnegative', sql`${table.sortOrder} >= 0`),
    check('document_type_status_is_final_boolean', sql`${table.isFinal} IN (0, 1)`),
  ],
);

export const documents = sqliteTable(
  'documents',
  {
    id: text('id').primaryKey(),
    documentTypeId: text('document_type_id').notNull(),
    number: text('number').notNull(),
    documentDate: text('document_date').notNull(),
    statusId: text('status_id').notNull(),
    note: text('note'),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    foreignKey({
      columns: [table.documentTypeId, table.statusId],
      foreignColumns: [
        documentTypeStatuses.documentTypeId,
        documentTypeStatuses.statusId,
      ],
    }),
  ],
);

export const documentLinks = sqliteTable(
  'document_links',
  {
    sourceDocumentId: text('source_document_id')
      .notNull()
      .references(() => documents.id),
    targetDocumentId: text('target_document_id')
      .notNull()
      .references(() => documents.id),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    primaryKey({ columns: [table.sourceDocumentId, table.targetDocumentId] }),
    check(
      'document_link_distinct_documents',
      sql`${table.sourceDocumentId} <> ${table.targetDocumentId}`,
    ),
  ],
);

export const operationTypes = sqliteTable(
  'operation_types',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    primitive: text('primitive', {
      enum: ['INCOMING', 'TRANSFER', 'OUTGOING'],
    }).notNull(),
    basisDocumentRequired: integer('basis_document_required', {
      mode: 'boolean',
    })
      .notNull()
      .default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    uniqueIndex('operation_type_name_unique').on(table.name),
    check(
      'operation_type_primitive_valid',
      sql`${table.primitive} IN ('INCOMING', 'TRANSFER', 'OUTGOING')`,
    ),
    check(
      'operation_type_basis_document_required_boolean',
      sql`${table.basisDocumentRequired} IN (0, 1)`,
    ),
    check('operation_type_is_active_boolean', sql`${table.isActive} IN (0, 1)`),
  ],
);

export const operations = sqliteTable(
  'operations',
  {
    id: text('id').primaryKey(),
    operationTypeId: text('operation_type_id')
      .notNull()
      .references(() => operationTypes.id),
    state: text('state', { enum: ['DRAFT', 'POSTED'] }).notNull(),
    operationDate: text('operation_date').notNull(),
    documentId: text('document_id').references(() => documents.id),
    note: text('note'),
    sourceLocationId: text('source_location_id').references(() => locations.id),
    sourcePersonId: text('source_person_id').references(
      () => responsiblePeople.id,
    ),
    destinationLocationId: text('destination_location_id').references(
      () => locations.id,
    ),
    destinationPersonId: text('destination_person_id').references(
      () => responsiblePeople.id,
    ),
    postedAt: text('posted_at'),
    editedAt: text('edited_at'),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    check('operation_state_valid', sql`${table.state} IN ('DRAFT', 'POSTED')`),
  ],
);

export const operationLines = sqliteTable(
  'operation_lines',
  {
    id: text('id').primaryKey(),
    operationId: text('operation_id')
      .notNull()
      .references(() => operations.id, { onDelete: 'cascade' }),
    inventoryItemId: text('inventory_item_id')
      .notNull()
      .references(() => inventoryItems.id),
    quantityMilli: integer('quantity_milli').notNull(),
    createdAt: text('created_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    check(
      'operation_line_quantity_integer',
      sql`typeof(${table.quantityMilli}) = 'integer'`,
    ),
    check('operation_line_quantity_positive', sql`${table.quantityMilli} > 0`),
  ],
);

export const balances = sqliteTable(
  'balances',
  {
    inventoryItemId: text('inventory_item_id')
      .notNull()
      .references(() => inventoryItems.id),
    locationId: text('location_id')
      .notNull()
      .references(() => locations.id),
    responsiblePersonId: text('responsible_person_id').references(
      () => responsiblePeople.id,
    ),
    quantityMilli: integer('quantity_milli').notNull(),
    updatedAt: text('updated_at').notNull().default(utcTimestampDefault),
  },
  (table) => [
    check(
      'balance_quantity_integer',
      sql`typeof(${table.quantityMilli}) = 'integer'`,
    ),
    check('balance_quantity_nonnegative', sql`${table.quantityMilli} >= 0`),
    uniqueIndex('balance_named_holder_unique')
      .on(
        table.inventoryItemId,
        table.locationId,
        table.responsiblePersonId,
      )
      .where(sql`${table.responsiblePersonId} IS NOT NULL`),
    uniqueIndex('balance_unassigned_holder_unique')
      .on(table.inventoryItemId, table.locationId)
      .where(sql`${table.responsiblePersonId} IS NULL`),
  ],
);

export const appMetadata = sqliteTable('app_metadata', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const schema = {
  inventoryItems,
  locations,
  responsiblePeople,
  documentTypes,
  statuses,
  documentTypeStatuses,
  documents,
  documentLinks,
  operationTypes,
  operations,
  operationLines,
  balances,
  appMetadata,
};
