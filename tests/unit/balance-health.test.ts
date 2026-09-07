import { describe, expect, it } from 'vitest';
import { resolveBalanceHealth } from '../../src/application/use-cases/operations/balance-health';

describe('resolveBalanceHealth', () => {
  it('reports a projection that matches the journal', () => {
    expect(
      resolveBalanceHealth({
        ok: true,
        value: { wasConsistent: true, operationCount: 2, balanceCount: 3 },
      }),
    ).toEqual({ ok: true, value: { status: 'CONSISTENT' } });
  });

  it('reports a projection that drifted from the journal', () => {
    expect(
      resolveBalanceHealth({
        ok: true,
        value: { wasConsistent: false, operationCount: 2, balanceCount: 3 },
      }),
    ).toEqual({ ok: true, value: { status: 'MISMATCH' } });
  });

  it('turns an unreplayable journal into a readable state instead of a failure', () => {
    expect(
      resolveBalanceHealth({
        ok: false,
        error: {
          code: 'INCONSISTENT_JOURNAL',
          message: 'Журнал операцій неможливо відтворити без відʼємного залишку',
          operationId: 'broken-operation',
        },
      }),
    ).toEqual({
      ok: true,
      value: {
        status: 'UNREPLAYABLE',
        message: 'Журнал операцій неможливо відтворити без відʼємного залишку',
      },
    });
  });

  it('passes every other failure through untouched', () => {
    const error = {
      code: 'STORAGE_FAILURE',
      message: 'Не вдалося виконати операцію з даними',
    } as const;

    expect(resolveBalanceHealth({ ok: false, error })).toEqual({ ok: false, error });
  });
});
