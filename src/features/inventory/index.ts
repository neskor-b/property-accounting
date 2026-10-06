export { createInventoryRoutes, inventoryNavigationItem } from './routes';
// The field that picks an inventory card is exported for the same reason `ReferenceSelect` and
// `BasisDocumentSelect` are (docs/rules/renderer.md §3a): the feature that owns inventory cards
// owns the one field that chooses one.
export { InventoryItemSelect } from './ui/InventoryItemSelect';
// Те саме для вибору багатьох карток одразу: форма генерації документа додає з них рядки списку.
export { InventoryItemsPicker } from './ui/InventoryItemsPicker';
// Видалення проведеної операції змінює залишки й історію карток її рядків.
export { invalidateAllInventory, invalidateInventory, invalidateInventoryCards } from './api/inventory-api';
// Майстер операції резолвить підпис і одиницю виміру обраного рядка тим самим легким
// зведенням, яким користується поле вибору майна — не повною карткою (див. architecture.md
// §5.1, «Доступний залишок — один запит на тримача»).
export { useInventorySummariesLoader, useInventorySummariesQuery } from './api/inventory-api';
// Дія майстра «Додати всі частки на зберіганні» бере всі картки тримача (спека часток §5.2).
export { useHolderInventoryLoader } from './api/inventory-api';
export { formatInventoryItemLabel } from './lib/formatInventoryItemLabel';
