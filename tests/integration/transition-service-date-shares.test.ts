import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { err, ok } from '../../src/domain/result';
import type {
  ServiceDateTransitionRepository,
  ServiceDateTransitionError,
} from '../../src/application/data/ports';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { TransitionServiceDateShares } from '../../src/application/data/transition-service-date-shares';

const rejected: ServiceDateTransitionError = {
  code: 'TRANSITION_VERIFICATION_FAILED',
  message: 'Перевірку не пройдено',
};
function repository(
  failure: 'convert' | 'verify' | null,
): ServiceDateTransitionRepository<BetterSqlite3.Database> {
  return {
    inspect: () => ok('LEGACY'),
    convert: (sqlite) => {
      sqlite.exec('INSERT INTO proof VALUES (1)');
      return failure === 'convert' ? err(rejected) : ok(undefined);
    },
    verify: (sqlite) => {
      expect(sqlite.inTransaction).toBe(true);
      return failure === 'verify'
        ? err(rejected)
        : ok({ status: 'CONVERTED', operationCount: 1, balanceCount: 1 });
    },
  };
}
describe('application-owned transition transaction', () => {
  it.each(['convert', 'verify'] as const)(
    'rolls back candidate writes on typed %s refusal',
    async (failure) => {
      const sqlite = new BetterSqlite3(':memory:');
      try {
        sqlite.exec('CREATE TABLE proof(value INTEGER)');
        expect(
          await new TransitionServiceDateShares(
            new SqliteTransactionRunner(sqlite),
            repository(failure),
          ).execute(),
        ).toEqual(err(rejected));
        expect(sqlite.prepare('SELECT * FROM proof').all()).toEqual([]);
        expect(sqlite.inTransaction).toBe(false);
      } finally {
        sqlite.close();
      }
    },
  );
  it('commits exactly after verification succeeds', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    try {
      sqlite.exec('CREATE TABLE proof(value INTEGER)');
      expect(
        (
          await new TransitionServiceDateShares(
            new SqliteTransactionRunner(sqlite),
            repository(null),
          ).execute()
        ).ok,
      ).toBe(true);
      expect(sqlite.prepare('SELECT * FROM proof').all()).toEqual([{ value: 1 }]);
      expect(sqlite.inTransaction).toBe(false);
    } finally {
      sqlite.close();
    }
  });
  it('returns a typed storage failure when the candidate cannot open a transaction', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    sqlite.close();
    expect(
      await new TransitionServiceDateShares(
        new SqliteTransactionRunner(sqlite),
        repository(null),
      ).execute(),
    ).toMatchObject({ ok: false, error: { code: 'TRANSITION_STORAGE_FAILURE' } });
  });
});
