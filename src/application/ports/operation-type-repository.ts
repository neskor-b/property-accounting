import type { MovementPrimitive } from '../../domain/movement';
import type { Result } from '../../domain/result';
import type { AppError } from './operation-repository';

export type OperationTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: boolean;
  readonly allowedDocumentTypeIds: readonly string[];
  readonly isActive: boolean;
  readonly updatedAt: string;
};

export type CreateOperationTypeInput = {
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: boolean;
};

export interface OperationTypeQuery {
  find(operationTypeId: string): Result<OperationTypeDto, AppError>;
}

export interface OperationTypeAdministration {
  list(includeInactive: boolean): Result<readonly OperationTypeDto[], AppError>;
  create(input: CreateOperationTypeInput): Result<OperationTypeDto, AppError>;
  rename(
    operationTypeId: string,
    name: string,
  ): Result<OperationTypeDto, AppError>;
  setBasisDocumentRequired(
    operationTypeId: string,
    required: boolean,
  ): Result<OperationTypeDto, AppError>;
  setAllowedDocumentTypes(
    operationTypeId: string,
    documentTypeIds: readonly string[],
  ): Result<OperationTypeDto, AppError>;
  deactivate(operationTypeId: string): Result<OperationTypeDto, AppError>;
  hasPostedOperations(operationTypeId: string): Result<boolean, AppError>;
}

export type OperationTypeRepository = OperationTypeQuery &
  OperationTypeAdministration;
