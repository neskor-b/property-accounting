import { z } from 'zod';

export const templateGenerateSearchSchema = z.object({
  from: z.string().trim().min(1).optional().catch(undefined),
});
