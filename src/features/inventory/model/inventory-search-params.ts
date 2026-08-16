import { z } from 'zod';

export const inventorySearchParamsSchema = z.object({
  query: z.string().catch(''),
  page: z.coerce.number().int().positive().catch(1),
});

export type InventorySearchParams = z.infer<typeof inventorySearchParamsSchema>;

export function parseInventorySearchParams(search: Record<string, unknown>): InventorySearchParams {
  return inventorySearchParamsSchema.parse({
    query: search.query ?? '',
    page: search.page ?? 1,
  });
}
