import { describe, expect, it } from 'vitest';
import { ViewHome } from '../../src/application/use-cases/home/view-home';
import type { HomeDashboardContentDto } from '../../src/application/ports/home-query-repository';
import type { BalanceCheckDto } from '../../src/application/ports/operation-repository';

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

function viewHomeWith(check: { ok: true; value: BalanceCheckDto } | { ok: false; error: { code: 'INCONSISTENT_JOURNAL'; message: string; operationId: string } }) {
  return new ViewHome(
    {
      getDashboardContent: async () => content,
      getConfigurationCounts: async () => ({
        activeStatusCount: 0,
        activeDocumentTypeCount: 0,
        activeOperationTypeCount: 0,
        activeLocationCount: 0,
      }),
    },
    { checkBalances: async () => check },
  );
}

describe('ViewHome', () => {
  it('maps consistent and mismatch checks to health statuses', async () => {
    await expect(viewHomeWith({ ok: true, value: { wasConsistent: true, operationCount: 0, balanceCount: 0 } }).execute())
      .resolves.toMatchObject({ ok: true, value: { balanceHealth: { status: 'CONSISTENT' } } });
    await expect(viewHomeWith({ ok: true, value: { wasConsistent: false, operationCount: 0, balanceCount: 0 } }).execute())
      .resolves.toMatchObject({ ok: true, value: { balanceHealth: { status: 'MISMATCH' } } });
  });

  it('shows an unreplayable journal as a readable health state', async () => {
    const result = await viewHomeWith({
      ok: false,
      error: {
        code: 'INCONSISTENT_JOURNAL',
        message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
        operationId: 'broken-operation',
      },
    }).execute();
    expect(result).toMatchObject({
      ok: true,
      value: { balanceHealth: { status: 'UNREPLAYABLE', message: 'Журнал операцій неможливо відтворити без від’ємного залишку' } },
    });
  });
});
