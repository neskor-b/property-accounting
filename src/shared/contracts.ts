import type {
  DocumentCreateRequest,
  DocumentDeleteRequest,
  DocumentDetailsRequest,
  DocumentLinkRequest,
  DocumentSearchRequest,
  DocumentSignedRequest,
  DocumentTypeCausesMovementRequest,
  DocumentTypeCreateRequest,
  DocumentTypeDeactivateRequest,
  DocumentTypeRenameRequest,
  DocumentTypeRequiredFieldsRequest,
  DocumentTypeStatusFinalityRequest,
  DocumentTypeStatusRouteRequest,
  DocumentTypeStatusesRequest,
  InventoryCreateRequest,
  InventoryUpdateRequest,
  InventoryDocumentLinkRequest,
  InventoryExportListRequest,
  InventoryOpenExportRequest,
  InventorySearchRequest,
  OperationAvailableBalancesRequest,
  OperationSourcePeopleRequest,
  OperationJournalRequest,
  OperationTypeAllowedDocumentTypesRequest,
  ReferenceCreateRequest,
  ReferenceDeactivateRequest,
  ReferenceListRequest,
  ReferenceUpdateRequest,
  RecordTagsRequest,
  OperationPostRequest,
  OperationTypeCreateRequest,
  MovementPrimitive,
  GenerationValuesRequest,
  TemplateFieldKind,
  GrammaticalCase,
  ResponsiblePersonCreateRequest,
  ResponsiblePersonUpdateRequest,
  LocationUpdateRequest,
} from './schemas';

