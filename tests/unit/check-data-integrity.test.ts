import { describe, expect, it } from 'vitest';
import { CheckDataIntegrity } from '../../src/application/use-cases/data/check-data-integrity';
import type { StructureCheckDto } from '../../src/application/ports/database-maintenance';

const healthy: StructureCheckDto = { pages: { status: 'OK' }, references: { status: 'OK' } };
const checkedAt = () => new Date('2026-09-07T09:00:00.000Z');

describe('CheckDataIntegrity', () => {
  it('reports a healthy database with a consistent projection', async () => {
    const report = await new CheckDataIntegrity(
      { checkStructure: async () => ({ ok: true, value: healthy }) },
      {
        checkBalances: async () => ({
          ok: true,
          value: { wasConsistent: true, operationCount: 1, balanceCount: 1 },
        }),
      },
      checkedAt,
    ).execute();

    expect(report).toEqual({
      ok: true,
      value: {
        checkedAt: '2026-09-07T09:00:00.000Z',
        pages: { status: 'OK' },
        references: { status: 'OK' },
        balances: { status: 'CONSISTENT' },
      },
    });
  });

  it('reports structural problems and a drifted projection together', async () => {
    const report = await new CheckDataIntegrity(
      {
        checkStructure: async () => ({
          ok: true,
          value: {
            pages: { status: 'CORRUPT', problems: ['row 4 missing from index'] },
            references: {
              status: 'VIOLATED',
              problems: [
                {
                  table: 'inventory_items',
                  rowId: 1,
                  parentTable: 'accounting_books',
                  constraintIndex: 0,
                },
              ],
              hasMore: false,
            },
          },
        }),
      },
      {
        checkBalances: async () => ({
          ok: true,
          value: { wasConsistent: false, operationCount: 1, balanceCount: 1 },
        }),
      },
      checkedAt,
    ).execute();

    expect(report).toMatchObject({
      ok: true,
      value: {
        pages: { status: 'CORRUPT' },
        references: { status: 'VIOLATED', hasMore: false },
        balances: { status: 'MISMATCH' },
      },
    });
  });

  it('shows an unreplayable journal as a state, not as a failed report', async () => {
    const report = await new CheckDataIntegrity(
      { checkStructure: async () => ({ ok: true, value: healthy }) },
      {
        checkBalances: async () => ({
          ok: false,
          error: {
            code: 'INCONSISTENT_JOURNAL',
            message: 'Журнал операцій неможливо відтворити без відʼємного залишку',
            operationId: 'broken-operation',
          },
        }),
      },
      checkedAt,
    ).execute();

    expect(report).toMatchObject({
      ok: true,
      value: { balances: { status: 'UNREPLAYABLE' } },
    });
  });

  it('fails the whole report when the structure cannot be read', async () => {
    const error = {
      code: 'STORAGE_FAILURE',
      message: 'Не вдалося виконати операцію з даними',
    } as const;

    const report = await new CheckDataIntegrity(
      { checkStructure: async () => ({ ok: false, error }) },
      {
        checkBalances: async () => ({
          ok: true,
          value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
        }),
      },
      checkedAt,
    ).execute();

    expect(report).toEqual({ ok: false, error });
  });
});
