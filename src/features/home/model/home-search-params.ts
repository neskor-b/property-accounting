import { z } from 'zod';
import {
  homeDistributionMetricSchema,
  homeRelationshipSortSchema,
} from '../../../shared/home/contract';

const homeDimensionSearchSchema = z.enum([
  'SOURCE',
  'CATEGORY',
  'BOOK',
  'LOCATION',
  'PERSON',
  'SERVICE',
]);
const invalidRelationshipDimension = 'INVALID_RELATIONSHIP_DIMENSION' as const;
const relationshipDimensionSearchSchema = z
  .unknown()
  .optional()
  .transform((value) => {
    if (value === undefined) {
      return undefined;
    }
    const parsed = homeDimensionSearchSchema.safeParse(value);
    return parsed.success ? parsed.data : invalidRelationshipDimension;
  });

/** Home choices belong to history; malformed links fall back to the initial view. */
export const homeSearchParamsSchema = z
  .object({
    analyticsMode: z
      .enum(['DISTRIBUTION', 'RELATIONSHIPS'])
      .catch('DISTRIBUTION')
      .default('DISTRIBUTION'),
    dimension: homeDimensionSearchSchema.catch('LOCATION').default('LOCATION'),
    metric: homeDistributionMetricSchema.catch('VALUE').default('VALUE'),
    view: z.enum(['BAR', 'DONUT', 'TABLE']).catch('BAR').default('BAR'),
    page: z.number().int().positive().catch(1).default(1),
    relationshipPrimary: relationshipDimensionSearchSchema,
    relationshipSecondary: relationshipDimensionSearchSchema,
    relationshipSort: homeRelationshipSortSchema.catch('RELATIONS').default('RELATIONS'),
    relationshipPage: z.number().int().positive().catch(1).default(1),
    attention: z
      .enum(['UNSIGNED', 'SIGNED_WITHOUT_POSTING', 'UNFINISHED', 'DRAFTS'])
      .optional()
      .catch(undefined),
  })
  .transform((selection) => {
    const relationshipPrimary = selection.relationshipPrimary ?? 'LOCATION';
    const relationshipSecondary = selection.relationshipSecondary ?? 'PERSON';
    return relationshipPrimary === invalidRelationshipDimension ||
      relationshipSecondary === invalidRelationshipDimension ||
      relationshipPrimary === relationshipSecondary
      ? {
          ...selection,
          relationshipPrimary: 'LOCATION' as const,
          relationshipSecondary: 'PERSON' as const,
        }
      : { ...selection, relationshipPrimary, relationshipSecondary };
  });
/** Validated route choices, without any server or component state. */
export type HomeSelection = z.infer<typeof homeSearchParamsSchema>;
