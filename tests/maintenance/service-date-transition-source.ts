import BetterSqlite3 from 'better-sqlite3';
import { existsSync, linkSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { err, type Result } from '../../src/domain/result';
import type {
  ServiceDateTransitionError,
  ServiceDateTransitionReceipt,
} from '../../src/application/ports/service-date-transition';
import { TransitionServiceDateShares } from '../../src/application/use-cases/data/transition-service-date-shares';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { SqliteServiceDateTransitionRepository } from '../../src/infrastructure/database/sqlite-service-date-transition';
import { encodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';

/** Online-snapshots a readonly SQLite source (including WAL) into a fresh private candidate.
 * Publishes a sealed .pabak only after transaction, integrity, references, replay and holder totals pass.
 * Existing output paths are refused, including the final atomic exclusive-create race.
 */
export async function transitionServiceDateSource(input: {
  readonly sourcePath: string;
  readonly outputPath: string;
}): Promise<Result<ServiceDateTransitionReceipt, ServiceDateTransitionError>> {
  let scratch: string | undefined;
  let source: BetterSqlite3.Database | undefined;
  let candidate: BetterSqlite3.Database | undefined;
  try {
    if (existsSync(input.outputPath) || !input.outputPath.endsWith('.pabak'))
      return err({
        code: 'TRANSITION_STORAGE_FAILURE',
        message: 'Вкажіть новий файл резервної копії .pabak; наявні файли не перезаписуються',
      });
    source = new BetterSqlite3(input.sourcePath, { readonly: true, fileMustExist: true });
    scratch = mkdtempSync(join(dirname(input.outputPath), '.service-date-transition-'));
    const candidatePath = join(scratch, 'candidate.sqlite');
    await source.backup(candidatePath);
    source.close();
    source = undefined;
    candidate = new BetterSqlite3(candidatePath, { fileMustExist: true });
    candidate.pragma('foreign_keys=ON');
    const result = await new TransitionServiceDateShares(
      new SqliteTransactionRunner(candidate),
      new SqliteServiceDateTransitionRepository(),
    ).execute();
    if (!result.ok) return result;
    // Serialize from SQLite itself so a candidate's journal mode never omits live WAL pages.
    const body = candidate.serialize();
    candidate.close();
    candidate = undefined;
    const sealedPath = join(scratch, 'verified.pabak');
    writeFileSync(
      sealedPath,
      encodeBackupContainer({
        schemaStamp: SCHEMA_STAMP,
        createdAt: new Date().toISOString(),
        body,
      }),
      { flag: 'wx' },
    );
    linkSync(sealedPath, input.outputPath);
    return result;
  } catch (error) {
    if (error instanceof BetterSqlite3.SqliteError || (error instanceof Error && 'code' in error)) {
      return err({
        code: 'TRANSITION_STORAGE_FAILURE',
        message: 'Не вдалося створити перевірену копію; джерело не змінено',
      });
    }
    throw error;
  } finally {
    if (candidate?.open) candidate.close();
    if (source?.open) source.close();
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
}
