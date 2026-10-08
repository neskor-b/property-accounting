import type { DomainError } from '../../domain/operations/accounting';
import type {
  BalanceQuantityRangeError,
  InconsistentJournalError,
  InsufficientBalanceError,
} from '../../domain/operations/balance-stages';
import type { Result } from '../../domain/result';

export type AppError =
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
  | {
      readonly code: 'BASIS_DOCUMENT_REQUIRED';
      readonly message: string;
      readonly operationTypeId: string;
    }
  | {
      readonly code: 'OPERATION_TYPE_NOT_FOUND';
      readonly message: string;
      readonly operationTypeId: string;
    }
  | {
      readonly code: 'OPERATION_TYPE_NAME_TAKEN';
      readonly message: string;
      readonly name: string;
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
    }
  | {
      readonly code: 'DOCUMENT_TYPE_NAME_TAKEN';
      readonly message: string;
      readonly name: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_NAME_REQUIRED';
      readonly message: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED';
      readonly message: string;
      readonly operationTypeId: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'DOCUMENT_NOT_FOUND';
      readonly message: string;
      readonly documentId: string;
    }
  | {
      readonly code:
        | 'DUPLICATE_STATUS_CONFIGURATION'
        | 'STATUS_ROUTE_REQUIRED'
        | 'STATUS_CONFIGURATION_NOT_FOUND'
        | 'STATUS_CONFIGURATION_IN_USE';
      readonly message: string;
    };

export type BalanceCheckDto = {
  readonly wasConsistent: boolean;
  readonly operationCount: number;
  readonly balanceCount: number;
};

export interface BalanceConsistencyRepository {
  checkBalances(): Promise<Result<BalanceCheckDto, AppError>>;
}
