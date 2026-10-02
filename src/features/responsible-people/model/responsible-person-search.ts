import { z } from 'zod';

// `.catch` перетворює відредагований URL на типовий режим, `.default` лишає параметр необов'язковим.
export const responsiblePersonSearchSchema = z.object({
  mode: z.enum(['view', 'edit']).catch('view').default('view'),
});
