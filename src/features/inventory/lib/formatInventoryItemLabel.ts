import type { InventorySummaryDto } from '../../../shared/inventory/contract';

/**
 * Two ways to name a card (§8.2) in one line. It lives here, not in the picker field, because the same
 * label is shown by the operation wizard in the consequences table.
 */
export function formatInventoryItemLabel(item: InventorySummaryDto): string {
  return `${item.nomenclatureNumber} — ${item.name}`;
}
