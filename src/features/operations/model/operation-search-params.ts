import { z } from 'zod';

function optionalFilterText() {
  return z.string().trim().min(1).optional().catch(undefined);
}

/**
 * The «all» state is not stored in the route: the absence of a filter is «all», so
 * the URL stays short and the default does not have to be repeated in two places.
 * `catch` everywhere: a route with a corrupted parameter must open, not crash.
 */
export const operationSearchParamsSchema = z.object({
  operationTypeId: optionalFilterText(),
  dateFrom: optionalFilterText(),
  dateTo: optionalFilterText(),
  state: z.enum(['DRAFT', 'POSTED']).optional().catch(undefined),
  page: z.coerce.number().int().positive().catch(1).default(1),
});

export type OperationSearchParams = z.infer<typeof operationSearchParamsSchema>;
