import type { DocumentTypeError } from '../../domain/document-types/document-types';
import type { StorageFailure } from '../storage-failure';

/** The document type does not exist. Also what the lookups other features call return. */
export type DocumentTypeNotFound = {
  readonly code: 'DOCUMENT_TYPE_NOT_FOUND';
  readonly message: string;
  readonly documentTypeId: string;
};

/** The document does not exist; returned by the lookup of a document's type. */
export type DocumentNotFound = {
  readonly code: 'DOCUMENT_NOT_FOUND';
  readonly message: string;
  readonly documentId: string;
};

/** Every typed failure a `document-types` command can return. */
export type DocumentTypeFailure =
  | DocumentTypeError
  | DocumentTypeNotFound
  | {
      readonly code: 'DOCUMENT_TYPE_NAME_TAKEN';
      readonly message: string;
      readonly name: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'STATUS_CONFIGURATION_NOT_FOUND' | 'STATUS_CONFIGURATION_IN_USE';
      readonly message: string;
    }
  | StorageFailure;
