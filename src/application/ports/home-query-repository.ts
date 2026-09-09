import type { MovementPrimitive } from '../../domain/movement';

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
 * Лічильники таблиць, без яких облік не запрацює. Читаються тим самим
 * фасадом головної, бо єдиний екран, що їх показує, — головна (рішення 97).
 * Назви навмисно не збігаються з `HomeSummaryDto.locationCount`: там ідеться
 * про місця, що тримають залишок, тут — про активні записи довідника.
 */
export type ConfigurationCountsDto = {
  readonly activeStatusCount: number;
  readonly activeDocumentTypeCount: number;
  readonly activeOperationTypeCount: number;
  readonly activeLocationCount: number;
};

export interface HomeQueryRepository {
  getDashboardContent(): Promise<HomeDashboardContentDto>;
  getConfigurationCounts(): Promise<ConfigurationCountsDto>;
}
