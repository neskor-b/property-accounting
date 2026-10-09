import type BetterSqlite3 from 'better-sqlite3';
import type { OperationTypeReader } from '../../../application/operation-types/ports';
import { err, ok } from '../../../domain/result';
import { readOrStorageFailure } from '../read-or-storage-failure';
import { selectOperationType, selectOperationTypes } from './select-operation-types';

/** SQLite `OperationTypeReader`; a storage error becomes `StorageFailure`. */
export class SqliteOperationTypeReader implements OperationTypeReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public find(operationTypeId: string) {
    const read = readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => selectOperationType(this.sqlite, operationTypeId),
    });
    if (!read.ok) return read;
    return read.value === null
      ? err({
          code: 'OPERATION_TYPE_NOT_FOUND' as const,
          message: 'Тип операції не знайдено',
          operationTypeId,
        })
      : ok(read.value);
  }

  public list(input: { readonly includeInactive: boolean }) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => selectOperationTypes(this.sqlite, input.includeInactive),
    });
  }
}
