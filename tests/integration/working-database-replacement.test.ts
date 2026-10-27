import BetterSqlite3 from 'better-sqlite3';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateBackup } from '../../src/application/data/create-backup';
import { ReplaceWorkingDatabase } from '../../src/application/data/replace-working-database';
import { SqliteDatabaseSnapshotGateway } from '../../src/infrastructure/backup/sqlite-database-snapshot-gateway';
import { encodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SqliteWorkingDatabaseReplacement } from '../../src/infrastructure/backup/sqlite-working-database-replacement';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { isSupportedSchemaStamp } from '../../src/infrastructure/database/schema-migrations';
import { createSchema5Database } from '../support/schema-5-database';

const contexts: DatabaseContext[] = [];
const directories: string[] = [];

function temporaryDirectory(purpose: string): string {
  const directory = mkdtempSync(join(tmpdir(), `property-accounting-${purpose}-`));
  directories.push(directory);
  return directory;
}

function openWorkingDatabase(): { context: DatabaseContext; path: string } {
  const path = join(temporaryDirectory('working'), 'property-accounting.sqlite');
  const context = openDatabase(path);
  contexts.push(context);
  context.sqlite
    .prepare('INSERT INTO locations (id, name) VALUES (?, ?)')
    .run('location-1', 'Склад №1');
  return { context, path };
}

function snapshotsFor(context: DatabaseContext) {
  return new SqliteDatabaseSnapshotGateway(
    context.sqlite,
    temporaryDirectory('snapshots'),
    SCHEMA_STAMP,
    () => new Date('2026-09-08T09:00:00.000Z'),
  );
}

function replacementFor(input: { readonly context: DatabaseContext; readonly path: string }) {
  const closeWorkingDatabase = vi.fn(() => input.context.close());
  const replacement = new SqliteWorkingDatabaseReplacement(
    input.path,
    isSupportedSchemaStamp,
    closeWorkingDatabase,
  );
  return { replacement, closeWorkingDatabase };
}

function backupOf(context: DatabaseContext, destination: string) {
  return new CreateBackup(snapshotsFor(context)).execute({ destinationPath: destination });
}

