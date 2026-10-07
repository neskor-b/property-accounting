import { z } from 'zod';

export const inventoryCardTabSchema = z.enum(['edit', 'holders', 'history', 'documents']);

export type InventoryCardTab = z.infer<typeof inventoryCardTabSchema>;

// `.default` keeps `search` optional for callers: the list table opens a card without naming a tab.
// The default is the distribution, not the edit form: every entry into a card — from the list, from
// an operation, from a document, from the home reminders — is a read, and the tab order says the
// same thing. Editing is a tab away for the one caller who came to change something.
export const inventoryCardSearchParamsSchema = z.object({
  tab: inventoryCardTabSchema.catch('holders').default('holders'),
  // Expanded rows of the distribution table. `null`: the user has not expanded anything yet, so the
  // table picks its own opening state; an empty array is a deliberate «all collapsed».
  holdersExpanded: z.array(z.string()).nullable().catch(null).default(null),
});

export type InventoryCardSearchParams = z.infer<typeof inventoryCardSearchParamsSchema>;

// Ant Design reports the activated tab as a plain string; narrowing belongs here, not in JSX.
export function toInventoryCardTab(value: string): InventoryCardTab {
  return inventoryCardTabSchema.catch('holders').parse(value);
}
