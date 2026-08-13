import { describe, expect, it } from 'vitest';
import { calculateDeltas } from '../../src/domain/accounting';
import type { BalanceDelta, Holder } from '../../src/domain/inventory';
import type { MovementPrimitive } from '../../src/domain/movement';
import type { PostedMovement } from '../../src/domain/operations';

const warehouse: Holder = { locationId: 'warehouse', personId: null };
const unitA: Holder = { locationId: 'unit-a', personId: 'person-a' };

type MovementFixture = {
  primitive: MovementPrimitive;
  source: Holder | null;
  destination: Holder | null;
  quantityMilli: number;
};

function movement(fixture: MovementFixture): PostedMovement {
  return {
    primitive: fixture.primitive,
    operationDate: '2026-08-13',
    source: fixture.source,
    destination: fixture.destination,
    lines: [
      { inventoryItemId: 'inventory-a', quantityMilli: fixture.quantityMilli },
    ],
  };
}

function totalByItem(deltas: BalanceDelta[]): Record<string, number> {
  return deltas.reduce<Record<string, number>>((sums, delta) => {
    sums[delta.inventoryItemId] =
      (sums[delta.inventoryItemId] ?? 0) + delta.quantityDeltaMilli;
    return sums;
  }, {});
}

describe('calculateDeltas', () => {
  it('adds quantity to the destination for INCOMING', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'INCOMING',
        source: null,
        destination: warehouse,
        quantityMilli: 2500,
      }),
    );

    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'inventory-a',
          holder: warehouse,
          quantityDeltaMilli: 2500,
        },
      ],
    });
  });

  it('subtracts quantity from the source for OUTGOING', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'OUTGOING',
        source: warehouse,
        destination: null,
        quantityMilli: 1000,
      }),
    );

    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'inventory-a',
          holder: warehouse,
          quantityDeltaMilli: -1000,
        },
      ],
    });
  });

  it('leaves the total unchanged for TRANSFER', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'TRANSFER',
        source: warehouse,
        destination: unitA,
        quantityMilli: 1500,
      }),
    );

    expect(result.ok).toBe(true);
    expect(result.ok && totalByItem(result.value)).toEqual({
      'inventory-a': 0,
    });
    expect(result.ok && result.value).toHaveLength(2);
  });

  it('requires a destination for INCOMING', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'INCOMING',
        source: null,
        destination: null,
        quantityMilli: 1000,
      }),
    );

    expect(result.ok === false && result.error.code).toBe(
      'DESTINATION_REQUIRED',
    );
  });

  it('requires a source for OUTGOING', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'OUTGOING',
        source: null,
        destination: null,
        quantityMilli: 1000,
      }),
    );

    expect(result.ok === false && result.error.code).toBe('SOURCE_REQUIRED');
  });

  it('rejects a transfer between identical holders', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'TRANSFER',
        source: warehouse,
        destination: { locationId: 'warehouse', personId: null },
        quantityMilli: 1000,
      }),
    );

    expect(result.ok === false && result.error.code).toBe('SAME_ENDPOINT');
  });

  it.each(['2026-02-29', '2026-2-03', '2026-01-01T00:00:00.000Z'])(
    'rejects invalid operation date %j',
    (operationDate) => {
      const result = calculateDeltas({
        ...movement({
          primitive: 'INCOMING',
          source: null,
          destination: warehouse,
          quantityMilli: 1000,
        }),
        operationDate,
      });

      expect(result.ok === false && result.error.code).toBe(
        'OPERATION_DATE_INVALID',
      );
    },
  );

  it('rejects an operation without lines', () => {
    const result = calculateDeltas({
      primitive: 'INCOMING',
      operationDate: '2026-08-13',
      source: null,
      destination: warehouse,
      lines: [],
    });

    expect(result.ok === false && result.error.code).toBe(
      'OPERATION_LINES_REQUIRED',
    );
  });

  it('rejects a duplicated inventory item', () => {
    const result = calculateDeltas({
      primitive: 'INCOMING',
      operationDate: '2026-08-13',
      source: null,
      destination: warehouse,
      lines: [
        { inventoryItemId: 'inventory-a', quantityMilli: 1000 },
        { inventoryItemId: 'inventory-a', quantityMilli: 2000 },
      ],
    });

    expect(result.ok === false && result.error.code).toBe(
      'DUPLICATE_INVENTORY_ITEM',
    );
  });

  it('rejects a non-positive quantity', () => {
    const result = calculateDeltas(
      movement({
        primitive: 'INCOMING',
        source: null,
        destination: warehouse,
        quantityMilli: 0,
      }),
    );

    expect(result.ok === false && result.error.code).toBe(
      'QUANTITY_NOT_POSITIVE',
    );
  });
});
