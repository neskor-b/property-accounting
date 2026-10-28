import type { StorageFailure } from '../storage-failure';

/** The operation type does not exist. Also what the operations commands receive from a lookup. */
export type OperationTypeNotFound = {
  readonly code: 'OPERATION_TYPE_NOT_FOUND';
  readonly message: string;
  readonly operationTypeId: string;
};

/** Every typed failure an `operation-types` command can return. */
export type OperationTypeFailure =
  | { readonly code: 'BASIS_DOCUMENT_CONFIGURATION_INVALID'; readonly message: string }
  | OperationTypeNotFound
  | {
      readonly code: 'OPERATION_TYPE_NAME_TAKEN';
      readonly message: string;
      readonly name: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_NOT_FOUND';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_INACTIVE';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | StorageFailure;
