import type { ReferenceKind } from '../../../shared/references/contract';

/**
 * Where each reference kind lives and which columns point at it. Every foreign key to a reference
 * table is declared here; an integration test compares the map with the schema, so a new table
 * that references a catalog cannot escape the usage check unnoticed.
 */
export const referenceTables: Readonly<Record<ReferenceKind, string>> = {
  LOCATION: 'locations',
  RESPONSIBLE_PERSON: 'responsible_people',
  STATUS: 'statuses',
  ACCOUNTING_BOOK: 'accounting_books',
  DOCUMENT_REGISTER: 'document_registers',
  INVENTORY_CATEGORY: 'inventory_categories',
  INVENTORY_SOURCE: 'inventory_sources',
};

/** LINK — counted by the usage reader and blocks deletion; OWN — deleted with the record; DERIVED — rebuilt from operations. */
export type ReferenceForeignKey = {
  readonly table: string;
  readonly column: string;
  readonly role: 'LINK' | 'OWN' | 'DERIVED';
};

export const referenceForeignKeys: Readonly<Record<ReferenceKind, readonly ReferenceForeignKey[]>> =
  {
    ACCOUNTING_BOOK: [{ table: 'inventory_items', column: 'book_id', role: 'LINK' }],
    INVENTORY_CATEGORY: [
      { table: 'inventory_item_categories', column: 'category_id', role: 'LINK' },
    ],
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
  };
