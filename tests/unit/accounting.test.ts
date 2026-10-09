import { describe, expect, it } from 'vitest';
import { calculateDeltas } from '../../src/domain/operations/accounting';
import type { BalanceDelta, Holder } from '../../src/domain/inventory/inventory';
import type { MovementPrimitive } from '../../src/domain/operations/movement';
import type { PostedMovement } from '../../src/domain/operations/operations';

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
    operationId: 'op-1',
    operationDate: '2026-08-13',
    source: fixture.source,
    destination: fixture.destination,
    lines: [
      {
        inventoryItemId: 'inventory-a',
        quantityMilli: fixture.quantityMilli,
        servedSince: null,
      },
    ],
  };
}

function totalByItem(deltas: BalanceDelta[]): Record<string, number> {
  return deltas.reduce<Record<string, number>>((sums, delta) => {
    sums[delta.inventoryItemId] = (sums[delta.inventoryItemId] ?? 0) + delta.quantityDeltaMilli;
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
          servedSince: null,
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
          servedSince: null,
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

    expect(result.ok === false && result.error.code).toBe('DESTINATION_REQUIRED');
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

      expect(result.ok === false && result.error.code).toBe('OPERATION_DATE_INVALID');
    },
  );

  it('rejects an operation without lines', () => {
    const result = calculateDeltas({
      operationId: 'op-1',
      primitive: 'INCOMING',
      operationDate: '2026-08-13',
      source: null,
      destination: warehouse,
      lines: [],
    });

    expect(result.ok === false && result.error.code).toBe('OPERATION_LINES_REQUIRED');
  });

  it('rejects a duplicated share', () => {
    const result = calculateDeltas({
      operationId: 'op-1',
      primitive: 'INCOMING',
      operationDate: '2026-08-13',
      source: null,
      destination: warehouse,
      lines: [
        {
          inventoryItemId: 'inventory-a',
          quantityMilli: 1000,
          servedSince: null,
        },
        {
          inventoryItemId: 'inventory-a',
          quantityMilli: 2000,
          servedSince: null,
        },
      ],
    });

    expect(result.ok === false && result.error.code).toBe('DUPLICATE_SHARE');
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

    expect(result.ok === false && result.error.code).toBe('QUANTITY_NOT_POSITIVE');
  });
});

const petro: Holder = { locationId: 'unit-a', personId: 'petro' };
const ivan: Holder = { locationId: 'unit-a', personId: 'ivan' };

function shareMovement(
  overrides: Pick<PostedMovement, 'primitive' | 'source' | 'destination'> & {
    operationId?: string;
    lines: PostedMovement['lines'];
  },
): PostedMovement {
  return { operationId: 'op-7', operationDate: '2026-08-13', ...overrides };
}

const stored = (quantityMilli = 10000) => ({
  inventoryItemId: 'vest',
  quantityMilli,
  servedSince: null,
});
const launched = (quantityMilli = 10000) => ({
  inventoryItemId: 'vest',
  quantityMilli,
  servedSince: '2026-08-12',
});

function errorCode(result: ReturnType<typeof calculateDeltas>) {
  return result.ok === false ? result.error.code : undefined;
}

