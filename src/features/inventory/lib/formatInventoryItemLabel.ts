import type { InventorySummaryDto } from '../../../shared/inventory/contract';

/**
 * The ways to name a card (§8.2) in one line: nomenclature number and name, then the inventory
 * number when the card has one. It lives here, not in the picker field, because the same label is
 * shown by the operation wizard in the consequences table.
 */
export function formatInventoryItemLabel(item: InventorySummaryDto): string {
  const label = `${item.nomenclatureNumber} — ${item.name}`;
  return item.inventoryNumber === null ? label : `${label} · інв. № ${item.inventoryNumber}`;
}
