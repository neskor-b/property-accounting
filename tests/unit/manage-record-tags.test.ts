import { describe, expect, it } from 'vitest';
import { ok, type Result } from '../../src/domain/result';
import type { TagLabel } from '../../src/domain/tags';
import type {
  RecordTagRepository,
  RecordTagTarget,
} from '../../src/application/ports/record-tag-repository';
import type { TransactionRunner } from '../../src/application/ports/transaction-runner';
import { ManageRecordTags } from '../../src/application/use-cases/tags/manage-record-tags';

type Transaction = { readonly id: 'transaction-1' };

class FakeTransactionRunner implements TransactionRunner<Transaction> {
  public readonly calls: unknown[] = [];
  public readonly transaction: Transaction = { id: 'transaction-1' };

  public run<Value, Failure>(input: {
    readonly work: (transaction: Transaction) => Result<Value, Failure>;
    readonly persistenceFailure: Failure;
  }): Promise<Result<Value, Failure>> {
    this.calls.push(input);
    return Promise.resolve(input.work(this.transaction));
  }
}

class FakeRecordTagRepository implements RecordTagRepository<Transaction> {
  public readonly existenceCalls: Array<{
    readonly transaction: Transaction;
    readonly target: RecordTagTarget;
  }> = [];
  public readonly replaceCalls: Array<{
    readonly transaction: Transaction;
    readonly target: RecordTagTarget;
    readonly labels: readonly string[];
  }> = [];

  public constructor(
    private readonly existingTargets: ReadonlySet<string> = new Set([
      'DOCUMENT:doc-1',
      'OPERATION:op-1',
    ]),
  ) {}

  public targetExists(input: {
    readonly transaction: Transaction;
    readonly target: RecordTagTarget;
  }): boolean {
    this.existenceCalls.push(input);
    return this.existingTargets.has(`${input.target.kind}:${input.target.recordId}`);
  }

  public replaceTags(input: {
    readonly transaction: Transaction;
    readonly target: RecordTagTarget;
    readonly labels: readonly TagLabel[];
  }): void {
    this.replaceCalls.push({
      transaction: input.transaction,
      target: input.target,
      labels: input.labels.map(String),
    });
  }
}

describe('керування позначками запису', () => {
  it('нормалізує позначки документа в одній транзакції', async () => {
    const transactions = new FakeTransactionRunner();
    const repository = new FakeRecordTagRepository();
    const service = new ManageRecordTags(transactions, repository);

    const result = await service.setDocumentTags('doc-1', ['  на  підпис ', 'звірити']);

    expect(result).toEqual(ok(['на підпис', 'звірити']));
    expect(transactions.calls).toHaveLength(1);
    expect(repository.existenceCalls).toEqual([
      { transaction: transactions.transaction, target: { kind: 'DOCUMENT', recordId: 'doc-1' } },
    ]);
    expect(repository.replaceCalls).toEqual([
      {
        transaction: transactions.transaction,
        target: { kind: 'DOCUMENT', recordId: 'doc-1' },
        labels: ['на підпис', 'звірити'],
      },
    ]);
    expect(repository.existenceCalls[0]?.transaction).toBe(repository.replaceCalls[0]?.transaction);
  });

  it('адресує операцію власним видом цілі', async () => {
    const transactions = new FakeTransactionRunner();
    const repository = new FakeRecordTagRepository();
    const service = new ManageRecordTags(transactions, repository);

    const result = await service.setOperationTags('op-1', ['звірити']);

    expect(result).toEqual(ok(['звірити']));
    expect(transactions.calls).toHaveLength(1);
    expect(repository.existenceCalls[0]?.target).toEqual({ kind: 'OPERATION', recordId: 'op-1' });
    expect(repository.replaceCalls[0]?.target).toEqual({ kind: 'OPERATION', recordId: 'op-1' });
  });

  it('не записує позначки, коли перелік порушує правило', async () => {
    const transactions = new FakeTransactionRunner();
    const repository = new FakeRecordTagRepository();
    const service = new ManageRecordTags(transactions, repository);

    const result = await service.setDocumentTags('doc-1', ['Терміново', 'терміново']);

    expect(result).toEqual({
      ok: false,
      error: { code: 'DUPLICATE_TAG_LABEL', message: 'Така позначка вже є на цьому записі' },
    });
    expect(transactions.calls).toHaveLength(1);
    expect(repository.replaceCalls).toEqual([]);
  });

  it('пропускає порожній перелік як зняття всіх позначок', async () => {
    const transactions = new FakeTransactionRunner();
    const repository = new FakeRecordTagRepository();
    const service = new ManageRecordTags(transactions, repository);

    const result = await service.setDocumentTags('doc-1', []);

    expect(result).toEqual(ok([]));
    expect(transactions.calls).toHaveLength(1);
    expect(repository.replaceCalls[0]?.labels).toEqual([]);
  });

  it('повертає стабільний код відсутнього документа до перевірки позначок', async () => {
    const transactions = new FakeTransactionRunner();
    const repository = new FakeRecordTagRepository(new Set());
    const service = new ManageRecordTags(transactions, repository);

    const result = await service.setDocumentTags('missing', ['Терміново', 'терміново']);

    expect(result).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' },
    });
    expect(transactions.calls).toHaveLength(1);
    expect(repository.replaceCalls).toEqual([]);
  });

  it('повертає стабільний код відсутньої операції', async () => {
    const transactions = new FakeTransactionRunner();
    const repository = new FakeRecordTagRepository(new Set());
    const service = new ManageRecordTags(transactions, repository);

    const result = await service.setOperationTags('missing', ['звірити']);

    expect(result).toEqual({
      ok: false,
      error: { code: 'OPERATION_NOT_FOUND', message: 'Операцію не знайдено' },
    });
    expect(transactions.calls).toHaveLength(1);
    expect(repository.replaceCalls).toEqual([]);
  });
});
