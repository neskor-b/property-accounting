import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storageFailure } from '../../src/application/storage-failure';
import { readOrStorageFailure } from '../../src/infrastructure/database/read-or-storage-failure';

describe('readOrStorageFailure', () => {
  let sqlite: BetterSqlite3.Database;

  beforeEach(() => {
    sqlite = new BetterSqlite3(':memory:');
  });

  afterEach(() => {
    if (sqlite.open) {
      sqlite.close();
    }
  });

  it('returns the read value', () => {
    expect(readOrStorageFailure({ sqlite, read: () => 42 })).toEqual({ ok: true, value: 42 });
  });

  it('maps a SQLite error to STORAGE_FAILURE', () => {
    const result = readOrStorageFailure({
      sqlite,
      read: () => sqlite.prepare('SELECT * FROM missing').all(),
    });

    expect(result).toEqual({ ok: false, error: storageFailure });
    expect(storageFailure.code).toBe('STORAGE_FAILURE');
  });

  it('maps a closed connection to STORAGE_FAILURE', () => {
    sqlite.close();

    const result = readOrStorageFailure({
      sqlite,
      read: () => {
        throw new TypeError('The database connection is not open');
      },
    });

    expect(result).toEqual({ ok: false, error: storageFailure });
  });

  it('rethrows a programming error', () => {
    expect(() =>
      readOrStorageFailure({
        sqlite,
        read: () => {
          throw new TypeError('bug');
        },
      }),
    ).toThrow(TypeError);
  });
});
