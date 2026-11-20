import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { MergeFailure } from '../../application/data-merge/failures';
import type { LoadedMergeSource, MergeSourceReader } from '../../application/data-merge/ports';
import { storageFailure } from '../../application/storage-failure';
import { err, ok, type Result } from '../../domain/result';
import { openDatabase } from '../database/connection';
import { readMergeSource } from '../database/data-merge/read-merge-source';
import { readStructureCheck } from '../database/data/structure-check';
import { decodeBackupContainer, type BackupDecodeFailure } from './backup-container';

/**
 * Reads a `.pabak` copy for the merge. The copy is unpacked into a private
 * folder inside `temporaryDirectory`, opened there (which applies the forward
 * migrations of an older supported schema) and read into memory; the folder is
 * removed on every path. The copy file itself is only read. A structurally
 * damaged copy is refused; every failure names the file.
 */
export class SqliteMergeSourceReader implements MergeSourceReader {
  public constructor(
    private readonly options: {
      readonly temporaryDirectory: string;
      readonly supportsSchemaStamp: (stamp: number) => boolean;
    },
  ) {}

  public async read(path: string): Promise<Result<LoadedMergeSource, MergeFailure>> {
    const name = basename(path);

    let container: Buffer;
    try {
      container = readFileSync(path);
    } catch {
      return err(invalid(path, `Не вдалося прочитати файл «${name}»`));
    }

    const decoded = decodeBackupContainer(container, {
      supportsSchemaStamp: this.options.supportsSchemaStamp,
    });
    if (!decoded.ok) {
      return err(decodeFailure(decoded.error, path, name));
    }

    const workFolder = mkdtempSync(join(this.options.temporaryDirectory, 'merge-source-'));
    try {
      const databasePath = join(workFolder, 'copy.sqlite');
      writeFileSync(databasePath, decoded.value.body);

      let context: ReturnType<typeof openDatabase>;
      try {
        context = openDatabase(databasePath);
      } catch {
        return err(unsupported(path, name));
      }
      try {
        const structure = readStructureCheck(context.sqlite);
        if (structure.pages.status !== 'OK' || structure.references.status !== 'OK') {
          return err(
            invalid(path, `Копію «${name}» пошкоджено: структура бази не пройшла перевірку`),
          );
        }
        return ok({
          source: readMergeSource(context.sqlite, path),
          checksum: decoded.value.header.checksum.value,
          byteLength: container.byteLength,
          createdAt: decoded.value.header.createdAt,
        });
      } catch {
        return err(storageFailure);
      } finally {
        context.close();
      }
    } catch {
      return err(storageFailure);
    } finally {
      rmSync(workFolder, { recursive: true, force: true });
    }
  }
}

function invalid(path: string, message: string): MergeFailure {
  return { code: 'MERGE_SOURCE_INVALID', message, path };
}

function unsupported(path: string, name: string): MergeFailure {
  return {
    code: 'MERGE_SCHEMA_UNSUPPORTED',
    message: `Копія «${name}» несумісна з цією версією застосунку, її не можна обʼєднати`,
    path,
  };
}

/** Every codec failure reason has its own sentence: the user must know what to do with the file. */
function decodeFailure(failure: BackupDecodeFailure, path: string, name: string): MergeFailure {
  switch (failure.reason) {
    case 'NOT_A_BACKUP':
      return invalid(path, `Файл «${name}» не є резервною копією обліку майна`);
    case 'FORMAT_TOO_NEW':
      return invalid(
        path,
        `Копію «${name}» створено новішою версією застосунку. Оновіть застосунок`,
      );
    case 'CHECKSUM_MISMATCH':
      return invalid(path, `Файл «${name}» пошкоджено: контрольна сума не збігається з умістом`);
    case 'SCHEMA_MISMATCH':
      return unsupported(path, name);
  }
}
