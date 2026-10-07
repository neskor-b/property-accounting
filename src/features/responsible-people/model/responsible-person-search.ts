import { z } from 'zod';

// `.catch` turns an edited URL into the default mode, `.default` keeps the parameter optional.
export const responsiblePersonSearchSchema = z.object({
  mode: z.enum(['view', 'edit']).catch('view').default('view'),
});
