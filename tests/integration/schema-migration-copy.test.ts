import BetterSqlite3 from 'better-sqlite3';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/infrastructure/database/connection';
import { preserveBeforeSchemaMigration } from '../../src/infrastructure/database/schema-migration-copy';
import { createSchema5Database } from '../support/schema-5-database';

const directories: string[] = [];
afterEach(() => {
  directories.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true }));
});

const now = new Date('2026-10-19T08:00:00.000Z');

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

function stampedDatabase(directory: string, name: string, stamp: string): string {
  const path = join(directory, name);
  const sqlite = new BetterSqlite3(path);
  createSchema5Database(sqlite);
  sqlite.prepare("UPDATE app_metadata SET value = ? WHERE key = 'schema_stamp'").run(stamp);
  sqlite.close();
  return path;
}

describe('preserveBeforeSchemaMigration', () => {
  it('copies a stamp-5 database beside it and leaves the original untouched', () => {
    const directory = mkdtempSync(join(tmpdir(), 'schema-copy-'));
    directories.push(directory);
    const path = stampedDatabase(directory, 'property-accounting.sqlite', '5');

    const copy = preserveBeforeSchemaMigration({ databasePath: path, now });

    expect(copy).toBe(
      join(directory, 'property-accounting-before-schema-13-2026-10-19T08-00-00-000Z.sqlite'),
    );
    if (copy === null) throw new Error('Missing copy');
    expect(stampOf(copy)).toBe('5');
    expect(stampOf(path)).toBe('5');
  });

  it('makes no copy of a current, missing or unsupported database', () => {
    const directory = mkdtempSync(join(tmpdir(), 'schema-copy-'));
    directories.push(directory);
    const currentPath = join(directory, 'current.sqlite');
    openDatabase(currentPath).close();
    const stamp4Path = stampedDatabase(directory, 'stamp-4.sqlite', '4');

    expect(preserveBeforeSchemaMigration({ databasePath: currentPath, now })).toBeNull();
    expect(
      preserveBeforeSchemaMigration({ databasePath: join(directory, 'absent.sqlite'), now }),
    ).toBeNull();
    expect(preserveBeforeSchemaMigration({ databasePath: stamp4Path, now })).toBeNull();
    expect(existsSync(join(directory, 'absent.sqlite'))).toBe(false);
  });
});
