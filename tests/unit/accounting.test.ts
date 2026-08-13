import { describe, expect, it } from 'vitest';
import { calculateDeltas } from '../../src/domain/accounting';
import type { BalanceDelta, Holder } from '../../src/domain/inventory';
import type {
  OperationDraft,
  OperationKind,
} from '../../src/domain/operations';
import { err, ok } from '../../src/domain/result';

const warehouse: Holder = { locationId: 'warehouse', personId: null };
const unitA: Holder = { locationId: 'unit-a', personId: 'person-a' };

type DraftFixture = {
  kind: OperationKind;
  source: Holder | null;
  destination: Holder | null;
  quantity: number;
};

function draft(fixture: DraftFixture): OperationDraft {
  return {
    kind: fixture.kind,
    source: fixture.source,
    destination: fixture.destination,
    lines: [{ inventoryItemId: 'inventory-a', quantity: fixture.quantity }],
  };
}

function sumDeltasByInventoryItem(
  deltas: BalanceDelta[],
): Record<string, number> {
  return deltas.reduce<Record<string, number>>((sums, delta) => {
    sums[delta.inventoryItemId] =
      (sums[delta.inventoryItemId] ?? 0) + delta.quantityDelta;
    return sums;
  }, {});
}

describe('calculateDeltas', () => {
  it.each([
    [
      'OPENING',
      null,
      warehouse,
      5,
      [
        {
          inventoryItemId: 'inventory-a',
          holder: warehouse,
          quantityDelta: 5,
        },
      ],
    ],
    [
      'RECEIPT',
      null,
      warehouse,
      5,
      [
        {
          inventoryItemId: 'inventory-a',
          holder: warehouse,
          quantityDelta: 5,
        },
      ],
    ],
    [
      'TRANSFER',
      warehouse,
      unitA,
      3,
      [
        {
          inventoryItemId: 'inventory-a',
          holder: warehouse,
          quantityDelta: -3,
        },
        {
          inventoryItemId: 'inventory-a',
          holder: unitA,
          quantityDelta: 3,
        },
      ],
    ],
    [
      'WRITEOFF',
      unitA,
      null,
      2,
      [
        {
          inventoryItemId: 'inventory-a',
          holder: unitA,
          quantityDelta: -2,
        },
      ],
    ],
    [
      'DISPOSAL',
      unitA,
      null,
      4,
      [
        {
          inventoryItemId: 'inventory-a',
          holder: unitA,
          quantityDelta: -4,
        },
      ],
    ],
  ] as const)(
    '%s produces the required balance deltas',
    (kind, source, destination, quantity, expected) => {
      expect(
        calculateDeltas(draft({ kind, source, destination, quantity })),
      ).toEqual(ok(expected));
    },
  );

  it.each([0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Infinity, -Infinity])(
    'rejects a quantity that is not a safe integer: %s',
    (quantity) => {
      expect(
        calculateDeltas(
          draft({
            kind: 'RECEIPT',
            source: null,
            destination: warehouse,
            quantity,
          }),
        ),
      ).toEqual(
        err({
          code: 'QUANTITY_NOT_INTEGER',
          message: 'Кількість має бути цілим безпечним числом',
        }),
      );
    },
  );

  it.each([
    ['OPENING', null, warehouse],
    ['RECEIPT', null, warehouse],
    ['TRANSFER', warehouse, unitA],
    ['WRITEOFF', unitA, null],
    ['DISPOSAL', unitA, null],
  ] as const)(
    '%s rejects quantities that are not positive',
    (kind, source, destination) => {
      expect(
        calculateDeltas(
          draft({ kind, source, destination, quantity: 0 }),
        ),
      ).toEqual(
        err({
          code: 'QUANTITY_NOT_POSITIVE',
          message: 'Кількість має бути більшою за нуль',
        }),
      );
      expect(
        calculateDeltas(
          draft({ kind, source, destination, quantity: -1 }),
        ),
      ).toEqual(
        err({
          code: 'QUANTITY_NOT_POSITIVE',
          message: 'Кількість має бути більшою за нуль',
        }),
      );
    },
  );

  it.each(['TRANSFER', 'WRITEOFF', 'DISPOSAL'] as const)(
    '%s rejects a missing source',
    (kind) => {
      expect(
        calculateDeltas(
          draft({ kind, source: null, destination: unitA, quantity: 1 }),
        ),
      ).toEqual(
        err({
          code: 'SOURCE_REQUIRED',
          message: 'Для операції потрібно вказати джерело',
        }),
      );
    },
  );

  it.each(['OPENING', 'RECEIPT', 'TRANSFER'] as const)(
    '%s rejects a missing destination',
    (kind) => {
      expect(
        calculateDeltas(
          draft({ kind, source: warehouse, destination: null, quantity: 1 }),
        ),
      ).toEqual(
        err({
          code: 'DESTINATION_REQUIRED',
          message: 'Для операції потрібно вказати отримувача',
        }),
      );
    },
  );

  it('rejects a transfer between identical endpoints', () => {
    expect(
      calculateDeltas(
        draft({
          kind: 'TRANSFER',
          source: warehouse,
          destination: warehouse,
          quantity: 1,
        }),
      ),
    ).toEqual(
      err({
        code: 'SAME_ENDPOINT',
        message: 'Джерело й отримувач мають відрізнятися',
      }),
    );
  });

  it('allows a transfer between different people at the same location', () => {
    const sameLocationOtherPerson: Holder = {
      locationId: warehouse.locationId,
      personId: 'person-b',
    };

    expect(
      calculateDeltas(
        draft({
          kind: 'TRANSFER',
          source: warehouse,
          destination: sameLocationOtherPerson,
          quantity: 1,
        }),
      ),
    ).toEqual(
      ok([
        {
          inventoryItemId: 'inventory-a',
          holder: warehouse,
          quantityDelta: -1,
        },
        {
          inventoryItemId: 'inventory-a',
          holder: sameLocationOtherPerson,
          quantityDelta: 1,
        },
      ]),
    );
  });

  it('rejects duplicate inventory item lines', () => {
    const operation = draft({
      kind: 'RECEIPT',
      source: null,
      destination: warehouse,
      quantity: 1,
    });
    operation.lines.push({ inventoryItemId: 'inventory-a', quantity: 2 });

    expect(calculateDeltas(operation)).toEqual(
      err({
        code: 'DUPLICATE_INVENTORY_ITEM',
        message: 'Інвентарний номер не можна дублювати в операції',
      }),
    );
  });

  it('rejects an operation without inventory item lines', () => {
    const operation = draft({
      kind: 'RECEIPT',
      source: null,
      destination: warehouse,
      quantity: 1,
    });
    operation.lines = [];

    expect(calculateDeltas(operation)).toEqual(
      err({
        code: 'OPERATION_LINES_REQUIRED',
        message: 'Операція має містити щонайменше один рядок майна',
      }),
    );
  });

  it('rejects a blank inventory item ID', () => {
    const operation = draft({
      kind: 'RECEIPT',
      source: null,
      destination: warehouse,
      quantity: 1,
    });
    operation.lines[0].inventoryItemId = '   ';

    expect(calculateDeltas(operation)).toEqual(
      err({
        code: 'INVENTORY_ITEM_ID_REQUIRED',
        message: 'Інвентарний номер є обов’язковим',
      }),
    );
  });

  it('returns an independent error value for every failure', () => {
    const invalidOperation = draft({
      kind: 'RECEIPT',
      source: null,
      destination: warehouse,
      quantity: 0,
    });
    const firstResult = calculateDeltas(invalidOperation);
    if (!firstResult.ok) {
      (firstResult.error as { message: string }).message = 'Змінено споживачем';
    }

    expect(calculateDeltas(invalidOperation)).toEqual(
      err({
        code: 'QUANTITY_NOT_POSITIVE',
        message: 'Кількість має бути більшою за нуль',
      }),
    );
  });

  it('conserves the quantity of every inventory item in a transfer', () => {
    const operation = draft({
      kind: 'TRANSFER',
      source: warehouse,
      destination: unitA,
      quantity: 3,
    });
    operation.lines.push({ inventoryItemId: 'inventory-b', quantity: 7 });

    const result = calculateDeltas(operation);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(sumDeltasByInventoryItem(result.value)).toEqual({
        'inventory-a': 0,
        'inventory-b': 0,
      });
    }
  });

  it('increases total quantity for a receipt', () => {
    const result = calculateDeltas(
      draft({
        kind: 'RECEIPT',
        source: null,
        destination: warehouse,
        quantity: 5,
      }),
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      const total = result.value.reduce(
        (sum, delta) => sum + delta.quantityDelta,
        0,
      );
      expect(total).toBeGreaterThan(0);
    }
  });

  it.each(['WRITEOFF', 'DISPOSAL'] as const)(
    '%s decreases total quantity',
    (kind) => {
      const result = calculateDeltas(
        draft({ kind, source: unitA, destination: null, quantity: 5 }),
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        const total = result.value.reduce(
          (sum, delta) => sum + delta.quantityDelta,
          0,
        );
        expect(total).toBeLessThan(0);
      }
    },
  );
});
