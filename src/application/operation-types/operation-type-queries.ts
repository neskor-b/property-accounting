import type { Result } from '../../domain/result';
import type { OperationTypeDto } from '../../shared/operation-types/contract';
import type { StorageFailure } from '../storage-failure';
import type { OperationTypeReader } from './ports';

/** Screen reads of operation types; never writes. */
export class OperationTypeQueries {
  public constructor(private readonly reader: OperationTypeReader) {}

  /** Active types only unless `includeInactive`, ordered by name. */
  public list(input: {
    includeInactive: boolean;
  }): Promise<Result<readonly OperationTypeDto[], StorageFailure>> {
    return Promise.resolve(this.reader.list(input));
  }
}
