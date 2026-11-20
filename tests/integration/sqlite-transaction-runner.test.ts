import { afterEach, describe, expect, it } from 'vitest';
import { err, ok } from '../../src/domain/result';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

const opened: DatabaseContext[] = [];

afterEach(() => {
  while (opened.length > 0) {
    opened.pop()!.close();
  }
});

function setup() {
  const context = openDatabase(':memory:');
  opened.push(context);
  const locationNames = () =>
    (
      context.sqlite.prepare('SELECT name FROM locations ORDER BY name').all() as { name: string }[]
    ).map((row) => row.name);
  return {
    runner: new SqliteTransactionRunner(context.sqlite),
    sqlite: context.sqlite,
    locationNames,
  };
}

describe('SqliteTransactionRunner', () => {
  it('commits the writes of work that returns a value', async () => {
    const { runner, locationNames } = setup();

    const result = await runner.run({
      persistenceFailure: 'STORAGE' as const,
      work: (transaction) => {
        transaction.prepare("INSERT INTO locations (id, name) VALUES ('L1', 'Склад')").run();
        return ok('done');
      },
    });

    expect(result).toEqual({ ok: true, value: 'done' });
    expect(locationNames()).toEqual(['Склад']);
  });

  it('a failed Result rolls back every write the work made and is returned as is', async () => {
    const { runner, locationNames } = setup();

    const result = await runner.run({
      persistenceFailure: 'STORAGE' as const,
      work: (transaction) => {
        transaction.prepare("INSERT INTO locations (id, name) VALUES ('L1', 'Склад')").run();
        return err('REFUSED' as const);
      },
    });

    expect(result).toEqual({ ok: false, error: 'REFUSED' });
    expect(locationNames()).toEqual([]);
  });

  it('a storage exception returns the persistence failure and leaves nothing behind', async () => {
    const { runner, locationNames } = setup();

    const result = await runner.run({
      persistenceFailure: 'STORAGE' as const,
      work: (transaction) => {
        transaction.prepare("INSERT INTO locations (id, name) VALUES ('L1', 'Склад')").run();
        transaction.prepare("INSERT INTO locations (id, name) VALUES ('L1', 'Дубль')").run();
        return ok('done');
      },
    });

    expect(result).toEqual({ ok: false, error: 'STORAGE' });
    expect(locationNames()).toEqual([]);
  });
});
