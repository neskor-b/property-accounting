import type {
  DocumentCreateRequest,
  DocumentLinkRequest,
  DocumentSearchRequest,
  DocumentTypeStatusFinalityRequest,
  DocumentTypeStatusOrderRequest,
  DocumentTypeStatusesRequest,
  InventoryCreateRequest,
  InventorySearchRequest,
  ReferenceCreateRequest,
  ReferenceDeactivateRequest,
  ReferenceListRequest,
  ReferenceUpdateRequest,
  OperationPostRequest,
  OperationTypeCreateRequest,
  MovementPrimitive,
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
  | 'INVENTORY_ITEM_ID_REQUIRED'
  | 'DUPLICATE_INVENTORY_ITEM'
  | 'SOURCE_REQUIRED'
  | 'SOURCE_NOT_ALLOWED'
  | 'DESTINATION_REQUIRED'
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
  | 'CATALOG_RECORD_NOT_FOUND'
  | 'REFERENCE_NAME_REQUIRED'
  | 'DUPLICATE_STATUS_CONFIGURATION'
  | 'STATUS_CONFIGURATION_IN_USE'
  | 'STATUS_CONFIGURATION_NOT_FOUND'
  | 'DOCUMENT_TYPE_REQUIRED'
  | 'DOCUMENT_NUMBER_REQUIRED'
  | 'DOCUMENT_DATE_INVALID'
  | 'DOCUMENT_STATUS_REQUIRED'
  | 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE'
  | 'DOCUMENT_LINK_INVALID'
  | 'DOCUMENT_ALREADY_LINKED';

export type PublicError = {
  readonly code: PublicErrorCode;
  readonly message: string;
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

export type InventorySummaryDto = {
  readonly id: string;
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookNumber: string | null;
  readonly sheet: string | null;
  readonly isActive: boolean;
  readonly totalQuantityMilli: number;
  readonly totalValueMinor: number;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type InventoryCardDto = InventorySummaryDto & {
  readonly holderDistribution: readonly {
    readonly locationId: string;
    readonly locationName: string;
    readonly personId: string | null;
    readonly personName: string | null;
    readonly quantityMilli: number;
  }[];
  readonly operationHistory: readonly InventoryOperationDto[];
  readonly documents: readonly InventoryDocumentDto[];
};

export type InventoryOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly state: OperationPostRequest['state'];
  readonly operationDate: string;
  readonly quantityMilli: number;
  readonly documentId: string | null;
  readonly note: string | null;
  readonly editedAt: string | null;
};

export type InventoryDocumentDto = {
  readonly id: string;
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly number: string;
  readonly documentDate: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly note: string | null;
};

export type OperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationPostRequest['state'];
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly source: OperationPostRequest['source'];
  readonly destination: OperationPostRequest['destination'];
  readonly lines: OperationPostRequest['lines'];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type DocumentDto = {
  readonly id: string;
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly number: string;
  readonly documentDate: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly note: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type DocumentCardDto = DocumentDto & {
  readonly linkedDocuments: readonly DocumentDto[];
  readonly linkedOperations: readonly LinkedOperationDto[];
};

export type LinkedOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly state: OperationPostRequest['state'];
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

export type BalanceCheckDto = {
  readonly wasConsistent: boolean;
  readonly operationCount: number;
  readonly balanceCount: number;
};

export type OperationTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: boolean;
  readonly isActive: boolean;
  readonly updatedAt: string;
};

export type AccountingApi = Readonly<{
  inventory: Readonly<{
    search(request: InventorySearchRequest): Promise<Result<PageDto<InventorySummaryDto>>>;
    getCard(id: string): Promise<Result<InventoryCardDto | null>>;
    create(request: InventoryCreateRequest): Promise<Result<InventorySummaryDto>>;
    update(id: string, request: InventoryCreateRequest): Promise<Result<InventorySummaryDto>>;
    archive(id: string): Promise<Result<void>>;
  }>;
  operations: Readonly<{
    post(request: OperationPostRequest): Promise<Result<OperationDto>>;
    update(id: string, request: OperationPostRequest): Promise<Result<OperationDto>>;
    deleteDraft(id: string): Promise<Result<void>>;
    deletePosted(id: string): Promise<Result<void>>;
    setBasisDocument(operationId: string, documentId: string): Promise<Result<OperationDto>>;
  }>;
  operationTypes: Readonly<{
    list(includeInactive?: boolean): Promise<Result<readonly OperationTypeDto[]>>;
    create(request: OperationTypeCreateRequest): Promise<Result<OperationTypeDto>>;
    rename(operationTypeId: string, name: string): Promise<Result<OperationTypeDto>>;
    setBasisDocumentRequired(
      operationTypeId: string,
      required: boolean,
    ): Promise<Result<OperationTypeDto>>;
    deactivate(operationTypeId: string): Promise<Result<OperationTypeDto>>;
  }>;
  documents: Readonly<{
    list(request: DocumentSearchRequest): Promise<Result<PageDto<DocumentDto>>>;
    getCard(id: string): Promise<Result<DocumentCardDto | null>>;
    create(request: DocumentCreateRequest): Promise<Result<DocumentSaveDto>>;
    update(id: string, request: DocumentCreateRequest): Promise<Result<DocumentSaveDto>>;
    setStatus(id: string, statusId: string): Promise<Result<DocumentDto>>;
    link(request: DocumentLinkRequest): Promise<Result<void>>;
  }>;
  references: Readonly<{
    list(request: ReferenceListRequest): Promise<Result<readonly ReferenceDto[]>>;
    create(request: ReferenceCreateRequest): Promise<Result<ReferenceDto>>;
    update(request: ReferenceUpdateRequest): Promise<Result<ReferenceDto>>;
    deactivate(request: ReferenceDeactivateRequest): Promise<Result<void>>;
    listDocumentTypeStatuses(request: DocumentTypeStatusesRequest): Promise<Result<readonly DocumentTypeStatusDto[]>>;
    setDocumentTypeStatusOrder(request: DocumentTypeStatusOrderRequest): Promise<Result<readonly DocumentTypeStatusDto[]>>;
    setDocumentTypeStatusFinality(request: DocumentTypeStatusFinalityRequest): Promise<Result<DocumentTypeStatusDto>>;
  }>;
  data: Readonly<{
    rebuildBalances(): Promise<Result<BalanceCheckDto>>;
  }>;
}>;

declare global {
  interface Window {
    accountingApi: AccountingApi;
  }
}
