type InventoryForeignKey = {
  readonly table: string;
  readonly column: string;
} & (
  | { readonly role: 'BLOCK'; readonly code: 'OPERATION' | 'DOCUMENT' | 'BALANCE' }
  | { readonly role: 'OWNED' }
);

/**
 * Every incoming FK to inventory_items: BLOCK references are counted for the command, OWNED
 * attributes are removed with the card. Schema coverage tests reject unclassified new references.
 */
export const inventoryForeignKeys: readonly InventoryForeignKey[] = [
  { table: 'operation_lines', column: 'inventory_item_id', role: 'BLOCK', code: 'OPERATION' },
  {
    table: 'inventory_document_links',
    column: 'inventory_item_id',
    role: 'BLOCK',
    code: 'DOCUMENT',
  },
  { table: 'balances', column: 'inventory_item_id', role: 'BLOCK', code: 'BALANCE' },
  { table: 'inventory_item_categories', column: 'inventory_item_id', role: 'OWNED' },
  { table: 'inventory_item_sources', column: 'inventory_item_id', role: 'OWNED' },
];
