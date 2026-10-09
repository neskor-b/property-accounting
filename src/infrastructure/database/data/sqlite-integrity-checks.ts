import { readOrStorageFailure } from '../read-or-storage-failure';
import type BetterSqlite3 from 'better-sqlite3';
import { type Result } from '../../../domain/result';
import type { DatabaseIntegrityChecks } from '../../../application/data/ports';
import type { DataFailure } from '../../../application/data/failures';
import type { StructureCheckDto } from '../../../shared/data/contract';
import { readStructureCheck } from './structure-check';

/** Read without writing: the report never fixes anything itself. */
export class SqliteIntegrityChecks implements DatabaseIntegrityChecks {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async checkStructure(): Promise<Result<StructureCheckDto, DataFailure>> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => readStructureCheck(this.sqlite),
    });
  }
}
