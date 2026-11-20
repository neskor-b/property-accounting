import type { AggregateDescriptor, MergeSource } from '../../domain/data-merge/merge-model';
import type { ResolvedMerge } from '../../domain/data-merge/resolve-merge';
import type { Result } from '../../domain/result';
import type { MergeFailure } from './failures';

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

/** A backup copy read into memory; `source.id` is the file path. */
export type LoadedMergeSource = {
  readonly source: MergeSource;
  /** The checksum written in the copy's header; identifies the exact content that was analysed. */
  readonly checksum: string;
  readonly byteLength: number;
  readonly createdAt: string;
};

/** Reads a `.pabak` file for the merge. The file itself is never modified. */
export interface MergeSourceReader {
  read(path: string): Promise<Result<LoadedMergeSource, MergeFailure>>;
}
