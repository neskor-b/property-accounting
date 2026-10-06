import { describe, expect, it } from 'vitest';
import {
  affectedBalanceKeys,
  applyBalanceStages,
} from '../../src/application/use-cases/operations/operation-balance-policy';
import type { BalanceDelta } from '../../src/domain/inventory';

const holder = { locationId: 'warehouse', personId: 'person-a' };

function delta(
  serviceOperationId: string | null,
  quantityDeltaMilli: number,
): BalanceDelta {
  return {
    inventoryItemId: 'inventory-a',
    holder,
    serviceOperationId,
    quantityDeltaMilli,
  };
}

describe('operation balance policy', () => {
  it('keeps shares with different launches apart', () => {
    const applied = applyBalanceStages(
      [],
      [[delta('launch-b', 2000), delta(null, 1000), delta('launch-a', 3000)]],
    );

    expect(applied).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'inventory-a',
          holder,
          serviceOperationId: null,
          quantityMilli: 1000,
        },
        {
          inventoryItemId: 'inventory-a',
          holder,
          serviceOperationId: 'launch-a',
          quantityMilli: 3000,
        },
        {
          inventoryItemId: 'inventory-a',
          holder,
          serviceOperationId: 'launch-b',
          quantityMilli: 2000,
        },
      ],
    });
    expect(
      affectedBalanceKeys([[delta('launch-a', 1), delta(null, 1)]]),
    ).toEqual([
      { inventoryItemId: 'inventory-a', holder, serviceOperationId: null },
      {
        inventoryItemId: 'inventory-a',
        holder,
        serviceOperationId: 'launch-a',
      },
    ]);
  });

  it('reports the launch of an insufficient share', () => {
    const stored = {
      inventoryItemId: 'inventory-a',
      holder,
      serviceOperationId: null,
      quantityMilli: 9000,
    };

    expect(
      applyBalanceStages([stored], [[delta('launch-a', -4000)]]),
    ).toMatchObject({
      ok: false,
      error: {
        code: 'INSUFFICIENT_BALANCE',
        inventoryItemId: 'inventory-a',
        serviceOperationId: 'launch-a',
        available: 0,
        requested: 4000,
      },
    });
  });
});
