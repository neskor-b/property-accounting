import type { ReferenceDto, ReferenceKind } from '../../shared/references/contract';

/**
 * Looks up one reference record by kind and id, for the features that check a newly chosen value
 * before saving it (inventory, documents, export). `null` means no such record.
 */
export interface ReferenceQuery {
  get(kind: ReferenceKind, id: string): Promise<ReferenceDto | null>;
}

/** A newly chosen reference value that is deactivated or absent; the consumer's failure carries it. */
export type ReferenceInactiveError = {
  readonly code: 'REFERENCE_INACTIVE';
  readonly message: string;
  readonly referenceType: ReferenceKind;
  readonly referenceId: string;
};
