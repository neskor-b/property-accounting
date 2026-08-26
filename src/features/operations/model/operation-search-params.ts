import { z } from 'zod';

function optionalFilterText() {
  return z.string().trim().min(1).optional().catch(undefined);
}

/**
 * Стан «усі» в маршруті не зберігається: відсутність фільтра і є «усі», тож
 * URL лишається коротким, а дефолт не доводиться повторювати у двох місцях.
 * `catch` скрізь — маршрут із зіпсованим параметром має відкритись, а не впасти.
 */
export const operationSearchParamsSchema = z.object({
  operationTypeId: optionalFilterText(),
  dateFrom: optionalFilterText(),
  dateTo: optionalFilterText(),
  state: z.enum(['DRAFT', 'POSTED']).optional().catch(undefined),
  editedOnly: z.boolean().optional().catch(undefined),
  page: z.coerce.number().int().positive().catch(1).default(1),
});

export type OperationSearchParams = z.infer<typeof operationSearchParamsSchema>;
