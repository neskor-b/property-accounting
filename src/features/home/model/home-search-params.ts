import { z } from 'zod';

const homeDimensionSearchSchema = z.enum([
  'SOURCE',
  'CATEGORY',
  'BOOK',
  'LOCATION',
  'PERSON',
  'SERVICE',
]);

/** Home choices belong to history; malformed links fall back to the initial view. */
export const homeSearchParamsSchema = z
  .object({
    analyticsMode: z
      .enum(['DISTRIBUTION', 'RELATIONSHIPS'])
      .catch('DISTRIBUTION')
      .default('DISTRIBUTION'),
    dimension: homeDimensionSearchSchema.catch('LOCATION').default('LOCATION'),
    metric: z.enum(['VALUE', 'POSITIONS']).catch('VALUE').default('VALUE'),
    view: z.enum(['BAR', 'DONUT', 'TABLE']).catch('BAR').default('BAR'),
    page: z.number().int().positive().catch(1).default(1),
    relationshipPrimary: homeDimensionSearchSchema.catch('SOURCE').default('SOURCE'),
    relationshipSecondary: homeDimensionSearchSchema.catch('PERSON').default('PERSON'),
    relationshipSort: z
      .enum(['RELATIONS', 'POSITIONS', 'VALUE'])
      .catch('RELATIONS')
      .default('RELATIONS'),
    relationshipPage: z.number().int().positive().catch(1).default(1),
    attention: z
      .enum(['UNSIGNED', 'SIGNED_WITHOUT_POSTING', 'UNFINISHED', 'DRAFTS'])
      .optional()
      .catch(undefined),
  })
  .transform((selection) =>
    selection.relationshipPrimary === selection.relationshipSecondary
      ? {
          ...selection,
          relationshipPrimary: 'SOURCE' as const,
          relationshipSecondary: 'PERSON' as const,
        }
      : selection,
  );
/** Validated route choices, without any server or component state. */
export type HomeSelection = z.infer<typeof homeSearchParamsSchema>;