export type PublicErrorCode =
  | 'INVALID_REQUEST'
  | 'UNAUTHORIZED_IPC_SENDER'
  | 'INTERNAL_ERROR'
  | 'STORAGE_FAILURE'
  | 'CATALOG_VALUE_OVERFLOW'
  | 'QUANTITY_NOT_INTEGER'
  | 'QUANTITY_NOT_POSITIVE'
  | 'OPERATION_LINES_REQUIRED'
  | 'OPERATION_DATE_INVALID'
  | 'SERVICE_DATE_INVALID'
  | 'INVENTORY_ITEM_ID_REQUIRED'
  | 'DUPLICATE_SHARE'
  | 'SHARE_NOT_IN_STORAGE'
  | 'SHARE_NOT_IN_SERVICE'
  | 'HOLDER_MISMATCH'
  | 'SERVICE_DATE_IN_FUTURE'
  | 'SOURCE_REQUIRED'
  | 'SOURCE_NOT_ALLOWED'
  | 'DESTINATION_REQUIRED'
  | 'DOCUMENT_HAS_OPERATIONS'
  | 'DOCUMENT_NOT_ALLOWED'
  | 'SAME_ENDPOINT'
  | 'REFERENCE_NOT_FOUND'
  | 'REFERENCE_INACTIVE'
  | 'BASIS_DOCUMENT_REQUIRED'
  | 'OPERATION_TYPE_NOT_FOUND'
  | 'OPERATION_TYPE_NAME_TAKEN'
  | 'OPERATION_TYPE_PRIMITIVE_LOCKED'
  | 'QUANTITY_TOO_LARGE'
  | 'INSUFFICIENT_BALANCE'
  | 'BALANCE_QUANTITY_OUT_OF_RANGE'
  | 'OPERATION_NOT_FOUND'
  | 'OPERATION_NOT_POSTED'
  | 'OPERATION_NOT_DRAFT'
  | 'INCONSISTENT_JOURNAL'
  | 'INVENTORY_NUMBER_REQUIRED'
  | 'INVENTORY_NAME_REQUIRED'
  | 'INVENTORY_UNIT_REQUIRED'
  | 'INVENTORY_PRICE_INVALID'
  | 'ACTIVE_INVENTORY_NUMBER_EXISTS'
  | 'INVENTORY_ARCHIVE_NONZERO_BALANCE'
  | 'CATALOG_RECORD_NOT_FOUND'
  | 'REFERENCE_NAME_REQUIRED'
  | 'DUPLICATE_STATUS_CONFIGURATION'
  | 'STATUS_CONFIGURATION_IN_USE'
  | 'STATUS_CONFIGURATION_NOT_FOUND'
  | 'DOCUMENT_TYPE_REQUIRED'
  | 'DOCUMENT_NUMBER_REQUIRED'
  | 'DOCUMENT_DATE_INVALID'
  | 'DOCUMENT_DATE_REQUIRED'
  | 'DOCUMENT_REGISTER_REQUIRED'
  | 'DOCUMENT_REGISTER_ENTRY_REQUIRED'
  | 'DOCUMENT_REGISTRATION_DATE_INVALID'
  | 'DOCUMENT_STATUS_REQUIRED'
  | 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE'
  | 'DOCUMENT_LINK_INVALID'
  | 'DOCUMENT_ALREADY_LINKED'
  | 'DOCUMENT_TYPE_NOT_FOUND'
  | 'DOCUMENT_TYPE_NAME_REQUIRED'
  | 'DOCUMENT_TYPE_NAME_TAKEN'
  | 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED'
  | 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT'
  | 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED'
  | 'DOCUMENT_NOT_FOUND'
  | 'TAG_LABEL_REQUIRED'
  | 'TAG_LABEL_TOO_LONG'
  | 'TOO_MANY_TAGS'
  | 'DUPLICATE_TAG_LABEL'
  | 'STATUS_ROUTE_REQUIRED'
  | 'BACKUP_SNAPSHOT_CORRUPT'
  | 'BACKUP_DESTINATION_UNWRITABLE'
  | 'RESTORE_NOT_A_BACKUP'
  | 'RESTORE_FORMAT_TOO_NEW'
  | 'RESTORE_CHECKSUM_MISMATCH'
  | 'RESTORE_SCHEMA_MISMATCH'
  | 'REPLACEMENT_CANDIDATE_CORRUPT'
  | 'EMERGENCY_COPY_FAILED'
  | 'REPLACEMENT_INTERRUPTED'
  | 'EXPORT_EMPTY_SELECTION'
  | 'EXPORT_WRITE_FAILURE'
  | 'EXPORT_OPEN_FAILURE'
  | 'TEMPLATE_SOURCE_NOT_DOCX'
  | 'TEMPLATE_SOURCE_TOO_LARGE'
  | 'TEMPLATE_SOURCE_UNREADABLE'
  | 'TEMPLATE_RENDER_FAILED'
  | 'INFLECTION_FAILED'
  | 'PERSON_ATTRIBUTE_NAME_REQUIRED'
  | 'PERSON_ATTRIBUTE_NAME_TAKEN'
  | 'PERSON_ATTRIBUTE_NOT_FOUND'
  | 'PERSON_ATTRIBUTE_IN_USE'
  | 'PERSON_ATTRIBUTE_INACTIVE'
  | 'PERSON_ATTRIBUTE_VALUE_TOO_LONG'
  | 'PERSON_LOCATION_NOT_FOUND'
  | 'PERSON_LOCATION_INACTIVE'
  | 'PERSON_INACTIVE'
  | 'TEMPLATE_MARKUP_INVALID'
  | 'TEMPLATE_NOT_FOUND'
  | 'TEMPLATE_FIELD_NOT_FOUND'
  | 'TEMPLATE_FIELD_CASE_NOT_APPLICABLE'
  | 'TEMPLATE_ROLE_NAME_INVALID'
  | 'TEMPLATE_ROLE_NAME_TAKEN'
  | 'TEMPLATE_ROLE_NOT_FOUND'
  | 'TEMPLATE_ROLE_KIND_MISMATCH'
  | 'TEMPLATE_ROLE_SCOPE_MISMATCH'
  | 'TEMPLATE_FIELD_ROLE_REQUIRED'
  | 'GENERATED_DOCUMENT_NOT_FOUND'
  | 'GENERATION_VALUES_INVALID'
  | 'FILE_OPEN_FAILED'
  | 'TEMPLATE_NAME_INVALID'
  | 'GENERATED_DOCUMENT_TITLE_INVALID';

