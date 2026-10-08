import type { TagLabelError } from '../../domain/record-tags/tags';
import type { StorageFailure } from '../storage-failure';

/** Every typed failure a `record-tags` command can return. */
export type RecordTagFailure =
  | { readonly code: 'DOCUMENT_NOT_FOUND' | 'OPERATION_NOT_FOUND'; readonly message: string }
  | TagLabelError
  | StorageFailure;
