import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { SqliteHomeReader } from '../../src/infrastructure/database/home/sqlite-home-reader';
import { createSchema } from '../../src/infrastructure/database/create-schema';

describe('home read failures', () => {
  it('returns storage failure after the connection closes', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);
    const reader = new SqliteHomeReader(sqlite);
    sqlite.close();
    await expect(reader.getOverview()).resolves.toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });
    for (const read of [
      () => reader.getOverview(),
      () =>
        reader.getRelationships({ primaryDimension: 'SOURCE', secondaryDimension: 'PERSON' }),
      () => reader.getReminders(),
      () => reader.getRecentOperations(),
    ]) {
      await expect(read()).resolves.toMatchObject({
        ok: false,
        error: { code: 'STORAGE_FAILURE' },
      });
    }
    await expect(reader.getConfigurationCounts()).resolves.toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });
  });
  it('does not convert programming defects into storage failure', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    try {
      vi.spyOn(sqlite, 'prepare').mockImplementation(() => {
        throw new TypeError('home bug');
      });
      await expect(new SqliteHomeReader(sqlite).getOverview()).rejects.toThrow(TypeError);
      await expect(
        new SqliteHomeReader(sqlite).getRelationships({
          primaryDimension: 'SOURCE',
          secondaryDimension: 'PERSON',
        }),
      ).rejects.toThrow(TypeError);
    } finally {
      sqlite.close();
    }
  });
});
