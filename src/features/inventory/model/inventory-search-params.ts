import { z } from 'zod';

// `.catch` turns a hand-edited URL into a default; `.default` keeps `search` optional for callers,
// so a component may navigate to this screen without knowing its filters.
export const inventorySearchParamsSchema = z.object({
  query: z.string().catch('').default(''),
  page: z.coerce.number().int().positive().catch(1).default(1),
});

export type InventorySearchParams = z.infer<typeof inventorySearchParamsSchema>;
