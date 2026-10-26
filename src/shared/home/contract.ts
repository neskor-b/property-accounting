import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import type { MovementPrimitive } from '../operations/movement';
import type { BalanceHealthDto } from '../operations/contract';
export type HomeSummaryDto = {
  readonly positionCount: number;
  readonly totalValueMinor: number;
  readonly locationCount: number;
  readonly responsiblePersonCount: number;
};

export type HomeValueDistributionDto = {
  readonly referenceId: string | null;
  readonly name: string;
  readonly valueMinor: number;
  readonly positionCount: number;
};

export type HomeDocumentReminderDto = {
  readonly documentId: string;
  readonly documentTypeName: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusName: string;
};

export type HomeOperationReminderDto = {
  readonly operationId: string;
  readonly operationTypeName: string;
  readonly operationDate: string;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
};

export type HomeReminderGroupDto<Value> = {
  readonly totalCount: number;
  readonly items: readonly Value[];
};

export type HomeQuickActionDto = {
  readonly operationTypeId: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
};

/**
 * Counts of the tables without which accounting cannot start. Read by the same
 * home facade, because the only screen that shows them is the home screen (decision 97).
 * The names deliberately differ from `HomeSummaryDto.locationCount`: that one counts
 * places holding a balance, these count active catalog records.
 */
export type ConfigurationCountsDto = {
  readonly activeStatusCount: number;
  readonly activeDocumentTypeCount: number;
  readonly activeOperationTypeCount: number;
  readonly activeLocationCount: number;
};

export type SetupStepId = 'statuses' | 'document-types' | 'operation-types' | 'locations';

export type SetupStepDto = {
  readonly id: SetupStepId;
  readonly done: boolean;
};

export type SetupProgressDto = {
  readonly complete: boolean;
  readonly steps: readonly SetupStepDto[];
};

/** Closed set of current-balance dimensions shared by contracts and read models. */
export const homeDistributionDimensionSchema = z.enum([
  'SOURCE',
  'CATEGORY',
  'BOOK',
  'LOCATION',
  'PERSON',
  'SERVICE',
]);

export type HomeDistributionDimension = z.infer<typeof homeDistributionDimensionSchema>;

/** What a distribution orders and sizes its groups by. */
export const homeDistributionMetricSchema = z.enum(['VALUE', 'POSITIONS']);

export type HomeDistributionMetric = z.infer<typeof homeDistributionMetricSchema>;

/** What relationship parents are ordered by. */
export const homeRelationshipSortSchema = z.enum(['RELATIONS', 'POSITIONS', 'VALUE']);

export type HomeRelationshipSort = z.infer<typeof homeRelationshipSortSchema>;

/** One secondary group inside a current-balance relationship. */
export type HomeRelationshipChildDto = HomeValueDistributionDto & {
  readonly key: string;
  readonly isMissing: boolean;
};

/** One primary group and its exact secondary current-balance intersections. */
export type HomeRelationshipGroupDto = HomeValueDistributionDto & {
  readonly key: string;
  readonly isMissing: boolean;
  readonly relatedCount: number;
  readonly children: readonly HomeRelationshipChildDto[];
};

/** One ordered pair of current-balance dimensions. */
export type HomeRelationshipsDto = {
  readonly primaryDimension: HomeDistributionDimension;
  readonly secondaryDimension: HomeDistributionDimension;
  readonly groups: readonly HomeRelationshipGroupDto[];
};

/** Strict pair request; the two analytical dimensions must differ. */
export const homeRelationshipsRequestSchema = z
  .strictObject({
    primaryDimension: homeDistributionDimensionSchema,
    secondaryDimension: homeDistributionDimensionSchema,
  })
  .refine((value) => value.primaryDimension !== value.secondaryDimension);

export type HomeRelationshipsRequest = z.infer<typeof homeRelationshipsRequestSchema>;

/** The on-screen analytics selection an export writes: one mode and exactly its parameters. */
export const homeAnalyticsExportRequestSchema = z
  .discriminatedUnion('mode', [
    z.strictObject({
      mode: z.literal('DISTRIBUTION'),
      dimension: homeDistributionDimensionSchema,
      metric: homeDistributionMetricSchema,
    }),
    z.strictObject({
      mode: z.literal('RELATIONSHIPS'),
      primaryDimension: homeDistributionDimensionSchema,
      secondaryDimension: homeDistributionDimensionSchema,
      sort: homeRelationshipSortSchema,
    }),
  ])
  .refine(
    (request) =>
      request.mode !== 'RELATIONSHIPS' || request.primaryDimension !== request.secondaryDimension,
  );

export type HomeAnalyticsExportRequest = z.infer<typeof homeAnalyticsExportRequestSchema>;

/** `CANCELLED` — the clerk closed the save dialog; nothing was written. */
export type HomeAnalyticsExportOutcomeDto =
  { readonly status: 'CANCELLED' } | { readonly status: 'CREATED'; readonly filePath: string };

/** Describes the home dashboard channel and its serializable screen response. */
export const homeChannels = {
  getOverview: defineChannel<HomeOverviewDto>()({
    name: 'accounting:home:get-overview',
    request: z.strictObject({}),
  }),
  getRelationships: defineChannel<HomeRelationshipsDto>()({
    name: 'accounting:home:get-relationships',
    request: homeRelationshipsRequestSchema,
  }),
  getReminders: defineChannel<HomeRemindersDto>()({
    name: 'accounting:home:get-reminders',
    request: z.strictObject({}),
  }),
  getRecentOperations: defineChannel<readonly HomeRecentOperationDto[]>()({
    name: 'accounting:home:get-recent-operations',
    request: z.strictObject({}),
  }),
  getBalanceHealth: defineChannel<BalanceHealthDto>()({
    name: 'accounting:home:get-balance-health',
    request: z.strictObject({}),
  }),
  exportAnalytics: defineChannel<HomeAnalyticsExportOutcomeDto>()({
    name: 'accounting:home:export-analytics',
    request: homeAnalyticsExportRequestSchema,
  }),
} as const;

/** A distinct-position group with exactly allocated integer money. */
export type HomeDistributionRowDto = HomeValueDistributionDto & {
  readonly key: string;
};
/** All positive-balance groups for one dimension, including zero-valued groups. */
export type HomeDistributionDto = {
  readonly dimension: HomeDistributionDimension;
  readonly groups: readonly HomeDistributionRowDto[];
};
/** Summary and distributions are read together to keep their totals consistent. */
export type HomeOverviewDto = {
  readonly summary: HomeSummaryDto;
  readonly distributions: readonly HomeDistributionDto[];
  readonly quickActions: readonly HomeQuickActionDto[];
  readonly setupProgress: SetupProgressDto;
};

/** Independent reminder categories may overlap and must never be summed. */
export type HomeRemindersDto = {
  readonly unsignedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
  readonly signedWithoutPostedOperation: HomeReminderGroupDto<HomeDocumentReminderDto>;
  readonly unfinishedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
  readonly draftOperations: HomeReminderGroupDto<HomeOperationReminderDto>;
};
/** Recent entries are ordered by creation, not their business date or last edit. */
export type HomeRecentOperationDto = HomeOperationReminderDto & {
  readonly createdAt: string;
  readonly state: 'DRAFT' | 'POSTED';
};
