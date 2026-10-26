import type { StorageFailure, CatalogValueOverflow } from '../storage-failure';
import type { OperationFailure } from '../operations/failures';
import type { SpreadsheetWriteError } from '../export/spreadsheet';
/** Expected home reads and balance-health refusals; programming defects propagate to IPC. */
export type HomeFailure =
  | StorageFailure
  | CatalogValueOverflow
  | OperationFailure
  | SpreadsheetWriteError
  | {
      readonly code: 'EXPORT_EMPTY_SELECTION';
      readonly message: 'Майна з позитивним залишком немає';
    };
