import type { Result } from '../../domain/result';
import type { MovementPrimitive } from '../../shared/operations/movement';
import type { OperationTypeDto } from '../../shared/operation-types/contract';
import type { StorageFailure } from '../storage-failure';
import type { OperationTypeNotFound } from './failures';

/** A document type and whether it may be the basis of an operation. */
export type DocumentTypeState = { readonly id: string; readonly causesMovement: boolean };

/**
 * Writes the `operation_types` rows and the allow-list of document types. The primitive appears
 * only in `insert`: once an operation is posted with a type, changing it would make historical
 * balances irreproducible. Its reads serve the checks inside a command's transaction.
 */
export interface OperationTypeWriter<Transaction> {
  find(transaction: Transaction, input: { readonly id: string }): OperationTypeDto | null;
  /** `exceptId` is the type being renamed, whose own current name does not count. */
  isNameTaken(
    transaction: Transaction,
    input: { readonly name: string; readonly exceptId: string | null },
  ): boolean;
  /** Unknown ids are absent from the result. */
  listDocumentTypeStates(
    transaction: Transaction,
    input: { readonly ids: readonly string[] },
  ): readonly DocumentTypeState[];
  insert(
    transaction: Transaction,
    input: {
      readonly id: string;
      readonly name: string;
      readonly primitive: MovementPrimitive;
      readonly basisDocumentRequired: boolean;
    },
  ): void;
  rename(transaction: Transaction, input: { readonly id: string; readonly name: string }): void;
  setBasisDocumentRequired(
    transaction: Transaction,
    input: { readonly id: string; readonly required: boolean },
  ): void;
  deactivate(transaction: Transaction, input: { readonly id: string }): void;
  /** Replaces the whole allow-list of the type. */
  replaceAllowedDocumentTypes(
    transaction: Transaction,
    input: { readonly id: string; readonly documentTypeIds: readonly string[] },
  ): void;
}

/** One operation type by id; what other features call to read the type an operation uses. */
export interface OperationTypeQuery {
  find(operationTypeId: string): Result<OperationTypeDto, OperationTypeNotFound | StorageFailure>;
}

/** Screen reads of operation types. */
export interface OperationTypeReader extends OperationTypeQuery {
  list(input: {
    readonly includeInactive: boolean;
  }): Result<readonly OperationTypeDto[], StorageFailure>;
}