export type TemplateMarkupIssueDto = {
  readonly tag: string;
  readonly problem:
    'SYNTAX' | 'UNSUPPORTED_TAG' | 'NESTED_LIST' | 'NAME_USED_AS_FIELD_AND_LIST' | 'NO_TAGS';
  readonly explanation: string;
};

export type PublicError =
  | {
      readonly code: Exclude<
        PublicErrorCode,
        'DOCUMENT_HAS_OPERATIONS' | 'TEMPLATE_MARKUP_INVALID' | 'GENERATION_VALUES_INVALID'
      >;
      readonly message: string;
    }
  | {
      readonly code: 'DOCUMENT_HAS_OPERATIONS';
      readonly message: string;
      readonly operationCount: number;
    }
  | {
      readonly code: 'TEMPLATE_MARKUP_INVALID';
      readonly message: string;
      readonly issues: readonly TemplateMarkupIssueDto[];
    }
  | {
      readonly code: 'GENERATION_VALUES_INVALID';
      readonly message: string;
      readonly keys: readonly string[];
    };

export type Result<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly error: PublicError };

export type PageDto<Value> = {
  readonly items: readonly Value[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
};

type ServiceTermPartsDto = {
  readonly years: number;
  readonly months: number;
  readonly days: number;
};

/** Service state of a card by positive shares: `NONE` — no state, `STORED` — everything in
 * storage, `IN_SERVICE` — everything in service, `PARTIAL` — part of it (quantity in thousandths).
 * `since` and `term` — the earliest start. Dates are YYYY-MM-DD. */
export type InventoryServiceStateDto =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'STORED' }
  | { readonly kind: 'IN_SERVICE'; readonly term: ServiceTermPartsDto; readonly since: string }
  | {
      readonly kind: 'PARTIAL';
      readonly inServiceMilli: number;
      readonly totalMilli: number;
      readonly term: ServiceTermPartsDto;
      readonly since: string;
    };

