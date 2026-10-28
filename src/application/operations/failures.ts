import type { DomainError } from '../../domain/operations/accounting';
import type { BasisDocumentsError } from '../../domain/operations/basis-documents';
import type {
  BalanceQuantityRangeError,
  InconsistentJournalError,
  InsufficientBalanceError,
} from '../../domain/operations/balance-stages';

/** Expected refusals of journal commands and reads; storage failures never hide defects. */
export type OperationFailure =
  | DomainError
  | {
      readonly code: 'REFERENCE_NOT_FOUND';
      readonly message: string;
      readonly referenceType: 'INVENTORY_ITEM' | 'LOCATION' | 'RESPONSIBLE_PERSON' | 'DOCUMENT';
      readonly referenceId: string;
    }
  | {
      readonly code: 'REFERENCE_INACTIVE';
      readonly message: string;
      readonly referenceType: 'INVENTORY_ITEM' | 'LOCATION' | 'RESPONSIBLE_PERSON';
      readonly referenceId: string;
    }
  | BasisDocumentsError
  | {
      readonly code: 'OPERATION_TYPE_NOT_FOUND';
      readonly message: string;
      readonly operationTypeId: string;
    }
  | {
      readonly code: 'OPERATION_TYPE_PRIMITIVE_LOCKED';
      readonly message: string;
      readonly operationTypeId: string;
    }
  | InsufficientBalanceError
  | BalanceQuantityRangeError
  | {
      readonly code: 'SERVICE_DATE_IN_FUTURE';
      readonly message: string;
      readonly operationTypeId: string;
    }
  | {
      readonly code: 'STORAGE_FAILURE';
      readonly message: string;
    }
  | {
      readonly code: 'OPERATION_NOT_FOUND';
      readonly message: string;
      readonly operationId: string;
    }
  | {
      readonly code: 'OPERATION_NOT_POSTED';
      readonly message: string;
      readonly operationId: string;
    }
  | {
      readonly code: 'OPERATION_NOT_DRAFT';
      readonly message: string;
      readonly operationId: string;
    }
  | InconsistentJournalError
  | {
      readonly code: 'DOCUMENT_TYPE_NOT_FOUND';
      readonly message: string;
      readonly documentTypeId: string;
    };
