import type { Result } from '../../domain/result';
import type { StorageFailure } from '../storage-failure';
import type { ReferenceDto, ReferenceKind } from '../../shared/references/contract';

/**
 * Looks up one reference record by kind and id, for export labels. `null` means no such record;
 * unavailable storage is a typed failure, while programming defects propagate.
 */
export interface ReferenceQuery {
  get(kind: ReferenceKind, id: string): Promise<Result<ReferenceDto | null, StorageFailure>>;
}

/** A newly chosen reference value that is deactivated or absent; the consumer's failure carries it. */
export type ReferenceInactiveError = {
  readonly code: 'REFERENCE_INACTIVE';
  readonly message: string;
  readonly referenceType: ReferenceKind;
  readonly referenceId: string;
};
