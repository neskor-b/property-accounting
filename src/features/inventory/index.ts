export { createInventoryRoutes, inventoryNavigationItem } from './routes';
// The one field that picks an inventory card. See architecture.md,
// «`InventoryItemSelect` — поле майна у фічі майна».
export { InventoryItemSelect } from './ui/InventoryItemSelect';
// The same for picking many cards at once: the document generation form adds list rows from them.
export { InventoryItemsPicker } from './ui/InventoryItemsPicker';
// Deleting a posted operation changes the balances and the history of the cards of its lines.
export {
  invalidateAllInventory,
  invalidateInventory,
  invalidateInventoryCards,
} from './api/inventory-api';
// The operation wizard resolves the label and unit of the chosen line with the same light
// summary that the property picker uses, not with the full card (see architecture.md
// §5.1, «Доступний залишок — один запит на тримача»).
export { useInventorySummariesLoader, useInventorySummariesQuery } from './api/inventory-api';
// The wizard's share field reads the holder's cards page by page; its «Додати все майно…» action
// reads all of them (spec §8.3).
export { useHolderInventoryLoader, useMatchingInventoryLoader } from './api/inventory-api';
export { formatInventoryItemLabel } from './lib/formatInventoryItemLabel';
// The one field that picks a share of a card: the operation wizard adapts it to its mechanism,
// document templates use it to choose any share, with the pieces the wizard's own entries draw.
export {
  CardOptionContent,
  InventoryShareSelect,
  SelectedShareContent,
  selectedShareContent,
  selectedShareLabel,
  ShareOptionContent,
  useInventoryShareSource,
} from './ui/InventoryShareSelect';
export { formatShareOption, formatShareState } from './lib/format-share';
export {
  inventoryShareChoiceKey,
  parseInventoryShareChoiceKey,
  type InventoryShareChoice,
} from './model/inventory-share-choice';
// A share picked by hand gets its service texts on demand; its card shares are read in one batch.
export { useInventorySharesLoader } from './api/inventory-api';
