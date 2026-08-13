import type { DomainError } from '../../domain/accounting';
import type { BalanceDelta, Holder } from '../../domain/inventory';
import type {
  OperationDraft,
  OperationKind,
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
        | 'INVENTORY_ITEM'
        | 'LOCATION'
        | 'RESPONSIBLE_PERSON'
        | 'DOCUMENT';
      readonly referenceId: string;
    }
  | {
      readonly code: 'REFERENCE_INACTIVE';
      readonly message: string;
      readonly referenceType:
        | 'INVENTORY_ITEM'
        | 'LOCATION'
        | 'RESPONSIBLE_PERSON';
      readonly referenceId: string;
    }
  | {
      readonly code: 'BASIS_DOCUMENT_REQUIRED';
      readonly message: string;
      readonly operationKind: OperationKind;
    }
  | {
      readonly code: 'INSUFFICIENT_BALANCE';
      readonly message: string;
      readonly inventoryItemId: string;
      readonly holder: Holder;
      readonly available: number;
      readonly requested: number;
    }
  | {
      readonly code: 'BALANCE_QUANTITY_OUT_OF_RANGE';
      readonly message: string;
      readonly inventoryItemId: string;
      readonly holder: Holder;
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
    };

export type OperationDto = {
  readonly id: string;
  readonly kind: OperationKind;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly source: Holder | null;
  readonly destination: Holder | null;
  readonly lines: readonly OperationLine[];
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type PersistOperationInput = {
  readonly draft: OperationDraft;
  readonly deltas: readonly BalanceDelta[];
};

export type ReplaceOperationInput = PersistOperationInput & {
  readonly operationId: string;
};

export type BalanceCheckDto = {
  readonly wasConsistent: boolean;
  readonly operationCount: number;
  readonly balanceCount: number;
};

export type BalanceKey = {
  readonly inventoryItemId: string;
  readonly holder: Holder;
};

export type BalanceSnapshot = BalanceKey & {
  readonly quantity: number;
};

export interface OperationRepository {
  post(
    input: PersistOperationInput,
  ): Promise<Result<OperationDto, AppError>>;
  update(
    input: ReplaceOperationInput,
  ): Promise<Result<OperationDto, AppError>>;
  deletePosted(operationId: string): Promise<Result<void, AppError>>;
  deleteDraft(operationId: string): Promise<Result<void, AppError>>;
  setBasisDocument(
    operationId: string,
    documentId: string,
  ): Promise<Result<OperationDto, AppError>>;
}

export interface BalanceRebuildRepository {
  rebuildBalances(): Promise<Result<BalanceCheckDto, AppError>>;
}
