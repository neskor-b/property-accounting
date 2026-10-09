import type { DocumentTypeRequirements } from '../../domain/document-types/document-types';
import type { Result } from '../../domain/result';
import type {
  DocumentTypeDto,
  DocumentTypeStatusDto,
} from '../../shared/document-types/contract';
import type { StorageFailure } from '../storage-failure';
import type { DocumentNotFound, DocumentTypeNotFound } from './failures';

/**
 * Writes document types and their status routes. `causes_movement` and the route are plain
 * columns here: the lock after a posted operation and the route checks are the command's rules.
 * Its reads serve the checks inside a command's transaction.
 */
export interface DocumentTypeWriter<Transaction> {
  find(transaction: Transaction, input: { readonly id: string }): DocumentTypeDto | null;
  /** `exceptId` is the type being renamed, whose own current name does not count. */
  isNameTaken(
    transaction: Transaction,
    input: { readonly name: string; readonly exceptId: string | null },
  ): boolean;
  hasPostedBasisOperations(transaction: Transaction, input: { readonly id: string }): boolean;
  /** The given ids that are statuses; unknown ids are absent from the result. */
  listExistingStatusIds(
    transaction: Transaction,
    input: { readonly ids: readonly string[] },
  ): readonly string[];
  /** True when a document of the type has a status outside `statusIds`. */
  hasDocumentsOutsideRoute(
    transaction: Transaction,
    input: { readonly documentTypeId: string; readonly statusIds: readonly string[] },
  ): boolean;
  listStatuses(
    transaction: Transaction,
    input: { readonly documentTypeId: string; readonly includeInactive: boolean },
  ): readonly DocumentTypeStatusDto[];
  findStatus(
    transaction: Transaction,
    input: { readonly documentTypeId: string; readonly statusId: string },
  ): DocumentTypeStatusDto | null;
  insert(
    transaction: Transaction,
    input: {
      readonly id: string;
      readonly name: string;
      readonly causesMovement: boolean;
      readonly requirements: DocumentTypeRequirements;
    },
  ): void;
  rename(transaction: Transaction, input: { readonly id: string; readonly name: string }): void;
  setRequirements(
    transaction: Transaction,
    input: { readonly id: string; readonly requirements: DocumentTypeRequirements },
  ): void;
  setCausesMovement(
    transaction: Transaction,
    input: { readonly id: string; readonly causesMovement: boolean },
  ): void;
  deactivate(transaction: Transaction, input: { readonly id: string }): void;
  /** `statusIds` is non-empty and free of duplicates; kept statuses keep their finality flag. */
  replaceStatusRoute(
    transaction: Transaction,
    input: { readonly documentTypeId: string; readonly statusIds: readonly string[] },
  ): void;
  setStatusFinality(
    transaction: Transaction,
    input: { readonly documentTypeId: string; readonly statusId: string; readonly isFinal: boolean },
  ): void;
}

/** A document type by id or by the document that has it; what other features call. */
export interface DocumentTypeQuery {
  find(documentTypeId: string): Result<DocumentTypeDto, DocumentTypeNotFound | StorageFailure>;
  findByDocument(documentId: string): Result<DocumentTypeDto, DocumentNotFound | StorageFailure>;
}

/** Screen reads of document types and their routes. */
export interface DocumentTypeReader extends DocumentTypeQuery {
  list(input: {
    readonly includeInactive: boolean;
  }): Result<readonly DocumentTypeDto[], StorageFailure>;
  /** A type with no route, or an unknown type, gives an empty list. */
  listStatuses(input: {
    readonly documentTypeId: string;
    readonly includeInactive: boolean;
  }): Result<readonly DocumentTypeStatusDto[], StorageFailure>;
}
