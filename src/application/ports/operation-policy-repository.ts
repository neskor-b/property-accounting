import type { OperationKind } from '../../domain/operations';
import type { Result } from '../../domain/result';
import type { AppError } from './operation-repository';

export type OperationKindPolicyDto = {
  readonly kind: OperationKind;
  readonly basisDocumentRequired: boolean;
  readonly updatedAt: string;
};

export interface OperationPolicyQuery {
  find(kind: OperationKind): Result<OperationKindPolicyDto, AppError>;
}

export interface OperationPolicyAdministration {
  list(): Result<readonly OperationKindPolicyDto[], AppError>;
  setBasisDocumentRequired(
    kind: OperationKind,
    required: boolean,
  ): Result<OperationKindPolicyDto, AppError>;
}

export type OperationPolicyRepository = OperationPolicyQuery &
  OperationPolicyAdministration;
