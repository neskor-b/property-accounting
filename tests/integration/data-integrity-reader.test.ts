import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { SqliteIntegrityChecks } from '../../src/infrastructure/database/data/sqlite-integrity-checks';

describe('data integrity reads', () => {
  it('propagates programming defects instead of hiding them as storage failure', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    try {
      vi.spyOn(sqlite, 'pragma').mockImplementation(() => {
        throw new TypeError('reader bug');
      });
      await expect(new SqliteIntegrityChecks(sqlite).checkStructure()).rejects.toThrow(
        'reader bug',
      );
    } finally {
      sqlite.close();
    }
  });
});
