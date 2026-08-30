import type { InventorySummaryDto } from '../../../shared/contracts';

/**
 * Два способи назвати картку (§8.2) в одному рядку. Живе тут, а не в полі вибору, бо той самий
 * підпис показує майстер операції в таблиці наслідків.
 */
export function formatInventoryItemLabel(item: InventorySummaryDto): string {
  return `${item.inventoryNumber} — ${item.name}`;
}
