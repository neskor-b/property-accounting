import type BetterSqlite3 from 'better-sqlite3';
import { err, ok, type Result } from '../../domain/result';
import type {
  DatabaseIntegrityChecks,
  MaintenanceError,
  StructureCheckDto,
} from '../../application/ports/database-maintenance';
import { readStructureCheck } from './structure-check';

/** Read without writing: the report never fixes anything itself. */
export class SqliteIntegrityChecks implements DatabaseIntegrityChecks {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async checkStructure(): Promise<Result<StructureCheckDto, MaintenanceError>> {
    try {
      return ok(readStructureCheck(this.sqlite));
    } catch {
      return err({
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося виконати операцію з даними',
      });
    }
  }
}
