import type { ReferenceNameFailure } from '../../domain/reference-name';
import type { ReferenceKind } from '../../shared/references/contract';
import type { StorageFailure } from '../storage-failure';

/** Every typed failure a `references` command can return. */
export type ReferencesFailure =
  | ReferenceNameFailure
  | {
      readonly code: 'CATALOG_RECORD_NOT_FOUND';
      readonly message: string;
      readonly recordType: ReferenceKind;
      readonly recordId: string;
    }
  | StorageFailure;
