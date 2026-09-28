import { z } from 'zod';

export const documentTemplatesSearchSchema = z.object({
  tab: z.enum(['templates', 'generated']).catch('templates').default('templates'),
  query: z.string().catch('').default(''),
  templateId: z.string().trim().min(1).optional().catch(undefined),
  page: z.coerce.number().int().positive().catch(1).default(1),
});
