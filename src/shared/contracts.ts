import type { BalanceCheckDto, BalanceHealthDto } from './operations/contract';
import type { MovementPrimitive } from './schemas';
import type { Result } from './ipc/result';

export type PageDto<Value> = {
  readonly items: readonly Value[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
};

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

export type SetupStepId = 'statuses' | 'document-types' | 'operation-types' | 'locations';

export type SetupStepDto = {
  readonly id: SetupStepId;
  readonly done: boolean;
};

export type SetupProgressDto = {
  readonly complete: boolean;
  readonly steps: readonly SetupStepDto[];
};

export type DatabaseLocationDto = {
  readonly path: string;
};

export type BackupOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | {
      readonly status: 'CREATED';
      readonly path: string;
      readonly byteLength: number;
      readonly createdAt: string;
      readonly schemaStamp: number;
    };

/** `emergencyCopy` — `null` when no copy preceded the new database (§10, decision 92). */
export type DatabaseReplacementOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | {
      readonly status: 'REPLACED';
      readonly emergencyCopy: {
        readonly path: string;
        readonly structure: 'VERIFIED' | 'CORRUPT';
      } | null;
    };

export type ForeignKeyProblemDto = {
  readonly table: string;
  readonly rowId: number | null;
  readonly parentTable: string;
  readonly constraintIndex: number;
};

export type DataIntegrityReportDto = {
  readonly checkedAt: string;
  readonly pages:
    | { readonly status: 'OK' }
    | { readonly status: 'CORRUPT'; readonly problems: readonly string[] };
  readonly references:
    | { readonly status: 'OK' }
    | {
        readonly status: 'VIOLATED';
        readonly problems: readonly ForeignKeyProblemDto[];
        readonly hasMore: boolean;
      };
  readonly balances: BalanceHealthDto;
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

/**
 * The renderer API namespaces not yet described by `defineChannel`; each feature migration removes
 * its namespaces from here and adds them to `accountingChannels` in the same commit.
 */
export type LegacyAccountingApi = Readonly<{
  data: Readonly<{
    rebuildBalances(): Promise<Result<BalanceCheckDto>>;
    getLocation(): Promise<Result<DatabaseLocationDto>>;
    revealDatabase(): Promise<Result<null>>;
    createBackup(): Promise<Result<BackupOutcomeDto>>;
    checkIntegrity(): Promise<Result<DataIntegrityReportDto>>;
    restoreBackup(): Promise<Result<DatabaseReplacementOutcomeDto>>;
    createDatabase(createBackup: boolean): Promise<Result<DatabaseReplacementOutcomeDto>>;
    relaunch(): Promise<Result<null>>;
  }>;
  home: Readonly<{
    getDashboard(): Promise<Result<HomeDashboardDto>>;
  }>;
}>;
