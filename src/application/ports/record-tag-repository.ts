import type { TagLabel } from '../../domain/tags';

export type RecordTagKind = 'DOCUMENT' | 'OPERATION';

export type RecordTagTarget = {
  readonly kind: RecordTagKind;
  readonly recordId: string;
};

export type RecordTagError = {
  readonly code: 'DOCUMENT_NOT_FOUND' | 'OPERATION_NOT_FOUND' | 'STORAGE_FAILURE';
  readonly message: string;
};

export interface RecordTagRepository<Transaction> {
  targetExists(input: {
    readonly transaction: Transaction;
    readonly target: RecordTagTarget;
  }): boolean;
  replaceTags(input: {
    readonly transaction: Transaction;
    readonly target: RecordTagTarget;
    readonly labels: readonly TagLabel[];
  }): void;
}
