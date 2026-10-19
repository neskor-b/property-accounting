import BetterSqlite3 from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { err, ok, type Result } from '../../domain/result';
import { openDatabase } from '../database/connection';
import { SCHEMA_STAMP } from '../database/create-schema';
import { isSupportedSchemaStamp, readSchemaStamp } from '../database/schema-migrations';
import { readStructureCheck } from '../database/data/structure-check';
import { decodeBackupContainer } from './backup-container';

export type StartupDatabaseSource =
  | { readonly kind: 'EMPTY_DATABASE' }
  | { readonly kind: 'SQLITE_DATABASE' | 'BACKUP_CONTAINER'; readonly path: string };

type RecoveryFailure = {
  readonly code: 'INCOMPATIBLE_DATABASE' | 'STORAGE_FAILURE';
  readonly message: string;
};
type RecoveryResult = Result<{ readonly preservedPath: string }, RecoveryFailure>;

/** Whether the file has a stamp `accepts` allows and passes the structure check. */
function verifyDatabase(path: string, accepts: (stamp: number) => boolean): boolean {
  const sqlite = new BetterSqlite3(path, { readonly: true, fileMustExist: true });
  try {
    const stamp = readSchemaStamp(sqlite);
    if (stamp === null || !accepts(stamp)) return false;
    const check = readStructureCheck(sqlite);
    return check.pages.status === 'OK' && check.references.status === 'OK';
  } finally {
    sqlite.close();
  }
}

/** A readonly SQLite snapshot includes committed WAL pages without changing the source. */
function snapshotDatabase(sourcePath: string, candidatePath: string): void {
  const sqlite = new BetterSqlite3(sourcePath, { readonly: true, fileMustExist: true });
  try {
    sqlite.prepare('VACUUM INTO ?').run(candidatePath);
  } finally {
    sqlite.close();
  }
}

type RecoveryInput = {
  readonly databasePath: string;
  readonly source: StartupDatabaseSource;
};

export function recoverStartupDatabase(input: RecoveryInput): RecoveryResult {
  const candidatePath = join(
    dirname(input.databasePath),
    `startup-candidate-${randomUUID()}.sqlite`,
  );
  const preservedPath = join(
    dirname(input.databasePath),
    `property-accounting-before-startup-${randomUUID()}.sqlite`,
  );
  const result = replaceStartupDatabase(input, { candidatePath, preservedPath });
  try {
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${candidatePath}${suffix}`, { force: true });
  } catch {
    return err({
      code: 'STORAGE_FAILURE',
      message: `Не вдалося прибрати тимчасові файли: ${candidatePath}. Якщо заміну виконано, стара база збережена тут: ${preservedPath}. Перезапустіть застосунок.`,
    });
  }
  return result;
}

function replaceStartupDatabase(
  input: RecoveryInput,
  paths: {
    readonly candidatePath: string;
    readonly preservedPath: string;
  },
): RecoveryResult {
  const { candidatePath, preservedPath } = paths;
  const movedSuffixes: string[] = [];
  const incompatible = () =>
    err<RecoveryFailure>({
      code: 'INCOMPATIBLE_DATABASE',
      message:
        'Обрана база несумісна або пошкоджена. Оберіть базу поточної версії чи створіть нову.',
    });
  try {
    if (input.source.kind === 'EMPTY_DATABASE') {
      openDatabase(candidatePath).close();
    } else if (input.source.kind === 'BACKUP_CONTAINER') {
      const decoded = decodeBackupContainer(readFileSync(input.source.path), {
        supportsSchemaStamp: isSupportedSchemaStamp,
      });
      if (!decoded.ok) return incompatible();
      writeFileSync(candidatePath, decoded.value.body, { flag: 'wx' });
      openDatabase(candidatePath).close();
    } else {
      if (!verifyDatabase(input.source.path, isSupportedSchemaStamp)) return incompatible();
      snapshotDatabase(input.source.path, candidatePath);
      openDatabase(candidatePath).close();
    }
    if (!verifyDatabase(candidatePath, (stamp) => stamp === SCHEMA_STAMP)) return incompatible();

    // Keep the original SQLite file together with WAL/SHM: an incompatible schema
    // cannot be safely packed through the current schema's backup use case.
    for (const suffix of ['', '-wal', '-shm']) {
      if (existsSync(`${input.databasePath}${suffix}`)) {
        renameSync(`${input.databasePath}${suffix}`, `${preservedPath}${suffix}`);
        movedSuffixes.push(suffix);
      }
    }
    renameSync(candidatePath, input.databasePath);
    return ok({ preservedPath });
  } catch {
    try {
      for (const suffix of movedSuffixes.reverse()) {
        renameSync(`${preservedPath}${suffix}`, `${input.databasePath}${suffix}`);
      }
    } catch {
      return err({
        code: 'STORAGE_FAILURE',
        message: `Не вдалося завершити заміну. Старі файли збережено тут: ${preservedPath}. Перезапустіть застосунок.`,
      });
    }
    return err({
      code: 'STORAGE_FAILURE',
      message:
        'Не вдалося відкрити або замінити базу. Перевірте файл і доступ до папки. Поточні дані не змінено.',
    });
  }
}
