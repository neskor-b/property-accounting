import { describe, expect, it } from 'vitest';
import { HomeQueries } from '../../src/application/home/home-queries';
import type { HomeDashboardContentDto } from '../../src/shared/home/contract';
import type { BalanceCheckDto } from '../../src/shared/operations/contract';

const content: HomeDashboardContentDto = {
  summary: { positionCount: 0, totalValueMinor: 0, locationCount: 0, responsiblePersonCount: 0 },
  valueByLocation: [],
  valueByResponsiblePerson: [],
  reminders: {
    unsignedDocuments: { totalCount: 0, items: [] },
    signedWithoutPostedOperation: { totalCount: 0, items: [] },
    unfinishedDocuments: { totalCount: 0, items: [] },
    draftOperations: { totalCount: 0, items: [] },
  },
  quickActions: [],
};

const emptyCounts = {
  activeStatusCount: 0,
  activeDocumentTypeCount: 0,
  activeOperationTypeCount: 0,
  activeLocationCount: 0,
};

function viewHomeWith(
  check:
    | { ok: true; value: BalanceCheckDto }
    | { ok: false; error: { code: 'INCONSISTENT_JOURNAL'; message: string; operationId: string } },
  counts = emptyCounts,
) {
  return new HomeQueries(
    {
      getOverview: async () => ({
        ok: true,
        value: { summary: content.summary, distributions: [], quickActions: [] },
      }),
      getReminders: async () => ({ ok: true, value: content.reminders }),
      getRecentOperations: async () => ({ ok: true, value: [] }),
      getDashboardContent: async () => ({ ok: true, value: content }),
      getConfigurationCounts: async () => ({ ok: true, value: counts }),
    },
    { checkBalances: async () => check },
  );
}

describe('HomeQueries', () => {
  it('maps consistent and mismatch checks to health statuses', async () => {
    await expect(
      viewHomeWith({
        ok: true,
        value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
      }).getDashboard(),
    ).resolves.toMatchObject({ ok: true, value: { balanceHealth: { status: 'CONSISTENT' } } });
    await expect(
      viewHomeWith({
        ok: true,
        value: { wasConsistent: false, operationCount: 0, balanceCount: 0 },
      }).getDashboard(),
    ).resolves.toMatchObject({ ok: true, value: { balanceHealth: { status: 'MISMATCH' } } });
  });

  it('shows an unreplayable journal as a readable health state', async () => {
    const result = await viewHomeWith({
      ok: false,
      error: {
        code: 'INCONSISTENT_JOURNAL',
        message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
        operationId: 'broken-operation',
      },
    }).getDashboard();
    expect(result).toMatchObject({
      ok: true,
      value: {
        balanceHealth: {
          status: 'UNREPLAYABLE',
          message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
        },
      },
    });
  });

  it('reports an unconfigured ledger as four undone steps', async () => {
    const result = await viewHomeWith({
      ok: true,
      value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
    }).getDashboard();

    expect(result).toMatchObject({
      ok: true,
      value: {
        setupProgress: {
          complete: false,
          steps: [
            { id: 'statuses', done: false },
            { id: 'document-types', done: false },
            { id: 'operation-types', done: false },
            { id: 'locations', done: false },
          ],
        },
      },
    });
  });

  it('reports a fully configured ledger as complete', async () => {
    const result = await viewHomeWith(
      { ok: true, value: { wasConsistent: true, operationCount: 0, balanceCount: 0 } },
      {
        activeStatusCount: 4,
        activeDocumentTypeCount: 6,
        activeOperationTypeCount: 6,
        activeLocationCount: 1,
      },
    ).getDashboard();

    expect(result).toMatchObject({ ok: true, value: { setupProgress: { complete: true } } });
  });
});

it('keeps overview available when the independent balance-health read fails', async () => {
  const queries = new HomeQueries(
    {
      getDashboardContent: async () => ({ ok: true, value: content }),
      getConfigurationCounts: async () => ({ ok: true, value: emptyCounts }),
      getOverview: async () => ({
        ok: true,
        value: { summary: content.summary, distributions: [], quickActions: [] },
      }),
      getReminders: async () => ({ ok: true, value: content.reminders }),
      getRecentOperations: async () => ({ ok: true, value: [] }),
    },
    {
      checkBalances: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'Недоступно' },
      }),
    },
  );
  await expect(queries.getOverview()).resolves.toMatchObject({
    ok: true,
    value: { summary: content.summary },
  });
  await expect(queries.getBalanceHealth()).resolves.toMatchObject({
    ok: false,
    error: { code: 'STORAGE_FAILURE' },
  });
});
