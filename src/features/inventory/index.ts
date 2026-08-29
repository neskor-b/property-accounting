export { createInventoryRoutes, inventoryNavigationItem } from './routes';
// The field that picks an inventory card is exported for the same reason `ReferenceSelect` and
// `BasisDocumentSelect` are (docs/rules/renderer.md §3a): the feature that owns inventory cards
// owns the one field that chooses one.
export { InventoryItemSelect } from './ui/InventoryItemSelect';
// Видалення проведеної операції змінює залишки й історію карток її рядків.
export { invalidateInventory } from './api/inventory-api';
