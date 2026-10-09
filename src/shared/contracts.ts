import type { BalanceCheckDto, BalanceHealthDto } from './operations/contract';
import type {
  GenerationValuesRequest,
  TemplateFieldKind,
  GrammaticalCase,
  MovementPrimitive,
} from './schemas';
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

export type TemplateSummaryDto = {
  readonly id: string;
  readonly name: string;
  readonly sourceFileName: string;
  readonly sourceSha256: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly generatedCount: number;
  readonly fieldNames: readonly string[];
};
export type TemplateFormDto = {
  readonly fields: readonly string[];
  readonly lists: readonly { readonly name: string; readonly columns: readonly string[] }[];
};
export type TemplateFieldKindDto = { readonly list: string | null; readonly name: string } & (
  | { readonly kind: Exclude<TemplateFieldKind, 'TEXT' | 'PERSON_ATTRIBUTE'> }
  | { readonly kind: 'PERSON_ATTRIBUTE'; readonly attributeId: string }
);
export type TemplateFieldCaseDto = {
  readonly list: string | null;
  readonly name: string;
  readonly grammaticalCase: Exclude<GrammaticalCase, 'NOMINATIVE'>;
};
export type TemplateRoleDto = {
  readonly id: string;
  readonly list: string | null;
  readonly name: string;
};
export type TemplateFieldRoleDto = {
  readonly list: string | null;
  readonly name: string;
  readonly roleId: string;
};
export type TemplateFieldRoleChoiceDto =
  { readonly roleId: string } | { readonly newRoleName: string };
export type DocumentTemplateDetailsDto = {
  readonly template: TemplateSummaryDto;
  readonly form: TemplateFormDto;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly roles: readonly TemplateRoleDto[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
};
export type InflectedValueDto = {
  readonly text: string;
  readonly warning: 'GENDER_UNKNOWN' | 'NAME_NOT_RECOGNIZED' | null;
};
export type InflectionRequestDto = {
  readonly text: string;
  readonly grammaticalCase: GrammaticalCase;
  readonly as: 'PERSON_NAME' | 'PHRASE';
  readonly gender: 'MASCULINE' | 'FEMININE' | null;
};
export type GeneratedDocumentSummaryDto = {
  readonly id: string;
  readonly templateId: string | null;
  readonly templateName: string;
  readonly documentId: string | null;
  readonly title: string;
  readonly fileName: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly documentLabel: string | null;
};
export type GeneratedDocumentSearchRequest = {
  readonly query: string;
  readonly templateId?: string;
  readonly documentId?: string;
  readonly limit: number;
  readonly offset: number;
};
export type GeneratedDocumentValuesDto = {
  readonly templateId: string;
  readonly values: GenerationValuesRequest;
  readonly discardedLabels: readonly string[];
};
export type OpenReadOnlyCopyOutcomeDto = { readonly status: 'OPENED' | 'REVEALED' };

/**
 * The renderer API namespaces not yet described by `defineChannel`; each feature migration removes
 * its namespaces from here and adds them to `accountingChannels` in the same commit.
 */
export type LegacyAccountingApi = Readonly<{
  documentTemplates: Readonly<{
    list(): Promise<Result<readonly TemplateSummaryDto[]>>;
    get(id: string): Promise<Result<DocumentTemplateDetailsDto>>;
    import(): Promise<
      Result<{ readonly status: 'CREATED'; readonly id: string } | { readonly status: 'CANCELLED' }>
    >;
    rename(id: string, name: string): Promise<Result<void>>;
    delete(id: string): Promise<Result<void>>;
    openOriginal(id: string): Promise<Result<OpenReadOnlyCopyOutcomeDto>>;
    setFieldKind(request: {
      readonly id: string;
      readonly list: string | null;
      readonly name: string;
      readonly kind: TemplateFieldKind;
      readonly attributeId: string | null;
      readonly role: TemplateFieldRoleChoiceDto | null;
    }): Promise<Result<void>>;
    setFieldCase(request: {
      readonly id: string;
      readonly list: string | null;
      readonly name: string;
      readonly grammaticalCase: GrammaticalCase;
    }): Promise<Result<void>>;
    inflect(items: readonly InflectionRequestDto[]): Promise<Result<readonly InflectedValueDto[]>>;
    createRole(request: {
      readonly id: string;
      readonly list: string | null;
      readonly name: string;
    }): Promise<Result<TemplateRoleDto>>;
    renameRole(request: {
      readonly id: string;
      readonly roleId: string;
      readonly name: string;
    }): Promise<Result<void>>;
    deleteRole(request: { readonly id: string; readonly roleId: string }): Promise<Result<void>>;
  }>;
  generatedDocuments: Readonly<{
    generate(request: {
      readonly templateId: string;
      readonly values: GenerationValuesRequest;
      readonly title: string;
      readonly documentId: string | null;
    }): Promise<Result<{ readonly id: string; readonly fileName: string }>>;
    list(
      request: GeneratedDocumentSearchRequest,
    ): Promise<
      Result<{ readonly items: readonly GeneratedDocumentSummaryDto[]; readonly total: number }>
    >;
    getValues(id: string): Promise<Result<GeneratedDocumentValuesDto>>;
    rename(id: string, title: string): Promise<Result<void>>;
    link(id: string, documentId: string): Promise<Result<void>>;
    unlink(id: string): Promise<Result<void>>;
    delete(id: string): Promise<Result<void>>;
    open(id: string): Promise<Result<OpenReadOnlyCopyOutcomeDto>>;
    saveAs(id: string): Promise<Result<{ readonly status: 'SAVED' | 'CANCELLED' }>>;
  }>;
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
