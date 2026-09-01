import { z } from 'zod';

export const operationCreateSearchParamsSchema = z.object({
  operationTypeId: z.string().min(1).optional().catch(undefined),
});
