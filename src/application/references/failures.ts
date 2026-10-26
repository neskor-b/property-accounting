import type { ReferenceNameFailure } from '../../domain/reference-name';
import type { CatalogRecordKind, ReferenceLinkDto } from '../../shared/references/contract';
import type { StorageFailure } from '../storage-failure';

type RecordNotFound = {
  readonly code: 'CATALOG_RECORD_NOT_FOUND';
  readonly message: string;
  readonly recordType: CatalogRecordKind;
  readonly recordId: string;
};

/** Every typed failure a `references` command can return. */
export type ReferencesFailure = ReferenceNameFailure | RecordNotFound | StorageFailure;

/** The record has links, listed in the fixed order of its kind; the user is pointed to deactivation. */
export type ReferenceInUseFailure = {
  readonly code: 'CATALOG_RECORD_IN_USE';
  readonly message: string;
  readonly recordType: CatalogRecordKind;
  readonly recordId: string;
  readonly links: readonly ReferenceLinkDto[];
};

/** Every typed failure `ReferenceDeletionCommands.delete` can return. */
export type ReferenceDeletionFailure = RecordNotFound | ReferenceInUseFailure | StorageFailure;

/** The refusal for an id that names no record of `kind`; shared by every command of the feature. */
export function recordNotFound(kind: CatalogRecordKind, id: string): RecordNotFound {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Довідниковий запис не знайдено',
    recordType: kind,
    recordId: id,
  };
}
