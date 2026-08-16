import { z } from 'zod';

export const inventoryCardTabSchema = z.enum(['edit', 'holders', 'history', 'documents']);

export type InventoryCardTab = z.infer<typeof inventoryCardTabSchema>;

// `.default` keeps `search` optional for callers: the list table opens a card without naming a tab.
export const inventoryCardSearchParamsSchema = z.object({
  tab: inventoryCardTabSchema.catch('edit').default('edit'),
});

export type InventoryCardSearchParams = z.infer<typeof inventoryCardSearchParamsSchema>;

// Ant Design reports the activated tab as a plain string; narrowing belongs here, not in JSX.
export function toInventoryCardTab(value: string): InventoryCardTab {
  return inventoryCardTabSchema.catch('edit').parse(value);
}
