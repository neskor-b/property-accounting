import type { TagLabel } from '../../domain/record-tags/tags';

export type RecordTagKind = 'DOCUMENT' | 'OPERATION';

/** The record a label list belongs to. */
export type RecordTagTarget = {
  readonly kind: RecordTagKind;
  readonly recordId: string;
};

/** Writes the label list of a document or an operation; both kinds share one shape. */
export interface RecordTagWriter<Transaction> {
  targetExists(transaction: Transaction, input: { readonly target: RecordTagTarget }): boolean;
  /** Makes the record's labels exactly `labels`, in order. */
  replaceTags(
    transaction: Transaction,
    input: { readonly target: RecordTagTarget; readonly labels: readonly TagLabel[] },
  ): void;
}
