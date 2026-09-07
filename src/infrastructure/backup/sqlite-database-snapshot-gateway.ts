import BetterSqlite3 from 'better-sqlite3';
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { err, ok, type Result } from '../../domain/result';
import type {
  BackupReceipt,
  DatabaseSnapshot,
  DatabaseSnapshotGateway,
  MaintenanceError,
  StructureCheckDto,
} from '../../application/ports/database-maintenance';
import { readStructureCheck } from '../database/structure-check';
import { encodeBackupContainer } from './backup-container';

const SNAPSHOT_DIRECTORY_PREFIX = 'property-accounting-backup-';
const SNAPSHOT_FILE_NAME = 'snapshot.sqlite';

function storageFailure(): MaintenanceError {
  return { code: 'STORAGE_FAILURE', message: 'Не вдалося виконати операцію з даними' };
}

function destinationUnwritable(): MaintenanceError {
  return {
    code: 'BACKUP_DESTINATION_UNWRITABLE',
    message: 'Не вдалося записати копію в обрану теку. Оберіть іншу теку або перевірте права доступу',
  };
}

/**
 * Знімок робиться онлайн-механізмом SQLite, а не копіюванням активного файла:
 * `.backup()` віддає один консолідований файл, тож `-wal` і `-shm` із копією
 * не подорожують (§10). Робоча база в цьому шляху лише читається.
 */
export class SqliteDatabaseSnapshotGateway implements DatabaseSnapshotGateway {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly temporaryDirectory: string,
    private readonly schemaStamp: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async createSnapshot(): Promise<Result<DatabaseSnapshot, MaintenanceError>> {
    try {
      const directory = mkdtempSync(join(this.temporaryDirectory, SNAPSHOT_DIRECTORY_PREFIX));
      const path = join(directory, SNAPSHOT_FILE_NAME);
      await this.sqlite.backup(path);
      return ok({ path, directory, byteLength: statSync(path).size });
    } catch {
      return err(storageFailure());
    }
  }

  public async verifySnapshot(
    snapshot: DatabaseSnapshot,
  ): Promise<Result<StructureCheckDto, MaintenanceError>> {
    let connection: BetterSqlite3.Database | undefined;
    try {
      connection = new BetterSqlite3(snapshot.path, { readonly: true });
      return ok(readStructureCheck(connection));
    } catch {
      return err(storageFailure());
    } finally {
      connection?.close();
    }
  }

  /**
   * Тимчасовий файл лежить у теці призначення, а не в системній: `rename`
   * між томами не є атомарним і просто падає.
   */
  public async sealSnapshot(input: {
    readonly snapshot: DatabaseSnapshot;
    readonly destinationPath: string;
  }): Promise<Result<BackupReceipt, MaintenanceError>> {
    const partPath = `${input.destinationPath}.part`;
    const createdAt = this.now().toISOString();
    try {
      const body = readFileSync(input.snapshot.path);
      writeFileSync(
        partPath,
        encodeBackupContainer({ schemaStamp: this.schemaStamp, createdAt, body }),
      );
      renameSync(partPath, input.destinationPath);
      return ok({
        path: input.destinationPath,
        byteLength: statSync(input.destinationPath).size,
        createdAt,
        schemaStamp: this.schemaStamp,
      });
    } catch {
      rmSync(partPath, { force: true });
      return err(destinationUnwritable());
    }
  }

  public async discardSnapshot(snapshot: DatabaseSnapshot): Promise<void> {
    rmSync(snapshot.directory, { recursive: true, force: true });
  }
}
