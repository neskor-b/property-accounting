import { randomUUID } from 'node:crypto';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { OperationCommands } from '../../src/application/operations/operation-commands';
import type { TransactionRunner } from '../../src/application/transaction-runner';
import type { OperationDraft } from '../../src/domain/operations/operations';
import type { Result } from '../../src/domain/result';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteBalanceProjection } from '../../src/infrastructure/database/operations/sqlite-balance-projection';
import { SqliteBasisDocumentLinks } from '../../src/infrastructure/database/operations/sqlite-basis-document-links';
import { SqliteOperationJournal } from '../../src/infrastructure/database/operations/sqlite-operation-journal';
import { SqliteReferenceStates } from '../../src/infrastructure/database/operations/sqlite-reference-states';
import { SqliteDocumentTypeReader } from '../../src/infrastructure/database/document-types/sqlite-document-type-reader';
import { SqliteOperationTypeReader } from '../../src/infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { seedConfiguration } from '../support/seed-configuration';

type Database = BetterSqlite3.Database;

const contexts: DatabaseContext[] = [];
afterEach(() => {
  for (const context of contexts.splice(0)) context.close();
});

function openSeededDatabase(): Database {
  const context = openDatabase(':memory:');
  contexts.push(context);
  seedConfiguration(context.sqlite);
  context.sqlite.exec(`
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
    VALUES ('inventory-a', '10001', 'Стіл', 'шт.', 120000);
    INSERT INTO locations (id, name) VALUES ('warehouse', 'Склад');
  `);
  return context.sqlite;
}

function openingDraft(quantityMilli: number): OperationDraft {
  return {
    operationTypeId: 'opening',
    state: 'POSTED',
    operationDate: '2026-08-13',
    note: null,
    basisDocumentIds: [],
    source: null,
    destination: { locationId: 'warehouse', personId: null },
    lines: [{ inventoryItemId: 'inventory-a', quantityMilli, servedSince: null }],
  };
}

function commands(
  sqlite: Database,
  replaced: {
    readonly transactions?: TransactionRunner<Database>;
    readonly journal?: SqliteOperationJournal;
    readonly balances?: SqliteBalanceProjection;
  } = {},
): OperationCommands<Database> {
  return new OperationCommands({
    transactions: replaced.transactions ?? new SqliteTransactionRunner(sqlite),
    journal: replaced.journal ?? new SqliteOperationJournal({ createId: randomUUID }),
    balances: replaced.balances ?? new SqliteBalanceProjection(),
    references: new SqliteReferenceStates(),
    basisLinks: new SqliteBasisDocumentLinks(),
    operationTypes: new SqliteOperationTypeReader(sqlite),
    documentTypes: new SqliteDocumentTypeReader(sqlite),
    system: {
      createId: randomUUID,
      now: () => new Date().toISOString(),
      today: () => '2026-08-13',
    },
  });
}

function journalRows(sqlite: Database): unknown {
  return {
    operations: sqlite.prepare('SELECT * FROM operations ORDER BY id').all(),
    lines: sqlite.prepare('SELECT * FROM operation_lines ORDER BY id').all(),
    balances: sqlite.prepare('SELECT * FROM balances ORDER BY inventory_item_id').all(),
  };
}

async function postedOpening(sqlite: Database): Promise<string> {
  const posted = await commands(sqlite).post(openingDraft(10000));
  if (!posted.ok) throw new Error(posted.error.code);
  return posted.value.id;
}

class FailingBalanceProjection extends SqliteBalanceProjection {
  public override writeReplayed(): void {
    throw new BetterSqlite3.SqliteError('disk I/O error', 'SQLITE_IOERR');
  }
}

class BrokenJournal extends SqliteOperationJournal {
  public override find(): never {
    throw new TypeError('journal bug');
  }
}

/** Runs `before` inside the same transaction, just ahead of the command's own work. */
class RunnerWithEarlierChange implements TransactionRunner<Database> {
  public constructor(
    private readonly inner: TransactionRunner<Database>,
    private readonly before: (transaction: Database) => void,
  ) {}

  public run<Value, Failure>(input: {
    readonly work: (transaction: Database) => Result<Value, Failure>;
    readonly persistenceFailure: Failure;
  }): Promise<Result<Value, Failure>> {
    return this.inner.run({
      persistenceFailure: input.persistenceFailure,
      work: (transaction) => {
        this.before(transaction);
        return input.work(transaction);
      },
    });
  }
}

describe('OperationCommands transaction ownership', () => {
  it('rolls back the journal when the balance write fails', async () => {
    const sqlite = openSeededDatabase();
    const operationId = await postedOpening(sqlite);
    const before = journalRows(sqlite);

    const updated = await commands(sqlite, { balances: new FailingBalanceProjection() }).update(
      operationId,
      openingDraft(8000),
    );

    expect(updated).toEqual({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'Не вдалося виконати операцію з даними' },
    });
    expect(journalRows(sqlite)).toEqual(before);
  });

  it('reports a programming error as a thrown error, not a storage failure', async () => {
    const sqlite = openSeededDatabase();
    const operationId = await postedOpening(sqlite);
    const before = journalRows(sqlite);

    await expect(
      commands(sqlite, { journal: new BrokenJournal({ createId: randomUUID }) }).update(
        operationId,
        openingDraft(8000),
      ),
    ).rejects.toThrow(TypeError);
    expect(journalRows(sqlite)).toEqual(before);
  });

  it('checks the operation type inside the write transaction', async () => {
    const sqlite = openSeededDatabase();
    const transactions = new RunnerWithEarlierChange(
      new SqliteTransactionRunner(sqlite),
      (transaction) =>
        transaction
          .prepare(
            `INSERT INTO operation_type_document_types (operation_type_id, document_type_id, is_required)
             VALUES ('opening', 'expense-invoice', 1)`,
          )
          .run(),
    );

    const posted = await commands(sqlite, { transactions }).post(openingDraft(10000));

    expect(posted).toMatchObject({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_REQUIRED', documentTypeIds: ['expense-invoice'] },
    });
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({ count: 0 });
  });
});
