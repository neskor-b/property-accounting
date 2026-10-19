import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fs from 'node:fs';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { createSchema5Database } from '../support/schema-5-database';
import { openDatabase } from '../../src/infrastructure/database/connection';
import { recoverStartupDatabase } from '../../src/infrastructure/backup/startup-database-recovery';
import { encodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { openStartupDatabase, type StartupDatabaseDialogs } from '../../src/main/startup-database';

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  return { ...original, renameSync: vi.fn(original.renameSync), rmSync: vi.fn(original.rmSync) };
});

const directories: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(fs.renameSync).mockReset();
  vi.mocked(fs.rmSync).mockReset();
  directories.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true }));
});

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'startup-recovery-'));
  directories.push(directory);
  const path = join(directory, 'working.sqlite');
  const old = new BetterSqlite3(path);
  old.exec(
    "CREATE TABLE app_metadata (key TEXT PRIMARY KEY, value TEXT); INSERT INTO app_metadata VALUES ('schema_stamp', '3'); CREATE TABLE legacy_records (name TEXT); INSERT INTO legacy_records VALUES ('Збережені дані');",
  );
  old.close();
  return { directory, path };
}

describe('startup database recovery', () => {
  it('returns a recoverable failure when temporary-file cleanup is denied', () => {
    const { path } = fixture();
    vi.mocked(fs.rmSync).mockImplementationOnce(() => {
      throw new Error('permission denied');
    });
    expect(() =>
      recoverStartupDatabase({ databasePath: path, source: { kind: 'SQLITE_DATABASE', path } }),
    ).not.toThrow();
  });

  it('opens a compatible working database without offering replacement', () => {
    const { path, directory } = fixture();
    const compatible = join(directory, 'current.sqlite');
    openDatabase(compatible).close();
    const context = openStartupDatabase(compatible, {
      chooseRecovery: () => {
        throw new Error('unexpected recovery');
      },
      chooseDatabase: () => undefined,
      showPreservedDatabase: () => undefined,
    });
    expect(context).toBeDefined();
    expect(existsSync(path)).toBe(true);
    context?.close();
  });

  it.each(['old', 'damaged'])('refuses a %s backup without replacing old data', (kind) => {
    const { path, directory } = fixture();
    const original = readFileSync(path);
    const backupPath = join(directory, 'source.pabak');
    const container = encodeBackupContainer({
      schemaStamp: kind === 'old' ? 4 : SCHEMA_STAMP,
      createdAt: '2026-10-06',
      body: original,
    });
    if (kind === 'damaged') container[container.length - 1] ^= 1;
    writeFileSync(backupPath, container);
    const result = recoverStartupDatabase({
      databasePath: path,
      source: { kind: 'BACKUP_CONTAINER', path: backupPath },
    });
    expect(result.ok).toBe(false);
    expect(readFileSync(path)).toEqual(original);
  });

  it('restores the original files when installing the candidate fails', async () => {
    const { path } = fixture();
    const original = readFileSync(path);
    writeFileSync(`${path}-wal`, 'old-wal');
    const { renameSync: rename } = await vi.importActual<typeof import('node:fs')>('node:fs');
    vi.mocked(fs.renameSync).mockImplementation((from, to) => {
      if (String(from).includes('startup-candidate-') && to === path)
        throw new Error('disk failure');
      rename(from, to);
    });
    const result = recoverStartupDatabase({
      databasePath: path,
      source: { kind: 'EMPTY_DATABASE' },
    });
    expect(result.ok).toBe(false);
    expect(readFileSync(path)).toEqual(original);
    expect(readFileSync(`${path}-wal`, 'utf8')).toBe('old-wal');
  });

  it('returns an open database after choosing create at startup', () => {
    const { path } = fixture();
    const notices: string[] = [];
    const context = openStartupDatabase(path, {
      chooseRecovery: () => 'CREATE',
      chooseDatabase: () => undefined,
      showPreservedDatabase: (preservedPath) => notices.push(preservedPath),
    });
    expect(context).toBeDefined();
    expect(notices).toHaveLength(1);
    expect(existsSync(notices[0])).toBe(true);
    context?.close();
  });

  it('reoffers recovery after cancellation and an invalid selection', () => {
    const { path, directory } = fixture();
    const choices: ReturnType<StartupDatabaseDialogs['chooseRecovery']>[] = [
      'OPEN',
      'OPEN',
      'CREATE',
    ];
    const sources: ReturnType<StartupDatabaseDialogs['chooseDatabase']>[] = [
      undefined,
      { kind: 'SQLITE_DATABASE', path: join(directory, 'missing.sqlite') },
    ];
    const errors: string[] = [];
    const context = openStartupDatabase(path, {
      chooseRecovery: (message) => {
        errors.push(message);
        return choices.shift() ?? 'EXIT';
      },
      chooseDatabase: () => sources.shift(),
      showPreservedDatabase: () => undefined,
    });
    expect(context).toBeDefined();
    expect(errors).toHaveLength(3);
    expect(errors[1]).toContain('Відкриття скасовано');
    expect(errors[2]).toContain('Поточні дані не змінено');
    context?.close();
  });

  it('leaves old records available when the user exits recovery', () => {
    const { path } = fixture();
    expect(
      openStartupDatabase(path, {
        chooseRecovery: () => 'EXIT',
        chooseDatabase: () => undefined,
        showPreservedDatabase: () => undefined,
      }),
    ).toBeUndefined();
    const old = new BetterSqlite3(path, { readonly: true });
    expect(old.prepare('SELECT name FROM legacy_records').get()).toEqual({
      name: 'Збережені дані',
    });
    old.close();
  });

  it('creates a current database while preserving the old database and sidecars', () => {
    const { path } = fixture();
    const original = readFileSync(path);
    writeFileSync(`${path}-wal`, 'old-wal');
    writeFileSync(`${path}-shm`, 'old-shm');
    const result = recoverStartupDatabase({
      databasePath: path,
      source: { kind: 'EMPTY_DATABASE' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(readFileSync(result.value.preservedPath)).toEqual(original);
    expect(readFileSync(`${result.value.preservedPath}-wal`, 'utf8')).toBe('old-wal');
    expect(existsSync(`${path}-wal`)).toBe(false);
    const current = openDatabase(path);
    expect(current.sqlite.prepare('SELECT COUNT(*) AS count FROM inventory_items').get()).toEqual({
      count: 0,
    });
    current.close();
  });

  it('opens a compatible database including committed changes still in WAL', () => {
    const { path, directory } = fixture();
    const sourcePath = join(directory, 'source.sqlite');
    const source = openDatabase(sourcePath);
    source.sqlite.prepare("INSERT INTO locations (id, name) VALUES ('a', 'Обране місце')").run();
    const result = recoverStartupDatabase({
      databasePath: path,
      source: { kind: 'SQLITE_DATABASE', path: sourcePath },
    });
    expect(result.ok).toBe(true);
    const current = openDatabase(path);
    expect(current.sqlite.prepare('SELECT name FROM locations').get()).toEqual({
      name: 'Обране місце',
    });
    current.close();
    source.close();
  });

  it.each(['old', 'missing', 'corrupt'])(
    'rejects %s candidates without changing the working database',
    (kind) => {
      const { path, directory } = fixture();
      const original = readFileSync(path);
      const sourcePath = kind === 'old' ? path : join(directory, 'candidate.sqlite');
      if (kind === 'corrupt') writeFileSync(sourcePath, 'not sqlite');
      const result = recoverStartupDatabase({
        databasePath: path,
        source: { kind: 'SQLITE_DATABASE', path: sourcePath },
      });
      expect(result.ok).toBe(false);
      expect(readFileSync(path)).toEqual(original);
    },
  );

  it('opens a compatible backup container', () => {
    const { path, directory } = fixture();
    const sourcePath = join(directory, 'source.sqlite');
    openDatabase(sourcePath).close();
    const backupPath = join(directory, 'source.pabak');
    writeFileSync(
      backupPath,
      encodeBackupContainer({
        schemaStamp: SCHEMA_STAMP,
        createdAt: '2026-10-06',
        body: readFileSync(sourcePath),
      }),
    );
    expect(
      recoverStartupDatabase({
        databasePath: path,
        source: { kind: 'BACKUP_CONTAINER', path: backupPath },
      }).ok,
    ).toBe(true);
    openDatabase(path).close();
  });

  function stampOf(path: string): string | undefined {
    const sqlite = new BetterSqlite3(path, { readonly: true });
    try {
      const row = sqlite
        .prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'")
        .get() as { value: string } | undefined;
      return row?.value;
    } finally {
      sqlite.close();
    }
  }

  function stamp5File(directory: string): string {
    const sourcePath = join(directory, 'stamp-5.sqlite');
    const sqlite = new BetterSqlite3(sourcePath);
    createSchema5Database(sqlite);
    sqlite.close();
    return sourcePath;
  }

  it('opens a stamp-5 backup container and stores it migrated', () => {
    const { path, directory } = fixture();
    const backupPath = join(directory, 'stamp-5.pabak');
    writeFileSync(
      backupPath,
      encodeBackupContainer({
        schemaStamp: 5,
        createdAt: '2026-10-19',
        body: readFileSync(stamp5File(directory)),
      }),
    );
    const result = recoverStartupDatabase({
      databasePath: path,
      source: { kind: 'BACKUP_CONTAINER', path: backupPath },
    });
    expect(result.ok).toBe(true);
    expect(stampOf(path)).toBe(String(SCHEMA_STAMP));
  });

  it('opens a stamp-5 SQLite file, stores it migrated and leaves the chosen file at stamp 5', () => {
    const { path, directory } = fixture();
    const sourcePath = stamp5File(directory);
    const result = recoverStartupDatabase({
      databasePath: path,
      source: { kind: 'SQLITE_DATABASE', path: sourcePath },
    });
    expect(result.ok).toBe(true);
    expect(stampOf(path)).toBe(String(SCHEMA_STAMP));
    expect(stampOf(sourcePath)).toBe('5');
  });
});
