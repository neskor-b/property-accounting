import type { InventoryUsageLinkDto } from '../../shared/inventory/contract';
import type { InventoryDetailsValidationError } from '../../domain/inventory/inventory';
import type {
  BalanceQuantityRangeError,
  InconsistentJournalError,
} from '../../domain/operations/balance-stages';
import type { ReferenceInactiveError } from '../references/reference-query';
import type { CatalogValueOverflow, StorageFailure } from '../storage-failure';

type RecordNotFound<RecordType extends string> = {
  readonly code: 'CATALOG_RECORD_NOT_FOUND';
  readonly message: string;
  readonly recordType: RecordType;
  readonly recordId: string;
};

/** What a screen read of the catalog can fail with. */
export type InventoryReadFailure = StorageFailure | CatalogValueOverflow;

/** Every typed failure an `inventory` command, query or export can return. */
export type InventoryFailure =
  | InventoryReadFailure
  | InventoryDetailsValidationError
  | InconsistentJournalError
  | BalanceQuantityRangeError
  | {
      readonly code:
        | 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS'
        | 'INVENTORY_NUMBER_EXISTS'
        | 'INVENTORY_ARCHIVE_NONZERO_BALANCE'
        | 'INVENTORY_ENRICHMENT_NOT_APPLICABLE'
        | 'DOCUMENT_NOT_FOUND'
        | 'EXPORT_EMPTY_SELECTION'
        | 'EXPORT_WRITE_FAILURE'
        | 'AS_OF_DATE_INVALID'
        | 'AS_OF_DATE_IN_FUTURE'
        | 'TURNOVER_PERIOD_INVALID'
        | 'TURNOVER_PERIOD_REVERSED'
        | 'TURNOVER_PERIOD_IN_FUTURE';
      readonly message: string;
    }
  | {
      readonly code: 'INVENTORY_ITEM_IN_USE';
      readonly message: string;
      readonly inventoryItemId: string;
      readonly links: readonly InventoryUsageLinkDto[];
    }
  | RecordNotFound<'INVENTORY_ITEM'>
  | RecordNotFound<'ACCOUNTING_BOOK'>
  | RecordNotFound<'INVENTORY_CATEGORY'>
  | RecordNotFound<'INVENTORY_SOURCE'>
  /** A document link names a card or a document that is gone; the message says which. */
  | { readonly code: 'CATALOG_RECORD_NOT_FOUND'; readonly message: string }
  | ReferenceInactiveError;

/** Typed absence of a card, shared by commands and the usage read. */
export function inventoryCardNotFound(id: string): RecordNotFound<'INVENTORY_ITEM'> {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Картку майна не знайдено',
    recordType: 'INVENTORY_ITEM',
    recordId: id,
  };
}
