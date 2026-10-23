import { z } from 'zod';

/** Home choices belong to history; malformed links fall back to the initial view. */
export const homeSearchParamsSchema = z.object({
  dimension: z
    .enum(['SOURCE', 'CATEGORY', 'BOOK', 'LOCATION', 'PERSON', 'SERVICE'])
    .catch('LOCATION')
    .default('LOCATION'),
  metric: z.enum(['VALUE', 'POSITIONS']).catch('VALUE').default('VALUE'),
  view: z.enum(['BAR', 'DONUT', 'TABLE']).catch('BAR').default('BAR'),
  page: z.number().int().positive().catch(1).default(1),
  attention: z
    .enum(['UNSIGNED', 'SIGNED_WITHOUT_POSTING', 'UNFINISHED', 'DRAFTS'])
    .optional()
    .catch(undefined),
});
/** Validated route choices, without any server or component state. */
export type HomeSelection = z.infer<typeof homeSearchParamsSchema>;
