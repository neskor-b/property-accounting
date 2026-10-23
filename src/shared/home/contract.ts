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

export type HomeLocationDistributionDto = HomeValueDistributionDto & {
  readonly children: readonly HomeValueDistributionDto[];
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

export type HomeDashboardContentDto = {
  readonly summary: HomeSummaryDto;
  readonly valueByLocation: readonly HomeLocationDistributionDto[];
  readonly valueByResponsiblePerson: readonly HomeValueDistributionDto[];
  readonly reminders: {
    readonly unsignedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly signedWithoutPostedOperation: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly unfinishedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly draftOperations: HomeReminderGroupDto<HomeOperationReminderDto>;
  };
  readonly quickActions: readonly HomeQuickActionDto[];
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

export type HomeDashboardDto = {
  readonly summary: HomeSummaryDto;
  readonly valueByLocation: readonly (HomeValueDistributionDto & {
    readonly children: readonly HomeValueDistributionDto[];
  })[];
  readonly valueByResponsiblePerson: readonly HomeValueDistributionDto[];
  readonly reminders: {
    readonly unsignedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly signedWithoutPostedOperation: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly unfinishedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly draftOperations: HomeReminderGroupDto<HomeOperationReminderDto>;
  };
  readonly quickActions: readonly HomeQuickActionDto[];
  readonly balanceHealth: BalanceHealthDto;
  readonly setupProgress: SetupProgressDto;
};

/** Describes the home dashboard channel and its serializable screen response. */
export const homeChannels = {
  getOverview: defineChannel<HomeOverviewDto>()({
    name: 'accounting:home:get-overview',
    request: z.strictObject({}),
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
  getDashboard: defineChannel<HomeDashboardDto>()({
    name: 'accounting:home:get-dashboard',
    request: z.undefined(),
  }),
} as const;

/** Six current-balance dimensions; group keys are stable within a dimension. */
export type HomeDistributionDimension =
  'SOURCE' | 'CATEGORY' | 'BOOK' | 'LOCATION' | 'PERSON' | 'SERVICE';
/** A distinct-position group with exactly allocated integer money. */
export type HomeDistributionRowDto = HomeValueDistributionDto & { readonly key: string };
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
export type HomeRemindersDto = HomeDashboardContentDto['reminders'];
/** Recent entries are ordered by creation, not their business date or last edit. */
export type HomeRecentOperationDto = HomeOperationReminderDto & {
  readonly createdAt: string;
  readonly state: 'DRAFT' | 'POSTED';
  readonly documentId: string | null;
};
