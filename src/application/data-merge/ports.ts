import type { AggregateDescriptor, MergeSource } from '../../domain/data-merge/merge-model';
import type { ResolvedMerge } from '../../domain/data-merge/resolve-merge';

/**
 * Storage of the working database for the backup merge. It never opens a
 * transaction and never catches: the use case owns the transaction, and a
 * storage exception propagates to it.
 */
export interface MergeStore<Transaction> {
  /** Aggregate descriptors of every merged table; the same list for the whole process. */
  descriptors(): readonly AggregateDescriptor[];
  /** Every registered table of the working database as rows; sees the state inside an open transaction. */
  readWorking(): MergeSource;
  /**
   * Applies a resolved merge: redirects references, deletes losing records,
   * then replaces or inserts whole aggregates. Never touches `balances`.
   */
  apply(transaction: Transaction, resolved: ResolvedMerge): void;
  /** Dangling references as readable lines; empty means every reference holds. */
  checkReferences(transaction: Transaction): readonly string[];
}
