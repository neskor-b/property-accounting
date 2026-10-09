import type { DocumentError } from '../../domain/documents/documents';
import type { ReferenceInactiveError } from '../references/reference-query';
import type { StorageFailure } from '../storage-failure';

type RecordNotFound<RecordType extends string> = {
  readonly code: 'CATALOG_RECORD_NOT_FOUND';
  readonly message: string;
  readonly recordType: RecordType;
  readonly recordId: string;
};

/** Every typed failure a `documents` command can return. */
export type DocumentFailure =
  | DocumentError
  | {
      readonly code: 'DOCUMENT_HAS_OPERATIONS';
      readonly message: string;
      readonly operationCount: number;
    }
  | {
      readonly code:
        | 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE'
        | 'DOCUMENT_LINK_INVALID'
        | 'DOCUMENT_ALREADY_LINKED'
        | 'DOCUMENT_TYPE_NOT_FOUND'
        | 'DOCUMENT_NOT_FOUND';
      readonly message: string;
    }
  | RecordNotFound<'DOCUMENT'>
  | RecordNotFound<'DOCUMENT_REGISTER'>
  | ReferenceInactiveError
  | StorageFailure;
