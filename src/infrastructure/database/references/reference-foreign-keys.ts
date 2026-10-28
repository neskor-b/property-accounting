import type { CatalogRecordKind, ReferenceKind } from '../../../shared/references/contract';

/** The table of each reference catalog. */
export const referenceTables: Readonly<Record<ReferenceKind, string>> = {
  LOCATION: 'locations',
  RESPONSIBLE_PERSON: 'responsible_people',
  STATUS: 'statuses',
  ACCOUNTING_BOOK: 'accounting_books',
  DOCUMENT_REGISTER: 'document_registers',
  INVENTORY_CATEGORY: 'inventory_categories',
  INVENTORY_SOURCE: 'inventory_sources',
};

/** The two configuration catalogs that are deleted like a reference but are not `ReferenceKind`s. */
export const configurationTables: Readonly<Record<'DOCUMENT_TYPE' | 'OPERATION_TYPE', string>> = {
  DOCUMENT_TYPE: 'document_types',
  OPERATION_TYPE: 'operation_types',
};

/** Table of every deletable catalog; `referenceTables` stays the table set of `ReferenceKind`. */
export const catalogTables: Readonly<Record<CatalogRecordKind, string>> = {
  ...referenceTables,
  ...configurationTables,
};

/** LINK — counted by the usage reader and blocks deletion; OWN — deleted with the record; DERIVED — rebuilt from operations. */
export type ReferenceForeignKey = {
  readonly table: string;
  readonly column: string;
  readonly role: 'LINK' | 'OWN' | 'DERIVED';
};

/**
 * Which columns point at each deletable catalog. Every foreign key to a catalog table is declared
 * here; an integration test compares the map with the schema, so a new table that references a
 * catalog cannot escape the usage check unnoticed.
 */
export const catalogForeignKeys: Readonly<
  Record<CatalogRecordKind, readonly ReferenceForeignKey[]>
> = {
  ACCOUNTING_BOOK: [{ table: 'inventory_items', column: 'book_id', role: 'LINK' }],
  INVENTORY_CATEGORY: [{ table: 'inventory_item_categories', column: 'category_id', role: 'LINK' }],
  INVENTORY_SOURCE: [{ table: 'inventory_item_sources', column: 'source_id', role: 'LINK' }],
  DOCUMENT_REGISTER: [{ table: 'documents', column: 'register_id', role: 'LINK' }],
  STATUS: [{ table: 'document_type_statuses', column: 'status_id', role: 'LINK' }],
  LOCATION: [
    { table: 'operations', column: 'source_location_id', role: 'LINK' },
    { table: 'operations', column: 'destination_location_id', role: 'LINK' },
    { table: 'location_person_assignments', column: 'location_id', role: 'LINK' },
    { table: 'balances', column: 'location_id', role: 'DERIVED' },
  ],
  RESPONSIBLE_PERSON: [
    { table: 'operations', column: 'source_person_id', role: 'LINK' },
    { table: 'operations', column: 'destination_person_id', role: 'LINK' },
    { table: 'location_person_assignments', column: 'person_id', role: 'LINK' },
    { table: 'balances', column: 'responsible_person_id', role: 'DERIVED' },
    { table: 'responsible_person_attribute_values', column: 'person_id', role: 'OWN' },
    { table: 'responsible_person_genders', column: 'person_id', role: 'OWN' },
  ],
  // `documents.document_type_id` is a composite key into `document_type_statuses`, so it is
  // counted by the usage reader's own query and is not a key of this table.
  DOCUMENT_TYPE: [
    { table: 'document_type_statuses', column: 'document_type_id', role: 'OWN' },
    { table: 'operation_type_document_types', column: 'document_type_id', role: 'LINK' },
    { table: 'operation_type_basis_group_types', column: 'document_type_id', role: 'LINK' },
  ],
  OPERATION_TYPE: [
    { table: 'operation_type_document_types', column: 'operation_type_id', role: 'OWN' },
    { table: 'operation_type_basis_groups', column: 'operation_type_id', role: 'OWN' },
    { table: 'operations', column: 'operation_type_id', role: 'LINK' },
    { table: 'document_template_role_sides', column: 'operation_type_id', role: 'LINK' },
    { table: 'document_template_field_sources', column: 'operation_type_id', role: 'LINK' },
  ],
};
