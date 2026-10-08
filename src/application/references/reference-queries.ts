import type { Result } from '../../domain/result';
import type { SqliteReferenceStore } from '../../infrastructure/database/references/sqlite-reference-store';
import type { ReferenceDto, ReferenceKind } from '../../shared/references/contract';
import type { StorageFailure } from '../storage-failure';

/** Screen reads of the reference catalogs; never writes. Tier 3: calls the store directly. */
export class ReferenceQueries {
  public constructor(private readonly store: Pick<SqliteReferenceStore, 'list'>) {}

  /** Records of `kind` ordered by name; deactivated ones only when `includeInactive`. */
  public list(input: {
    readonly kind: ReferenceKind;
    readonly includeInactive: boolean;
  }): Promise<Result<readonly ReferenceDto[], StorageFailure>> {
    return Promise.resolve(this.store.list(input));
  }
}
