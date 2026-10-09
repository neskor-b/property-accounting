import type { StorageFailure, CatalogValueOverflow } from '../storage-failure';
import type { OperationFailure } from '../operations/failures';
/** Expected home reads and balance-health refusals; programming defects propagate to IPC. */
export type HomeFailure = StorageFailure | CatalogValueOverflow | OperationFailure;
