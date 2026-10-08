import type { AppError } from '../ports/operation-repository';
import type { StorageFailure } from '../storage-failure';

/**
 * Every typed failure an `operations` command can return. It is still the legacy shared `AppError`
 * because the operation-type and document-type lookups the commands call return it; those features
 * narrow it when they move to their own folders.
 */
export type OperationFailure = AppError | StorageFailure;