export type InventorySummaryDto = {
  readonly id: string;
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookId: string | null;
  readonly bookName: string | null;
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  readonly sheet: string | null;
  readonly isActive: boolean;
  readonly serviceState: InventoryServiceStateDto;
  readonly serviceStateText: string;
  readonly totalQuantityMilli: number;
  readonly totalValueMinor: number;
  /** Balance within the applied holder filter (place and/or person); `null` when neither is
   * applied. */
  readonly holderQuantityMilli: number | null;
  readonly holderValueMinor: number | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type InventoryCardDto = InventorySummaryDto & {
  /** One row per share: place, person, start. */
  readonly holderDistribution: readonly {
    readonly locationId: string;
    readonly locationName: string;
    readonly personId: string | null;
    readonly personName: string | null;
    /** Calendar date identifying the share; `null` — in storage. */
    readonly servedSince: string | null;
    readonly serviceText: string;
    /** How long the share has been in service, e.g. «9 місяців»; `null` for a stored share. */
    readonly servicePeriodText: string | null;
    readonly quantityMilli: number;
    readonly valueMinor: number;
  }[];
  readonly operationHistory: readonly InventoryOperationDto[];
  readonly documents: readonly InventoryDocumentDto[];
};

export type OperationStateDto = 'DRAFT' | 'POSTED';

export type HolderDto = {
  readonly locationId: string;
  readonly personId: string | null;
};

export type OperationLineDto = {
  readonly inventoryItemId: string;
  /** Calendar date of the source share; `null` — the share is in storage. */
  readonly servedSince: string | null;
  readonly quantityMilli: number;
};

/**
 * What a write returns — post, update, setBasisDocument. This is not a read DTO:
 * rows carry an identifier and a quantity and nothing else, because that is all
 * posting needs. The screen reads `OperationCardDto` (docs/rules/backend.md §5).
 */
export type PostedOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly source: HolderDto | null;
  readonly destination: HolderDto | null;
  readonly lines: readonly OperationLineDto[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type OperationStateFilterDto = 'DRAFT' | 'POSTED' | 'ALL';

export type OperationJournalRowDto = {
  readonly sourceServedSinceDates: readonly (string | null)[];
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lineCount: number;
  readonly editedAt: string | null;
  readonly tags: readonly string[];
};

export type OperationQuantityImpactDto = {
  readonly beforeMilli: number;
  readonly changeMilli: number;
  readonly afterMilli: number;
};

export type OperationCardLineDto = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly quantityMilli: number;
  /** Calendar date of the source share as the operation row carries it; `null` — in storage. The draft
   * edit form opens with the same share. */
  readonly servedSince: string | null;
  /** Start date of the source and recipient share; `null` — in storage or there is no party. */
  readonly sourceServedSince: string | null;
  readonly destinationServedSince: string | null;
  readonly sourceBalanceMilli: number | null;
  readonly destinationBalanceMilli: number | null;
  readonly sourceQuantityImpact: OperationQuantityImpactDto | null;
  readonly destinationQuantityImpact: OperationQuantityImpactDto | null;
};

export type AvailableBalanceDto = {
  readonly inventoryItemId: string;
  readonly servedSince: string | null;
  readonly quantityMilli: number;
};

export type OperationCardDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  /**
   * Identifiers next to the names — the same rule that gave `inventoryItemId` to the
   * card rows (docs/rules/backend.md §5). They are not needed here for linking:
   * the §7.2 edit form is populated from this card, and a place name does not choose
   * a field value.
   */
  readonly sourceLocationId: string | null;
  readonly sourcePersonId: string | null;
  readonly destinationLocationId: string | null;
  readonly destinationPersonId: string | null;
  readonly documentTypeId: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lines: readonly OperationCardLineDto[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly tags: readonly string[];
};

export type InventoryOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly quantityMilli: number;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  /** Start date of the share on each side of the row; `null` — in storage or there is no party. */
  readonly sourceServedSince: string | null;
  readonly destinationServedSince: string | null;
  readonly note: string | null;
  readonly editedAt: string | null;
};

export type InventoryDocumentDto = {
  readonly id: string;
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusId: string;
  readonly statusName: string;
  readonly isSigned: boolean;
  readonly operationCount: number;
  readonly isManuallyLinked: boolean;
  readonly note: string | null;
};

export type DocumentDto = {
  readonly id: string;
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusId: string;
  readonly statusName: string;
  readonly registerId: string | null;
  readonly registerName: string | null;
  readonly registerEntryNumber: string | null;
  readonly registeredOn: string | null;
  readonly isSigned: boolean;
  readonly note: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Short working labels of the clerk; the order is the order of entry. */
  readonly tags: readonly string[];
};

export type DocumentCardDto = DocumentDto & {
  /** Distinct inventory cards that list this document on their «Документи» tab. */
  readonly linkedInventoryCount: number;
  readonly linkedDocuments: readonly DocumentDto[];
  readonly linkedOperations: readonly LinkedOperationDto[];
};

export type LinkedOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly note: string | null;
  readonly lines: readonly LinkedOperationLineDto[];
};

export type LinkedOperationLineDto = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly quantityMilli: number;
  /** Start date of the party share; `null` — in storage. */
  readonly sourceServedSince: string | null;
  readonly destinationServedSince: string | null;
};

export type DocumentSaveDto = {
  readonly document: DocumentDto;
  readonly warnings: readonly {
    readonly code: 'POSSIBLE_DUPLICATE_DOCUMENT';
    readonly message: 'Можливий дублікат документа';
  }[];
};

