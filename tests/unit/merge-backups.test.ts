import { describe, expect, it } from 'vitest';
import { ok } from '../../src/domain/result';
import { MergeBackups } from '../../src/application/data-merge/merge-backups';
import {
  FakeBalances,
  FakeReader,
  FakeStore,
  asBalances,
  fakeTransactions,
  impossibleWriteOff,
  loadedCopy,
  location,
  operationJournal,
  workingSource,
} from '../support/data-merge-fakes';

const PATH = '/copies/a.pabak';
const CHECKSUM = 'a'.repeat(64);

function setup(input: {
  readonly working?: Record<string, ReturnType<typeof location>[]>;
  readonly copy?: Record<string, ReturnType<typeof location>[]>;
  readonly posted?: Parameters<typeof operationJournal>[0];
}) {
  const store = new FakeStore(workingSource(input.working ?? { locations: [] }));
  const balances = new FakeBalances();
  const transactions = fakeTransactions();
  const merge = new MergeBackups({
    transactions: transactions.runner,
    reader: new FakeReader({
      [PATH]: ok(loadedCopy(PATH, input.copy ?? { locations: [location('L1')] }, CHECKSUM)),
    }),
    store,
    journal: operationJournal(input.posted),
    balances: asBalances(balances),
    system: { now: () => '2026-11-20T10:00:00.000Z' },
  });
  return { merge, store, balances, transactions };
}

const source = { path: PATH, checksum: CHECKSUM };

describe('MergeBackups', () => {
  it('a successful merge calls apply, rebuild and check once each inside one transactions.run', async () => {
    const { merge, store, balances, transactions } = setup({});

    const result = await merge.execute({ sources: [source], decisions: [] });

    expect(result).toMatchObject({
      ok: true,
      value: { added: 1, replaced: 0, aliased: 0, identical: 0, warnings: [] },
    });
    expect(store.applied).toHaveLength(1);
    expect(balances.rebuilds).toBe(1);
    expect(transactions.calls.runs).toBe(1);
  });

  it('a merge with nothing to apply neither writes nor rebuilds and reports no balances', async () => {
    const identical = { locations: [location('L1')] };
    const { merge, store, balances } = setup({ working: identical, copy: identical });

    const result = await merge.execute({ sources: [source], decisions: [] });

    expect(result).toMatchObject({
      ok: true,
      value: { added: 0, replaced: 0, aliased: 0, identical: 1, balances: null },
    });
    expect(store.applied).toEqual([]);
    expect(balances.rebuilds).toBe(0);
  });

  it('the receipt carries the rebuilt balances check', async () => {
    const { merge } = setup({});

    const result = await merge.execute({ sources: [source], decisions: [] });

    expect(result).toMatchObject({
      ok: true,
      value: { balances: { wasConsistent: true, operationCount: 0, balanceCount: 0 } },
    });
  });

  it('changed checksum gives MERGE_SOURCE_CHANGED and apply is never called', async () => {
    const { merge, store, transactions } = setup({});

    const result = await merge.execute({
      sources: [{ path: PATH, checksum: 'b'.repeat(64) }],
      decisions: [],
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'MERGE_SOURCE_CHANGED', path: PATH },
    });
    expect(store.applied).toEqual([]);
    expect(transactions.calls.runs).toBe(0);
  });

  it('an unreadable copy fails with the reader failure and applies nothing', async () => {
    const { merge, store } = setup({});

    const result = await merge.execute({
      sources: [{ path: '/copies/missing.pabak', checksum: CHECKSUM }],
      decisions: [],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'MERGE_SOURCE_INVALID' } });
    expect(store.applied).toEqual([]);
  });

  it('incomplete decisions give MERGE_DECISIONS_INCOMPLETE and apply is never called', async () => {
    const { merge, store } = setup({
      working: { locations: [location('L1', 'Склад')] },
      copy: { locations: [location('L1', 'Склад №2')] },
    });

    const result = await merge.execute({ sources: [source], decisions: [] });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INCOMPLETE', conflictIds: ['VERSIONS:locations:L1'] },
    });
    expect(store.applied).toEqual([]);
  });

  it('a decision for an unknown conflict gives MERGE_DECISIONS_INVALID', async () => {
    const { merge, store } = setup({});

    const result = await merge.execute({
      sources: [source],
      decisions: [{ kind: 'VERSION', conflictId: 'VERSIONS:locations:NOPE', sourceId: PATH }],
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INVALID', conflictIds: ['VERSIONS:locations:NOPE'] },
    });
    expect(store.applied).toEqual([]);
  });

  it('a chosen version is applied as a replacement', async () => {
    const { merge, store } = setup({
      working: { locations: [location('L1', 'Склад')] },
      copy: { locations: [location('L1', 'Склад №2')] },
    });

    const result = await merge.execute({
      sources: [source],
      decisions: [{ kind: 'VERSION', conflictId: 'VERSIONS:locations:L1', sourceId: PATH }],
    });

    expect(result).toMatchObject({ ok: true, value: { replaced: 1 } });
    expect(store.applied[0]!.writes).toHaveLength(1);
  });

  it('rebuild failure gives MERGE_RESULT_INVALID', async () => {
    const { merge } = setup({ posted: [impossibleWriteOff] });

    const result = await merge.execute({ sources: [source], decisions: [] });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'MERGE_RESULT_INVALID', problems: [expect.any(String)] },
    });
  });

  it('foreign key problems give MERGE_RESULT_INVALID with the problems', async () => {
    const { merge, store } = setup({});
    store.referenceProblems = ['operations (rowid 3) → locations'];

    const result = await merge.execute({ sources: [source], decisions: [] });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'MERGE_RESULT_INVALID', problems: ['operations (rowid 3) → locations'] },
    });
  });

  it('a constraint violation while applying gives MERGE_RESULT_INVALID without a database detail', async () => {
    const { merge, store } = setup({});
    store.applyError = new Error('UNIQUE constraint failed: inventory_items.nomenclature_number');

    const result = await merge.execute({ sources: [source], decisions: [] });

    expect(result).toMatchObject({ ok: false, error: { code: 'MERGE_RESULT_INVALID' } });
    expect(JSON.stringify(result)).not.toContain('UNIQUE constraint');
  });
});