afterEach(() => {
  for (const context of contexts.splice(0)) context.close();
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe('working database replacement', () => {
  it('restores a container over the working database and leaves no sidecar files', async () => {
    const source = openWorkingDatabase();
    const container = join(temporaryDirectory('destination'), 'копія.pabak');
    expect(await backupOf(source.context, container)).toMatchObject({ ok: true });

    const target = openWorkingDatabase();
    target.context.sqlite.prepare('DELETE FROM locations').run();
    const { replacement, closeWorkingDatabase } = replacementFor(target);
    const copyDestination = join(temporaryDirectory('chosen'), 'перед-відновленням.pabak');

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({
      source: {
        kind: 'BACKUP_CONTAINER',
        containerPath: container,
        emergencyCopyDestinationPath: copyDestination,
      },
    });

    expect(result).toMatchObject({
      ok: true,
      value: { emergencyCopy: { path: copyDestination } },
    });
    expect(existsSync(copyDestination)).toBe(true);
    expect(
      readdirSync(dirname(target.path)).filter((name) =>
        name.startsWith('property-accounting-before-replacement-'),
      ),
    ).toEqual([]);
    expect(closeWorkingDatabase).toHaveBeenCalledOnce();
    expect(existsSync(`${target.path}-wal`)).toBe(false);
    expect(existsSync(`${target.path}-shm`)).toBe(false);

    const restored = new BetterSqlite3(target.path, { readonly: true });
    try {
      expect(restored.prepare('SELECT name FROM locations').all()).toEqual([{ name: 'Склад №1' }]);
    } finally {
      restored.close();
    }
  });

  it('leaves no .pabak beside the working database when the copy is declined', async () => {
    const source = openWorkingDatabase();
    const container = join(temporaryDirectory('destination'), 'копія.pabak');
    await backupOf(source.context, container);
    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({
      source: {
        kind: 'BACKUP_CONTAINER',
        containerPath: container,
        emergencyCopyDestinationPath: null,
      },
    });

    expect(result).toEqual({ ok: true, value: { emergencyCopy: null } });
    expect(readdirSync(dirname(target.path)).filter((name) => name.endsWith('.pabak'))).toEqual([]);
  });

  it('writes the emergency copy at the destination chosen for a fresh database', async () => {
    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);
    const destination = join(temporaryDirectory('destination'), 'копія-перед-новою.pabak');

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({
      source: { kind: 'EMPTY_DATABASE', emergencyCopyDestinationPath: destination },
    });

    expect(result).toMatchObject({
      ok: true,
      value: { emergencyCopy: { path: destination, structure: 'VERIFIED' } },
    });
    expect(existsSync(destination)).toBe(true);
    expect(readFileSync(destination).subarray(0, 1).toString()).toBe('{');
  });

  it('creates a fresh database without an emergency copy when none is requested', async () => {
    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({ source: { kind: 'EMPTY_DATABASE', emergencyCopyDestinationPath: null } });

    expect(result).toEqual({ ok: true, value: { emergencyCopy: null } });
  });

  it('starts an empty database with the current schema and no accounting rows', async () => {
    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);

    await new ReplaceWorkingDatabase(replacement, snapshotsFor(target.context)).execute({
      source: { kind: 'EMPTY_DATABASE', emergencyCopyDestinationPath: null },
    });

    const fresh = new BetterSqlite3(target.path, { readonly: true });
    try {
      expect(fresh.prepare('SELECT COUNT(*) AS total FROM locations').get()).toEqual({ total: 0 });
      expect(fresh.prepare('SELECT COUNT(*) AS total FROM app_metadata').get()).toEqual({
        total: 1,
      });
    } finally {
      fresh.close();
    }
  });

  it('refuses a file that is not a backup container', async () => {
    const target = openWorkingDatabase();
    const foreign = join(temporaryDirectory('foreign'), 'лист.pdf');
    writeFileSync(foreign, Buffer.from('%PDF-1.7 not a backup'));
    const { replacement, closeWorkingDatabase } = replacementFor(target);

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({
      source: {
        kind: 'BACKUP_CONTAINER',
        containerPath: foreign,
        emergencyCopyDestinationPath: null,
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'RESTORE_NOT_A_BACKUP' } });
    expect(closeWorkingDatabase).not.toHaveBeenCalled();
  });

  it('refuses a container whose body was tampered with', async () => {
    const source = openWorkingDatabase();
    const container = join(temporaryDirectory('destination'), 'копія.pabak');
    await backupOf(source.context, container);
    const bytes = readFileSync(container);
    bytes[bytes.byteLength - 1] ^= 0xff;
    writeFileSync(container, bytes);

    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({
      source: {
        kind: 'BACKUP_CONTAINER',
        containerPath: container,
        emergencyCopyDestinationPath: null,
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'RESTORE_CHECKSUM_MISMATCH' } });
  });

  it('refuses a container stamped with another schema version', async () => {
    const source = openWorkingDatabase();
    const container = join(temporaryDirectory('destination'), 'копія.pabak');
    await backupOf(source.context, container);

    const target = openWorkingDatabase();
    const replacement = new SqliteWorkingDatabaseReplacement(
      target.path,
      (stamp) => stamp === SCHEMA_STAMP + 1,
      () => target.context.close(),
    );

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({
      source: {
        kind: 'BACKUP_CONTAINER',
        containerPath: container,
        emergencyCopyDestinationPath: null,
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'RESTORE_SCHEMA_MISMATCH' } });
  });

  it('migrates a stamp-5 backup in the candidate before it is verified', async () => {
    const directory = temporaryDirectory('stamp-5');
    const sourcePath = join(directory, 'old.sqlite');
    const old = new BetterSqlite3(sourcePath);
    createSchema5Database(old);
    old.close();
    const containerPath = join(directory, 'old.pabak');
    writeFileSync(
      containerPath,
      encodeBackupContainer({
        schemaStamp: 5,
        createdAt: '2026-10-19',
        body: readFileSync(sourcePath),
      }),
    );
    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);

    const candidate = await replacement.prepareCandidate({
      kind: 'BACKUP_CONTAINER',
      containerPath,
      emergencyCopyDestinationPath: null,
    });

    expect(candidate.ok).toBe(true);
    if (!candidate.ok) return;
    const migrated = new BetterSqlite3(candidate.value.path, { readonly: true });
    try {
      expect(
        migrated.prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'").get(),
      ).toEqual({ value: String(SCHEMA_STAMP) });
    } finally {
      migrated.close();
    }
    // Replays every migration step on disk; the Windows CI runner needs far more than the 5 s default.
  }, 30_000);
});