export type ReferenceDto = {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type DocumentTypeStatusDto = {
  readonly documentTypeId: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly statusIsActive: boolean;
  readonly sortOrder: number;
  readonly isFinal: boolean;
};

export type DocumentTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly causesMovement: boolean;
  readonly requiresNumber: boolean;
  readonly requiresDocumentDate: boolean;
  readonly requiresRegister: boolean;
  readonly requiresRegisterEntryNumber: boolean;
  readonly isActive: boolean;
  readonly updatedAt: string;
};

export type BalanceCheckDto = {
  readonly wasConsistent: boolean;
  readonly operationCount: number;
  readonly balanceCount: number;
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

export type BalanceHealthDto =
  | { readonly status: 'CONSISTENT' }
  | { readonly status: 'MISMATCH' }
  | { readonly status: 'UNREPLAYABLE'; readonly message: string };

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

export type InventoryExportOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | { readonly status: 'CREATED'; readonly filePath: string; readonly rowCount: number };

/** `REVEALED` — the system could not be asked to open the file, so it is shown in its folder. */
export type InventoryExportOpenOutcomeDto = {
  readonly status: 'OPENED' | 'REVEALED';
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

export type OperationTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: boolean;
  readonly allowedDocumentTypeIds: readonly string[];
  readonly isActive: boolean;
  readonly updatedAt: string;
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
export type PersonAttributeDto = {
  readonly id: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly showInTable: boolean;
};
export type ResponsiblePersonDto = {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly updatedAt: string;
  readonly gender: 'MASCULINE' | 'FEMININE' | null;
  readonly attributeValues: readonly { readonly attributeId: string; readonly value: string }[];
  readonly locationIds: readonly string[];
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

export type AccountingApi = Readonly<{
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
  locations: Readonly<{
    update(request: LocationUpdateRequest): Promise<Result<void>>;
  }>;
  responsiblePeople: Readonly<{
    listAttributes(): Promise<Result<readonly PersonAttributeDto[]>>;
    createAttribute(name: string): Promise<Result<PersonAttributeDto>>;
    renameAttribute(request: { readonly id: string; readonly name: string }): Promise<Result<void>>;
    setAttributeShownInTable(request: {
      readonly id: string;
      readonly shown: boolean;
    }): Promise<Result<void>>;
    activateAttribute(id: string): Promise<Result<void>>;
    deactivateAttribute(id: string): Promise<Result<void>>;
    deleteAttribute(id: string): Promise<Result<void>>;
    list(request: {
      readonly includeInactive?: boolean;
    }): Promise<Result<readonly ResponsiblePersonDto[]>>;
    create(request: ResponsiblePersonCreateRequest): Promise<Result<{ readonly id: string }>>;
    update(request: ResponsiblePersonUpdateRequest): Promise<Result<void>>;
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
  inventory: Readonly<{
    attachDocument(request: InventoryDocumentLinkRequest): Promise<Result<void>>;
    detachDocument(request: InventoryDocumentLinkRequest): Promise<Result<void>>;
    search(request: InventorySearchRequest): Promise<Result<PageDto<InventorySummaryDto>>>;
    getCard(id: string): Promise<Result<InventoryCardDto | null>>;
    create(request: InventoryCreateRequest): Promise<Result<InventorySummaryDto>>;
    update(
      id: string,
      request: InventoryUpdateRequest['request'],
    ): Promise<Result<InventorySummaryDto>>;
    archive(id: string): Promise<Result<void>>;
    exportList(request: InventoryExportListRequest): Promise<Result<InventoryExportOutcomeDto>>;
    openExport(request: InventoryOpenExportRequest): Promise<Result<InventoryExportOpenOutcomeDto>>;
  }>;
  operations: Readonly<{
    post(request: OperationPostRequest): Promise<Result<PostedOperationDto>>;
    update(id: string, request: OperationPostRequest): Promise<Result<PostedOperationDto>>;
    deleteDraft(id: string): Promise<Result<void>>;
    deletePosted(id: string): Promise<Result<void>>;
    setBasisDocument(operationId: string, documentId: string): Promise<Result<PostedOperationDto>>;
    setTags(request: RecordTagsRequest): Promise<Result<readonly string[]>>;
    list(request: OperationJournalRequest): Promise<Result<PageDto<OperationJournalRowDto>>>;
    getCard(id: string): Promise<Result<OperationCardDto | null>>;
    availableBalances(
      request: OperationAvailableBalancesRequest,
    ): Promise<Result<readonly AvailableBalanceDto[]>>;
    sourcePeople(request: OperationSourcePeopleRequest): Promise<Result<readonly string[]>>;
  }>;
  operationTypes: Readonly<{
    list(includeInactive?: boolean): Promise<Result<readonly OperationTypeDto[]>>;
    create(request: OperationTypeCreateRequest): Promise<Result<OperationTypeDto>>;
    rename(operationTypeId: string, name: string): Promise<Result<OperationTypeDto>>;
    setBasisDocumentRequired(
      operationTypeId: string,
      required: boolean,
    ): Promise<Result<OperationTypeDto>>;
    setAllowedDocumentTypes(
      request: OperationTypeAllowedDocumentTypesRequest,
    ): Promise<Result<OperationTypeDto>>;
    deactivate(operationTypeId: string): Promise<Result<OperationTypeDto>>;
  }>;
  documents: Readonly<{
    list(request: DocumentSearchRequest): Promise<Result<PageDto<DocumentDto>>>;
    getCard(id: string): Promise<Result<DocumentCardDto | null>>;
    create(request: DocumentCreateRequest): Promise<Result<DocumentSaveDto>>;
    update(id: string, request: DocumentDetailsRequest): Promise<Result<DocumentSaveDto>>;
    setStatus(id: string, statusId: string): Promise<Result<DocumentDto>>;
    setSigned(request: DocumentSignedRequest): Promise<Result<DocumentDto>>;
    delete(request: DocumentDeleteRequest): Promise<Result<void>>;
    setTags(request: RecordTagsRequest): Promise<Result<readonly string[]>>;
    link(request: DocumentLinkRequest): Promise<Result<void>>;
    unlink(request: DocumentLinkRequest): Promise<Result<void>>;
  }>;
  documentTypes: Readonly<{
    list(includeInactive?: boolean): Promise<Result<readonly DocumentTypeDto[]>>;
    create(request: DocumentTypeCreateRequest): Promise<Result<DocumentTypeDto>>;
    rename(request: DocumentTypeRenameRequest): Promise<Result<DocumentTypeDto>>;
    setRequiredFields(request: DocumentTypeRequiredFieldsRequest): Promise<Result<DocumentTypeDto>>;
    setCausesMovement(request: DocumentTypeCausesMovementRequest): Promise<Result<DocumentTypeDto>>;
    listStatuses(
      request: DocumentTypeStatusesRequest,
    ): Promise<Result<readonly DocumentTypeStatusDto[]>>;
    setStatusRoute(
      request: DocumentTypeStatusRouteRequest,
    ): Promise<Result<readonly DocumentTypeStatusDto[]>>;
    setStatusFinality(
      request: DocumentTypeStatusFinalityRequest,
    ): Promise<Result<DocumentTypeStatusDto>>;
    deactivate(request: DocumentTypeDeactivateRequest): Promise<Result<DocumentTypeDto>>;
  }>;
  references: Readonly<{
    list(request: ReferenceListRequest): Promise<Result<readonly ReferenceDto[]>>;
    create(request: ReferenceCreateRequest): Promise<Result<ReferenceDto>>;
    update(request: ReferenceUpdateRequest): Promise<Result<ReferenceDto>>;
    deactivate(request: ReferenceDeactivateRequest): Promise<Result<void>>;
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

declare global {
  interface Window {
    accountingApi: AccountingApi;
  }
}
