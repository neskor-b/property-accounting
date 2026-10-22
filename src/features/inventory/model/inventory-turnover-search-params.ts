import { z } from 'zod';
import { inventorySearchParamsSchema } from './inventory-search-params';

const dateParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .catch(undefined);

// An absent or malformed date falls back to the default period, which the model resolves, so the
// URL stays clean for the default case.
export const inventoryTurnoverSearchParamsSchema = inventorySearchParamsSchema
  .pick({
    query: true,
    bookId: true,
    categoryId: true,
    sourceId: true,
    sheet: true,
    locationId: true,
    personId: true,
    documentId: true,
    state: true,
  })
  .extend({ from: dateParam, to: dateParam });

export type InventoryTurnoverSearchParams = z.infer<typeof inventoryTurnoverSearchParamsSchema>;
