import BetterSqlite3 from 'better-sqlite3';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';

/**
 * Databases that descend from one shared base, as the clerks' databases do: `buildBase` makes the
 * base file, `branch` opens a working database copied from it, `writeCopy` seals a `.pabak`
 * copied from it and extended by `fill`. `dispose` removes every folder it created.
 */
export function createBackupCopyFixture() {
  const folders: string[] = [];
  const open: DatabaseContext[] = [];

  const folder = (purpose: string) => {
    const path = mkdtempSync(join(tmpdir(), `merge-fixture-${purpose}-`));
    folders.push(path);
    return path;
  };

  return {
    folder,

    buildBase(fill: (sqlite: BetterSqlite3.Database) => void): string {
      const path = join(folder('base'), 'base.sqlite');
      const context = openDatabase(path);
      fill(context.sqlite);
      context.close();
      return path;
    },

    branch(basePath: string, fill: (sqlite: BetterSqlite3.Database) => void = () => undefined) {
      const path = join(folder('working'), 'working.sqlite');
      copyFileSync(basePath, path);
      const context = openDatabase(path);
      open.push(context);
      fill(context.sqlite);
      return context;
    },

    writeCopy(
      basePath: string,
      name: string,
      fill: (sqlite: BetterSqlite3.Database) => void = () => undefined,
    ): string {
      const workPath = join(folder('copy-work'), 'copy.sqlite');
      copyFileSync(basePath, workPath);
      const context = openDatabase(workPath);
      fill(context.sqlite);
      const body = context.sqlite.serialize();
      context.close();
      const path = join(folder('copy'), name);
      writeFileSync(
        path,
        encodeBackupContainer({
          schemaStamp: SCHEMA_STAMP,
          createdAt: '2026-11-01T10:00:00.000Z',
          body,
        }),
      );
      return path;
    },

    dispose(): void {
      while (open.length > 0) {
        open.pop()!.close();
      }
      while (folders.length > 0) {
        rmSync(folders.pop()!, { recursive: true, force: true });
      }
    },
  };
}
