import type { CatalogRecordKind, ReferenceLinkDto } from '../../shared/references/contract';

/** Reads what links to a catalog record; the single definition of "in use". */
export interface ReferenceUsageReader<Transaction> {
  /** An empty array means the record is unused. */
  linksOf(
    transaction: Transaction,
    input: { readonly kind: CatalogRecordKind; readonly id: string },
  ): readonly ReferenceLinkDto[];
}

/** Physical deletion of one catalog record; decides nothing. */
export interface ReferenceDeletionWriter<Transaction> {
  exists(
    transaction: Transaction,
    input: { readonly kind: CatalogRecordKind; readonly id: string },
  ): boolean;
  /** Deletes the record's own rows, then the record. No checks. */
  delete(
    transaction: Transaction,
    input: { readonly kind: CatalogRecordKind; readonly id: string },
  ): void;
}
