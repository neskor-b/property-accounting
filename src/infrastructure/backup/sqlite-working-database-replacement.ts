import BetterSqlite3 from 'better-sqlite3';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { err, ok, type Result } from '../../domain/result';
import type {
  DatabaseCandidate,
  ReplacementSource,
  WorkingDatabaseReplacement,
} from '../../application/data/ports';
import type { DataFailure } from '../../application/data/failures';
import type { StructureCheckDto } from '../../shared/data/contract';
import { openDatabase } from '../database/connection';
import { readStructureCheck } from '../database/data/structure-check';
import {
  BACKUP_FILE_EXTENSION,
  decodeBackupContainer,
  type BackupDecodeFailure,
} from './backup-container';

const CANDIDATE_FILE_NAME = 'property-accounting.candidate.sqlite';
const REPLACED_FILE_NAME = 'property-accounting.replaced.sqlite';
const SIDECAR_SUFFIXES = ['-wal', '-shm'] as const;

function storageFailure(): DataFailure {
  return { code: 'STORAGE_FAILURE', message: 'Не вдалося виконати операцію з даними' };
}

function interrupted(): DataFailure {
  return {
    code: 'REPLACEMENT_INTERRUPTED',
    message:
      'Заміну не виконано: файл бази не вдалося підмінити. Дані лишились без змін, застосунок треба перезапустити',
  };
}

/** Every codec failure reason has its own sentence: the user must know what to do next. */
function decodeFailure(failure: BackupDecodeFailure): DataFailure {
  switch (failure.reason) {
    case 'NOT_A_BACKUP':
      return {
        code: 'RESTORE_NOT_A_BACKUP',
        message: `Це не файл резервної копії обліку майна. Оберіть файл із розширенням .${BACKUP_FILE_EXTENSION}`,
      };
    case 'FORMAT_TOO_NEW':
      return {
        code: 'RESTORE_FORMAT_TOO_NEW',
        message: 'Копію створено новішою версією застосунку. Оновіть застосунок, щоб її відновити',
      };
    case 'CHECKSUM_MISMATCH':
      return {
        code: 'RESTORE_CHECKSUM_MISMATCH',
        message: 'Файл копії пошкоджено: контрольна сума не збігається з умістом',
      };
    case 'SCHEMA_MISMATCH':
      return {
        code: 'RESTORE_SCHEMA_MISMATCH',
        message:
          'Копія несумісна з цією версією застосунку. Її не можна відновити — можна почати з нової бази',
      };
  }
}

/**
 * The file part of the replacement. The candidate and the old file moved aside lie next to
 * the working database: `rename` across volumes is not atomic (decision 88). The connection
 * is closed only before the swap, and a failed swap is rolled back (decision 85).
 */
export class SqliteWorkingDatabaseReplacement implements WorkingDatabaseReplacement {
  public constructor(
    private readonly databasePath: string,
    private readonly supportsSchemaStamp: (stamp: number) => boolean,
    private readonly closeWorkingDatabase: () => void,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async prepareCandidate(
    source: ReplacementSource,
  ): Promise<Result<DatabaseCandidate, DataFailure>> {
    const path = this.pathBeside(CANDIDATE_FILE_NAME);
    this.removeWithSidecars(path);

    if (source.kind === 'EMPTY_DATABASE') {
      try {
        openDatabase(path).close();
        this.removeSidecars(path);
        return ok({ path });
      } catch {
        return err(storageFailure());
      }
    }

    let container: Buffer;
    try {
      container = readFileSync(source.containerPath);
    } catch {
      return err(storageFailure());
    }

    const decoded = decodeBackupContainer(container, {
      supportsSchemaStamp: this.supportsSchemaStamp,
    });
    if (!decoded.ok) {
      return err(decodeFailure(decoded.error));
    }

    try {
      writeFileSync(path, decoded.value.body);
    } catch {
      return err(storageFailure());
    }

    // Opening applies the forward migrations; a body that cannot be migrated is a schema mismatch.
    try {
      openDatabase(path).close();
      this.removeSidecars(path);
      return ok({ path });
    } catch {
      this.removeWithSidecars(path);
      return err(
        decodeFailure({ reason: 'SCHEMA_MISMATCH', schemaStamp: decoded.value.header.schemaStamp }),
      );
    }
  }

  public async verifyCandidate(
    candidate: DatabaseCandidate,
  ): Promise<Result<StructureCheckDto, DataFailure>> {
    let connection: BetterSqlite3.Database | undefined;
    try {
      connection = new BetterSqlite3(candidate.path, { readonly: true });
      return ok(readStructureCheck(connection));
    } catch {
      return err(storageFailure());
    } finally {
      connection?.close();
    }
  }

  public emergencyCopyPath(): string {
    const stamp = this.now().toISOString().replace(/[:.]/g, '-');
    return this.pathBeside(
      `property-accounting-before-replacement-${stamp}.${BACKUP_FILE_EXTENSION}`,
    );
  }

  public async swapWorkingDatabase(
    candidate: DatabaseCandidate,
  ): Promise<Result<null, DataFailure>> {
    const replacedPath = this.pathBeside(REPLACED_FILE_NAME);
    this.closeWorkingDatabase();

    try {
      rmSync(replacedPath, { force: true });
      if (existsSync(this.databasePath)) {
        renameSync(this.databasePath, replacedPath);
      }
    } catch {
      return err(interrupted());
    }

    try {
      renameSync(candidate.path, this.databasePath);
    } catch {
      if (existsSync(replacedPath)) {
        renameSync(replacedPath, this.databasePath);
      }
      return err(interrupted());
    }

    this.removeSidecars(this.databasePath);
    rmSync(replacedPath, { force: true });
    return ok(null);
  }

  public async discardCandidate(candidate: DatabaseCandidate): Promise<void> {
    this.removeWithSidecars(candidate.path);
  }

  private pathBeside(fileName: string): string {
    return join(dirname(this.databasePath), fileName);
  }

  private removeSidecars(path: string): void {
    for (const suffix of SIDECAR_SUFFIXES) {
      rmSync(`${path}${suffix}`, { force: true });
    }
  }

  private removeWithSidecars(path: string): void {
    rmSync(path, { force: true });
    this.removeSidecars(path);
  }
}
