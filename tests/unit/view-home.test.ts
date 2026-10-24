import { describe, expect, it, vi } from 'vitest';
import { HomeQueries } from '../../src/application/home/home-queries';
import type {
  HomeOverviewDto,
  HomeRelationshipsRequest,
  HomeRemindersDto,
} from '../../src/shared/home/contract';
import type { BalanceCheckDto } from '../../src/shared/operations/contract';

const content: Omit<HomeOverviewDto, 'setupProgress'> = {
  summary: { positionCount: 0, totalValueMinor: 0, locationCount: 0, responsiblePersonCount: 0 },
  distributions: [],
  quickActions: [],
};
const reminders: HomeRemindersDto = {
  unsignedDocuments: { totalCount: 0, items: [] },
  signedWithoutPostedOperation: { totalCount: 0, items: [] },
  unfinishedDocuments: { totalCount: 0, items: [] },
  draftOperations: { totalCount: 0, items: [] },
};

const emptyCounts = {
  activeStatusCount: 0,
  activeDocumentTypeCount: 0,
  activeOperationTypeCount: 0,
  activeLocationCount: 0,
};

const getRelationships = vi.fn(async (request: HomeRelationshipsRequest) => ({
  ok: true as const,
  value: { ...request, groups: [] },
}));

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
      getReminders: async () => ({ ok: true, value: reminders }),
      getRecentOperations: async () => ({ ok: true, value: [] }),
      getRelationships,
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
      }).getBalanceHealth(),
    ).resolves.toMatchObject({ ok: true, value: { status: 'CONSISTENT' } });
    await expect(
      viewHomeWith({
        ok: true,
        value: { wasConsistent: false, operationCount: 0, balanceCount: 0 },
      }).getBalanceHealth(),
    ).resolves.toMatchObject({ ok: true, value: { status: 'MISMATCH' } });
  });

  it('shows an unreplayable journal as a readable health state', async () => {
    const result = await viewHomeWith({
      ok: false,
      error: {
        code: 'INCONSISTENT_JOURNAL',
        message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
        operationId: 'broken-operation',
      },
    }).getBalanceHealth();
    expect(result).toMatchObject({
      ok: true,
      value: {
        status: 'UNREPLAYABLE',
        message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
      },
    });
  });

  it('reports an unconfigured ledger as four undone steps', async () => {
    const result = await viewHomeWith({
      ok: true,
      value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
    }).getOverview();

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
    ).getOverview();

    expect(result).toMatchObject({ ok: true, value: { setupProgress: { complete: true } } });
  });

  it('delegates one selected relationship pair without composing overview data', async () => {
    getRelationships.mockClear();
    const queries = viewHomeWith({
      ok: true,
      value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
    });

    await expect(
      queries.getRelationships({ primaryDimension: 'SOURCE', secondaryDimension: 'PERSON' }),
    ).resolves.toEqual({
      ok: true,
      value: { primaryDimension: 'SOURCE', secondaryDimension: 'PERSON', groups: [] },
    });
    expect(getRelationships).toHaveBeenCalledWith({
      primaryDimension: 'SOURCE',
      secondaryDimension: 'PERSON',
    });
  });
});

it('keeps overview available when the independent balance-health read fails', async () => {
  const queries = new HomeQueries(
    {
      getConfigurationCounts: async () => ({ ok: true, value: emptyCounts }),
      getOverview: async () => ({
        ok: true,
        value: { summary: content.summary, distributions: [], quickActions: [] },
      }),
      getReminders: async () => ({ ok: true, value: reminders }),
      getRecentOperations: async () => ({ ok: true, value: [] }),
      getRelationships,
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
