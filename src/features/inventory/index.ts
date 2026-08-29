export { createInventoryRoutes, inventoryNavigationItem } from './routes';
// The field that picks an inventory card is exported for the same reason `ReferenceSelect` and
// `BasisDocumentSelect` are (docs/rules/renderer.md §3a): the feature that owns inventory cards
// owns the one field that chooses one.
export { InventoryItemSelect } from './ui/InventoryItemSelect';
// Видалення проведеної операції змінює залишки й історію карток її рядків.
export { invalidateInventory } from './api/inventory-api';
// The operation wizard resolves a chosen line's friendly "number — name" label and unit for its
// consequence preview and its own InventoryItemSelect's fallback label (Task 8) — the same query
// its own card screen already uses, not a second read path.
export { useInventoryCardQuery } from './api/inventory-api';
