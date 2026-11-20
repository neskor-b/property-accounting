import type {
  AggregateDescriptor,
  OwnerLink,
  ReferenceDescriptor,
} from '../../../domain/data-merge/merge-model';

/**
 * Describes every table of the schema to the backup merge: which tables are
 * aggregate roots, which rows each root owns, which unique keys can collide
 * and which columns point at other aggregates. The engine is generic; this
 * file is the only place that knows table names. A table that is neither
 * registered nor excluded fails `tests/integration/data-merge-registry.test.ts`,
 * so a new table cannot bypass the merge silently.
 *
 * A foreign key into a table of the same aggregate (a child pointing at a
 * sibling) needs no entry: the aggregate is always written as a whole.
 */
export type MergeRegistry = {
  readonly aggregates: readonly AggregateDescriptor[];
  /** Table name → why it takes no part in the merge. */
  readonly excludedTables: Readonly<Record<string, string>>;
};

/** A child row owned through one column that holds the owner's `id`. */
function owned(table: string, ownerTable: string, column: string): OwnerLink {
  return { table, childColumns: [column], ownerTable, ownerColumns: ['id'] };
}

function reference(table: string, column: string, targetRoot: string): ReferenceDescriptor {
  return { table, column, targetRoot };
}

export const mergeRegistry: MergeRegistry = {
  aggregates: [
    // Reference books and configuration
    {
      root: 'locations',
      children: [owned('location_person_assignments', 'locations', 'location_id')],
      uniqueKeys: [],
      references: [reference('location_person_assignments', 'person_id', 'responsible_people')],
    },
    {
      root: 'responsible_people',
      children: [
        owned('responsible_person_genders', 'responsible_people', 'person_id'),
        owned('responsible_person_attribute_values', 'responsible_people', 'person_id'),
      ],
      uniqueKeys: [],
      references: [
        reference(
          'responsible_person_attribute_values',
          'attribute_id',
          'responsible_person_attributes',
        ),
      ],
    },
    {
      root: 'responsible_person_attributes',
      children: [
        owned(
          'responsible_person_attributes_hidden_in_table',
          'responsible_person_attributes',
          'attribute_id',
        ),
      ],
      uniqueKeys: [{ name: 'name_folded', columns: ['name_folded'] }],
      references: [],
    },
    { root: 'accounting_books', children: [], uniqueKeys: [], references: [] },
    { root: 'document_registers', children: [], uniqueKeys: [], references: [] },
    { root: 'statuses', children: [], uniqueKeys: [], references: [] },
    { root: 'inventory_categories', children: [], uniqueKeys: [], references: [] },
    { root: 'inventory_sources', children: [], uniqueKeys: [], references: [] },
    {
      root: 'document_types',
      children: [owned('document_type_statuses', 'document_types', 'document_type_id')],
      uniqueKeys: [{ name: 'name', columns: ['name'] }],
      references: [reference('document_type_statuses', 'status_id', 'statuses')],
    },
    {
      root: 'operation_types',
      children: [
        owned('operation_type_document_types', 'operation_types', 'operation_type_id'),
        owned('operation_type_basis_groups', 'operation_types', 'operation_type_id'),
        {
          table: 'operation_type_basis_group_types',
          childColumns: ['operation_type_id', 'group_id'],
          ownerTable: 'operation_type_basis_groups',
          ownerColumns: ['operation_type_id', 'id'],
        },
      ],
      uniqueKeys: [{ name: 'name', columns: ['name'] }],
      references: [
        reference('operation_type_document_types', 'document_type_id', 'document_types'),
        reference('operation_type_basis_group_types', 'document_type_id', 'document_types'),
      ],
    },
    {
      root: 'document_templates',
      children: [
        owned('document_template_computed_fields', 'document_templates', 'template_id'),
        owned('document_template_field_kinds', 'document_templates', 'template_id'),
        owned('document_template_person_attribute_fields', 'document_templates', 'template_id'),
        owned('document_template_inventory_attribute_fields', 'document_templates', 'template_id'),
        owned('document_template_field_cases', 'document_templates', 'template_id'),
        owned('document_template_operation_quantity_fields', 'document_templates', 'template_id'),
        owned('document_template_roles', 'document_templates', 'template_id'),
        owned('document_template_field_roles', 'document_templates', 'template_id'),
        owned('document_template_role_sides', 'document_template_roles', 'role_id'),
        owned('document_template_field_sources', 'document_templates', 'template_id'),
      ],
      uniqueKeys: [],
      references: [
        reference(
          'document_template_person_attribute_fields',
          'attribute_id',
          'responsible_person_attributes',
        ),
        reference('document_template_role_sides', 'operation_type_id', 'operation_types'),
        reference('document_template_field_sources', 'operation_type_id', 'operation_types'),
      ],
    },

    // Accounting records
    {
      root: 'inventory_items',
      children: [
        owned('inventory_item_categories', 'inventory_items', 'inventory_item_id'),
        owned('inventory_item_sources', 'inventory_items', 'inventory_item_id'),
        owned('inventory_document_links', 'inventory_items', 'inventory_item_id'),
      ],
      uniqueKeys: [
        { name: 'nomenclature_number', columns: ['nomenclature_number'] },
        { name: 'inventory_number', columns: ['inventory_number'] },
      ],
      references: [
        reference('inventory_items', 'book_id', 'accounting_books'),
        reference('inventory_item_categories', 'category_id', 'inventory_categories'),
        reference('inventory_item_sources', 'source_id', 'inventory_sources'),
        reference('inventory_document_links', 'document_id', 'documents'),
      ],
    },
    {
      root: 'documents',
      children: [
        owned('document_links', 'documents', 'source_document_id'),
        owned('document_tags', 'documents', 'document_id'),
      ],
      uniqueKeys: [],
      references: [
        reference('documents', 'register_id', 'document_registers'),
        reference('documents', 'document_type_id', 'document_types'),
        reference('documents', 'status_id', 'statuses'),
        reference('document_links', 'target_document_id', 'documents'),
      ],
    },
    {
      root: 'operations',
      children: [
        owned('operation_lines', 'operations', 'operation_id'),
        owned('operation_line_service_origins', 'operation_lines', 'operation_line_id'),
        owned('operation_basis_documents', 'operations', 'operation_id'),
        owned('operation_tags', 'operations', 'operation_id'),
      ],
      uniqueKeys: [],
      references: [
        reference('operations', 'operation_type_id', 'operation_types'),
        reference('operations', 'source_location_id', 'locations'),
        reference('operations', 'source_person_id', 'responsible_people'),
        reference('operations', 'destination_location_id', 'locations'),
        reference('operations', 'destination_person_id', 'responsible_people'),
        reference('operation_lines', 'inventory_item_id', 'inventory_items'),
        reference('operation_lines', 'service_operation_id', 'operations'),
        reference('operation_line_service_origins', 'service_operation_id', 'operations'),
        reference('operation_basis_documents', 'document_id', 'documents'),
      ],
    },
    {
      root: 'generated_documents',
      children: [
        owned('generated_document_operations', 'generated_documents', 'generated_document_id'),
      ],
      uniqueKeys: [],
      references: [
        reference('generated_documents', 'template_id', 'document_templates'),
        reference('generated_documents', 'document_id', 'documents'),
        reference('generated_document_operations', 'operation_id', 'operations'),
      ],
    },
  ],
  excludedTables: {
    balances: 'Derived projection of the journal; rebuilt after the merge, never merged.',
    app_metadata: 'Service data of this installation (schema stamp, markers); not business data.',
  },
};
