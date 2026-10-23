import { z } from 'zod';

function optionalFilterText() {
  return z.string().trim().min(1).optional().catch(undefined);
}

export const documentSearchParamsSchema = z.object({
  query: z.string().catch('').default(''),
  documentTypeId: optionalFilterText(),
  statusId: optionalFilterText(),
  registerId: optionalFilterText(),
  dateFrom: optionalFilterText(),
  dateTo: optionalFilterText(),
  completion: z.enum(['UNFINISHED', 'FINAL']).optional().catch(undefined),
  attention: z
    .enum(['UNSIGNED', 'SIGNED_WITHOUT_POSTING', 'UNFINISHED'])
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().positive().catch(1).default(1),
});

export type DocumentSearchParams = z.infer<typeof documentSearchParamsSchema>;
