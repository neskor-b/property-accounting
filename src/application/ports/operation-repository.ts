import type { DomainError } from '../../domain/accounting';
import type { BalanceDelta, Holder } from '../../domain/inventory';
import type { MovementPrimitive } from '../../domain/movement';
import type {
  OperationDraft,
  OperationLine,
  OperationState,
} from '../../domain/operations';
import type { Result } from '../../domain/result';

export type AppError =
  | DomainError
  | {
      readonly code: 'REFERENCE_NOT_FOUND';
      readonly message: string;
      readonly referenceType:
        'INVENTORY_ITEM' | 'LOCATION' | 'RESPONSIBLE_PERSON' | 'DOCUMENT';
      readonly referenceId: string;
    }
  | {
      readonly code: 'REFERENCE_INACTIVE';
      readonly message: string;
      readonly referenceType:
        'INVENTORY_ITEM' | 'LOCATION' | 'RESPONSIBLE_PERSON';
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
  | {
      readonly code: 'INSUFFICIENT_BALANCE';
      readonly message: string;
      readonly inventoryItemId: string;
      readonly holder: Holder;
      readonly serviceOperationId: string | null;
      readonly available: number;
      readonly requested: number;
    }
  | {
      readonly code: 'BALANCE_QUANTITY_OUT_OF_RANGE';
      readonly message: string;
      readonly inventoryItemId: string;
      readonly holder: Holder;
      readonly serviceOperationId: string | null;
    }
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
  | {
      readonly code: 'INCONSISTENT_JOURNAL';
      readonly message: string;
      readonly operationId: string;
    }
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

export type OperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  /**
   * The movement primitive resolved from the operation type at read time. It is
   * carried on the read model so that delta recomputation (rebuild, delete,
   * update-preview) can reconstruct a PostedMovement without re-resolving the
   * configurable type, keeping the domain free of type ids.
   */
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly source: Holder | null;
  readonly destination: Holder | null;
  readonly lines: readonly OperationLine[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type PersistOperationInput = {
  readonly operationId: string;
  readonly draft: OperationDraft;
  readonly deltas: readonly BalanceDelta[];
};

export type ReplaceOperationInput = PersistOperationInput;

export type BalanceCheckDto = {
  readonly wasConsistent: boolean;
  readonly operationCount: number;
  readonly balanceCount: number;
};

export type BalanceKey = {
  readonly inventoryItemId: string;
  readonly holder: Holder;
  /** The launch of the share; `null` — the share is in storage. */
  readonly serviceOperationId: string | null;
};

export type BalanceSnapshot = BalanceKey & {
  readonly quantityMilli: number;
};

export interface OperationRepository {
  post(input: PersistOperationInput): Promise<Result<OperationDto, AppError>>;
  update(input: ReplaceOperationInput): Promise<Result<OperationDto, AppError>>;
  deletePosted(operationId: string): Promise<Result<void, AppError>>;
  deleteDraft(operationId: string): Promise<Result<void, AppError>>;
  setBasisDocument(
    operationId: string,
    documentId: string,
  ): Promise<Result<OperationDto, AppError>>;
  checkBalances(): Promise<Result<BalanceCheckDto, AppError>>;
}

export interface BalanceConsistencyRepository {
  checkBalances(): Promise<Result<BalanceCheckDto, AppError>>;
}

export interface BalanceRebuildRepository {
  rebuildBalances(): Promise<Result<BalanceCheckDto, AppError>>;
}
