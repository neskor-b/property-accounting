import type { AppError } from '../ports/operation-repository';
import type { StorageFailure } from '../storage-failure';

/**
 * Every typed failure an `operations` command can return. It is still the legacy shared `AppError`
 * because the document-type lookup the commands call returns it; that feature narrows it when it
 * moves to its own folder.
 */
export type OperationFailure = AppError | StorageFailure;
