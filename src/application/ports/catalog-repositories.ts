import type { OperationState } from '../../domain/operations';
import type { DocumentError, DocumentInput } from '../../domain/documents';
import type { Result } from '../../domain/result';

export type Page<T> = {
  readonly items: readonly T[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
};

export type InventorySearch = {
  readonly query: string;
  readonly limit?: number;
  readonly offset?: number;
  readonly includeArchived?: boolean;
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

export type InventoryHolderDto = {
  readonly locationId: string;
  readonly locationName: string;
  readonly personId: string | null;
  readonly personName: string | null;
  readonly quantityMilli: number;
};

export type InventoryOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly state: OperationState;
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

export type InventoryCardDto = InventorySummaryDto & {
  readonly holderDistribution: readonly InventoryHolderDto[];
  readonly operationHistory: readonly InventoryOperationDto[];
  readonly documents: readonly InventoryDocumentDto[];
};

export type CreateInventoryInput = {
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookNumber: string | null;
  readonly sheet: string | null;
};

export type UpdateInventoryInput = {
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookNumber: string | null;
  readonly sheet: string | null;
};

type StorageError = {
  readonly code: 'STORAGE_FAILURE';
  readonly message: string;
};

type RecordNotFoundError<RecordType extends string> = {
  readonly code: 'CATALOG_RECORD_NOT_FOUND';
  readonly message: string;
  readonly recordType: RecordType;
  readonly recordId: string;
};

export type InventoryError = StorageError
  | {
      readonly code:
        | 'INVENTORY_NUMBER_REQUIRED'
        | 'INVENTORY_NAME_REQUIRED'
        | 'INVENTORY_UNIT_REQUIRED'
        | 'INVENTORY_PRICE_INVALID'
        | 'ACTIVE_INVENTORY_NUMBER_EXISTS';
      readonly message: string;
    }
  | RecordNotFoundError<'INVENTORY_ITEM'>;

export type ReferenceKind =
  | 'LOCATION'
  | 'RESPONSIBLE_PERSON'
  | 'DOCUMENT_TYPE'
  | 'STATUS';

export type ReferenceError = StorageError
  | {
      readonly code:
        | 'REFERENCE_NAME_REQUIRED'
        | 'DUPLICATE_STATUS_CONFIGURATION'
        | 'STATUS_CONFIGURATION_IN_USE'
        | 'STATUS_CONFIGURATION_NOT_FOUND';
      readonly message: string;
    }
  | RecordNotFoundError<ReferenceKind>;

export type DocumentCatalogError = DocumentError
  | StorageError
  | {
      readonly code:
        | 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE'
        | 'DOCUMENT_LINK_INVALID'
        | 'DOCUMENT_ALREADY_LINKED';
      readonly message: string;
    }
  | RecordNotFoundError<'DOCUMENT'>;

export class CatalogQueryError extends Error {
  public readonly code: 'STORAGE_FAILURE' | 'CATALOG_VALUE_OVERFLOW';

  public constructor(
    code: CatalogQueryError['code'],
    message: string,
  ) {
    super(message);
    this.name = 'CatalogQueryError';
    this.code = code;
  }
}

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

export type LinkedOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly state: OperationState;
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

export type DocumentCardDto = DocumentDto & {
  readonly linkedDocuments: readonly DocumentDto[];
  readonly linkedOperations: readonly LinkedOperationDto[];
};

export type DocumentSearch = {
  readonly query: string;
  readonly documentTypeId?: string;
  readonly statusId?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly completion?: 'UNFINISHED' | 'FINAL';
  readonly limit?: number;
  readonly offset?: number;
};

export type CatalogWarning = {
  readonly code: 'POSSIBLE_DUPLICATE_DOCUMENT';
  readonly message: 'Можливий дублікат документа';
};

export type DocumentSaveResult = {
  readonly document: DocumentDto;
  readonly possibleDuplicate: boolean;
};

export type LinkDocumentsInput = {
  readonly sourceDocumentId: string;
  readonly targetDocumentId: string;
};

export interface DocumentRepository {
  list(query: DocumentSearch): Promise<Page<DocumentDto>>;
  getCard(id: string): Promise<DocumentCardDto | null>;
  create(
    input: DocumentInput,
  ): Promise<Result<DocumentSaveResult, DocumentCatalogError>>;
  update(
    id: string,
    input: DocumentInput,
  ): Promise<Result<DocumentSaveResult, DocumentCatalogError>>;
  setStatus(
    id: string,
    statusId: string,
  ): Promise<Result<DocumentDto, DocumentCatalogError>>;
  linkDocuments(
    input: LinkDocumentsInput,
  ): Promise<Result<void, DocumentCatalogError>>;
}

export interface InventoryRepository {
  search(query: InventorySearch): Promise<Page<InventorySummaryDto>>;
  getCard(id: string): Promise<InventoryCardDto | null>;
  create(
    input: CreateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>>;
  update(
    id: string,
    input: UpdateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>>;
  archive(id: string): Promise<Result<void, InventoryError>>;
}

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

export type SetDocumentTypeStatusFinalityInput = {
  readonly documentTypeId: string;
  readonly statusId: string;
  readonly isFinal: boolean;
};

export interface ReferenceRepository {
  list(kind: ReferenceKind, includeInactive: boolean): Promise<readonly ReferenceDto[]>;
  create(
    kind: ReferenceKind,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>>;
  update(
    kind: ReferenceKind,
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>>;
  deactivate(
    kind: ReferenceKind,
    id: string,
  ): Promise<Result<void, ReferenceError>>;
  replaceDocumentTypeStatusOrder(
    documentTypeId: string,
    statusIds: readonly string[],
  ): Promise<Result<readonly DocumentTypeStatusDto[], ReferenceError>>;
  listDocumentTypeStatuses(
    documentTypeId: string,
    includeInactive: boolean,
  ): Promise<readonly DocumentTypeStatusDto[]>;
  setDocumentTypeStatusFinality(
    input: SetDocumentTypeStatusFinalityInput,
  ): Promise<Result<DocumentTypeStatusDto, ReferenceError>>;
}