describe('calculateDeltas with launched shares', () => {
  it('commissions a stored share under its operation date', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'COMMISSION',
        source: petro,
        destination: petro,
        lines: [stored()],
      }),
    );

    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'vest',
          holder: petro,
          servedSince: null,
          quantityDeltaMilli: -10000,
        },
        {
          inventoryItemId: 'vest',
          holder: petro,
          servedSince: '2026-08-13',
          quantityDeltaMilli: 10000,
        },
      ],
    });
  });

  it('refuses commissioning a share already in service', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'COMMISSION',
        source: petro,
        destination: petro,
        lines: [launched()],
      }),
    );
    expect(errorCode(result)).toBe('SHARE_NOT_IN_STORAGE');
  });

  it('decommissions a share back to storage', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'DECOMMISSION',
        source: petro,
        destination: petro,
        lines: [launched()],
      }),
    );
    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'vest',
          holder: petro,
          servedSince: '2026-08-12',
          quantityDeltaMilli: -10000,
        },
        {
          inventoryItemId: 'vest',
          holder: petro,
          servedSince: null,
          quantityDeltaMilli: 10000,
        },
      ],
    });
  });

  it('refuses decommissioning a stored share', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'DECOMMISSION',
        source: petro,
        destination: petro,
        lines: [stored()],
      }),
    );
    expect(errorCode(result)).toBe('SHARE_NOT_IN_SERVICE');
  });

  it.each(['COMMISSION', 'DECOMMISSION'] as const)(
    'refuses a %s state change across holders',
    (primitive) => {
      const result = calculateDeltas(
        shareMovement({
          primitive,
          source: petro,
          destination: ivan,
          lines: [primitive === 'COMMISSION' ? stored() : launched()],
        }),
      );
      expect(errorCode(result)).toBe('HOLDER_MISMATCH');
    },
  );

  it('requires both holders for a state change', () => {
    expect(
      errorCode(
        calculateDeltas(
          shareMovement({
            primitive: 'COMMISSION',
            source: null,
            destination: petro,
            lines: [stored()],
          }),
        ),
      ),
    ).toBe('SOURCE_REQUIRED');
    expect(
      errorCode(
        calculateDeltas(
          shareMovement({
            primitive: 'COMMISSION',
            source: petro,
            destination: null,
            lines: [stored()],
          }),
        ),
      ),
    ).toBe('DESTINATION_REQUIRED');
  });

  it('carries the launch through a transfer', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'TRANSFER',
        source: petro,
        destination: ivan,
        lines: [launched()],
      }),
    );
    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'vest',
          holder: petro,
          servedSince: '2026-08-12',
          quantityDeltaMilli: -10000,
        },
        {
          inventoryItemId: 'vest',
          holder: ivan,
          servedSince: '2026-08-12',
          quantityDeltaMilli: 10000,
        },
      ],
    });
  });

  it('receives into storage', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'INCOMING',
        source: null,
        destination: ivan,
        lines: [stored()],
      }),
    );
    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'vest',
          holder: ivan,
          servedSince: null,
          quantityDeltaMilli: 10000,
        },
      ],
    });
  });

  it('refuses a launch on an incoming line', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'INCOMING',
        source: null,
        destination: ivan,
        lines: [launched()],
      }),
    );
    expect(errorCode(result)).toBe('SHARE_NOT_IN_STORAGE');
  });

  it('writes off from a launched share', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'OUTGOING',
        source: petro,
        destination: null,
        lines: [launched()],
      }),
    );
    expect(result).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'vest',
          holder: petro,
          servedSince: '2026-08-12',
          quantityDeltaMilli: -10000,
        },
      ],
    });
  });

  it('accepts two shares of one item in one operation', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'OUTGOING',
        source: petro,
        destination: null,
        lines: [stored(2000), launched(1000)],
      }),
    );
    expect(result.ok).toBe(true);
  });

  it('refuses the same share twice', () => {
    const result = calculateDeltas(
      shareMovement({
        primitive: 'OUTGOING',
        source: petro,
        destination: null,
        lines: [launched(1000), launched(2000)],
      }),
    );
    expect(errorCode(result)).toBe('DUPLICATE_SHARE');
  });
});

it.each(['2026-02-30', '123e4567-e89b-12d3-a456-426614174000', undefined])(
  'refuses invalid servedSince %j in the domain',
  (servedSince) => {
    const request = shareMovement({
      primitive: 'OUTGOING',
      source: petro,
      destination: null,
      lines: [{ ...launched(), servedSince: servedSince as string }],
    });
    expect(errorCode(calculateDeltas(request))).toBe('SERVICE_DATE_INVALID');
  },
);
