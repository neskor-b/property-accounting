import { z } from 'zod';
import { inventorySearchParamsSchema } from './inventory-search-params';

// An absent or malformed date falls back to "today", which the model resolves; the URL then stays
// clean for the default case.
export const inventoryAsOfSearchParamsSchema = inventorySearchParamsSchema.extend({
  asOf: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
});

export type InventoryAsOfSearchParams = z.infer<typeof inventoryAsOfSearchParamsSchema>;
