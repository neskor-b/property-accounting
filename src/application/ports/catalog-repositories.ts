import type { InventoryDetailsInput } from '../../domain/inventory';
import type {
  InventoryServiceState,
  ServiceStateFilter,
} from '../../domain/inventory-service-term';
import type { MovementPrimitive } from '../../domain/operations/movement';
import type { OperationState } from '../../domain/operations/operations';
import type { Result } from '../../domain/result';
import type { ReferenceInactiveError } from '../references/reference-query';

export type Page<T> = {
  readonly items: readonly T[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
};

export type InventoryStateFilter = 'ACTIVE' | 'ARCHIVED' | 'ALL';

export type InventorySearch = {
  readonly query: string;
  /**
   * Exact match by identifiers — a filter, not a search: decision 26 of the spec stays in force,
   * because the search string still accepts only the inventory number and the name. This way a select field
   * gets the label of an already chosen card that may be absent from the loaded page. An empty
   * set returns nothing by contract — the same semantics `documentTypeIds` already has.
   */
  readonly ids?: readonly string[];
  readonly limit?: number;
  readonly offset?: number;
  readonly bookId?: string;
  readonly categoryId?: string;
  readonly sheet?: string;
  readonly locationId?: string;
  /** undefined means any person; null means stock without a responsible person. */
  readonly personId?: string | null;
  /** Cards listed on the document's «Документи» tab: operation basis of any state, or attached by hand. */
  readonly documentId?: string;
  readonly state?: InventoryStateFilter;
  /** Derived from the journal, so it narrows the selection after the SQL filters, before paging. */
  readonly serviceState?: ServiceStateFilter;
};

/** Which balance an export or a screen shows once a holder filter (location and/or person) is
 * applied — display only, mirrors the renderer's route-only `holderScope`. */
export type InventoryHolderScope = 'HOLDER' | 'TOTAL';

/** `InventorySearch` without pagination or the point-lookup `ids` filter: an export reads the
 * whole filtered selection, never a page or a specific set of cards. */
export type InventoryFilters = Omit<InventorySearch, 'limit' | 'offset' | 'ids'>;

export type InventoryServiceStateDto = InventoryServiceState;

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
   * applied. Does not depend on the shape of the request — only on how it is filled (decision 124 of the spec). */
  readonly holderQuantityMilli: number | null;
  readonly holderValueMinor: number | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** One share of a card: a holder's balance of one launch. */
export type InventoryHolderDto = {
  readonly locationId: string;
  readonly locationName: string;
  readonly personId: string | null;
  readonly personName: string | null;
  /** Calendar date identifying the share; `null` — on storage. */
  readonly servedSince: string | null;
  readonly serviceText: string;
  /** How long the share has been in service; `null` for a stored share. */
  readonly servicePeriodText: string | null;
  readonly quantityMilli: number;
  readonly valueMinor: number;
};

export type InventoryOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly quantityMilli: number;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  /** Launch date of the share on each side of the line; `null` — on storage or no such side. */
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

export type InventoryCardDto = InventorySummaryDto & {
  readonly holderDistribution: readonly InventoryHolderDto[];
  readonly operationHistory: readonly InventoryOperationDto[];
  readonly documents: readonly InventoryDocumentDto[];
};

export type CreateInventoryInput = InventoryDetailsInput & {
  readonly categoryId: string | null;
  readonly attachedDocumentId: string | null;
};

export type UpdateInventoryInput = InventoryDetailsInput & {
  readonly categoryId: string | null;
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

export type InventoryError =
  | StorageError
  | {
      readonly code:
        | 'INVENTORY_NUMBER_REQUIRED'
        | 'INVENTORY_NAME_REQUIRED'
        | 'INVENTORY_UNIT_REQUIRED'
        | 'INVENTORY_PRICE_INVALID'
        | 'ACTIVE_INVENTORY_NUMBER_EXISTS'
        | 'INVENTORY_ARCHIVE_NONZERO_BALANCE'
        | 'DOCUMENT_NOT_FOUND';
      readonly message: string;
    }
  | RecordNotFoundError<'INVENTORY_ITEM'>
  | RecordNotFoundError<'ACCOUNTING_BOOK'>
  | RecordNotFoundError<'INVENTORY_CATEGORY'>
  | ReferenceInactiveError;

export class CatalogQueryError extends Error {
  public readonly code: 'STORAGE_FAILURE' | 'CATALOG_VALUE_OVERFLOW';

  public constructor(code: CatalogQueryError['code'], message: string) {
    super(message);
    this.name = 'CatalogQueryError';
    this.code = code;
  }
}

/** A card's summary plus its full holder distribution (the same shape `getCard` returns as
 * `holderDistribution`) — an export needs every holder to list them under `TOTAL` scope, not only
 * the ones a holder filter narrows to (see the 14b plan's note on this vs. the design's wording). */
export type InventoryExportRow = InventorySummaryDto & {
  readonly holders: readonly InventoryHolderDto[];
};

export interface InventoryRepository {
  search(query: InventorySearch): Promise<Page<InventorySummaryDto>>;
  getCard(id: string): Promise<InventoryCardDto | null>;
  /** The whole filtered selection, unpaginated, for export (14b). Shares `search`'s filter and
   * holder-total semantics exactly, so the file and the list never disagree on what "under this
   * filter" means. */
  listForExport(filters: InventoryFilters): Promise<readonly InventoryExportRow[]>;
  archive(id: string): Promise<Result<void, InventoryError>>;
}
