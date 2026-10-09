import type { DocumentDetails, DocumentInput } from '../../domain/documents/documents';
import type { Result } from '../../domain/result';
import type {
  DocumentCardDto,
  DocumentDto,
  DocumentSearchRequest,
} from '../../shared/documents/contract';
import type { PageDto } from '../../shared/contracts';

import type { StorageFailure } from '../storage-failure';

/** A search whose page bounds `DocumentQueries` has already fixed. */
export type DocumentListQuery = DocumentSearchRequest & {
  readonly limit: number;
  readonly offset: number;
};

/** The pair that identifies a link between two documents, in the order it was made. */
export type DocumentLinkPair = {
  readonly sourceDocumentId: string;
  readonly targetDocumentId: string;
};

/**
 * Writes documents and their links. It applies no rule: the status and register checks, the
 * duplicate warning and the operation count are the commands'. Its reads serve those checks inside
 * a command's transaction. `updated_at` is stamped from the injected clock.
 */
export interface DocumentWriter<Transaction> {
  find(transaction: Transaction, input: { readonly id: string }): DocumentDto | null;
  /** `null` — no such register. */
  findRegister(
    transaction: Transaction,
    input: { readonly id: string },
  ): { readonly isActive: boolean } | null;
  /**
   * Whether the status belongs to the type's route and the type is active. A deactivated status is
   * accepted only when it is the `retained` pair the document already has.
   */
  isStatusAllowed(
    transaction: Transaction,
    input: {
      readonly documentTypeId: string;
      readonly statusId: string;
      readonly retained: { readonly documentTypeId: string; readonly statusId: string } | null;
    },
  ): boolean;
  /** Same type, number and date as another document; a document without a number never matches. */
  hasDuplicate(
    transaction: Transaction,
    input: { readonly details: DocumentDetails; readonly exceptId: string | null },
  ): boolean;
  /** Operations of any state that name the document as their basis. */
  countReferencingOperations(transaction: Transaction, input: { readonly id: string }): number;
  isLinked(transaction: Transaction, input: DocumentLinkPair): boolean;
  insert(
    transaction: Transaction,
    input: { readonly id: string; readonly document: DocumentInput },
  ): void;
  update(
    transaction: Transaction,
    input: { readonly id: string; readonly details: DocumentDetails },
  ): void;
  setStatus(
    transaction: Transaction,
    input: { readonly id: string; readonly statusId: string },
  ): void;
  setSigned(
    transaction: Transaction,
    input: { readonly id: string; readonly isSigned: boolean },
  ): void;
  /** Removes the document's links first, then the document. */
  delete(transaction: Transaction, input: { readonly id: string }): void;
  link(transaction: Transaction, input: DocumentLinkPair): void;
  /** Removes the link in either direction. */
  unlink(transaction: Transaction, input: DocumentLinkPair): void;
}

/** Screen reads of documents. */
export interface DocumentReader {
  list(query: DocumentListQuery): Result<PageDto<DocumentDto>, StorageFailure>;
  /** `null` — no such document. */
  getCard(id: string): Result<DocumentCardDto | null, StorageFailure>;
}
