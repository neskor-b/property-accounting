import { describe, expect, it } from 'vitest';
import { postingConsequences } from '../../src/features/operations/model/posting-consequences';
import type { MovementPrimitive } from '../../src/shared/operations/movement';

const sourceBalances = [
  { inventoryItemId: 'item', servedSince: null, quantityMilli: 10000 },
  {
    inventoryItemId: 'item',
    servedSince: '2026-10-01',
    quantityMilli: 5000,
  },
];

describe('posting consequence recipient balances', () => {
  it.each([
    ['COMMISSION', null, 10000, 8000, 5000, 7000],
    ['DECOMMISSION', '2026-10-01', 5000, 3000, 10000, 12000],
    ['TRANSFER', '2026-10-01', 5000, 3000, 3000, 5000],
    ['INCOMING', null, undefined, undefined, 7000, 9000],
    ['OUTGOING', null, 10000, 8000, undefined, undefined],
  ] as const)(
    '%s previews the correct source and recipient shares',
    (primitive, servedSince, beforeSource, afterSource, beforeDestination, afterDestination) => {
      const result = postingConsequences({
        primitive: primitive as MovementPrimitive,
        lines: [
          {
            lineIndex: 0,
            inventoryItemId: 'item',
            servedSince,
            operationDate: '2026-10-01',
            label: 'Майно',
            quantityMilli: 2000,
          },
        ],
        sourceBalances,
        destinationBalances: [
          { ...sourceBalances[0], quantityMilli: 7000 },
          { ...sourceBalances[1], quantityMilli: 3000 },
        ],
      });
      const source = result.find((row) => row.holder === 'SOURCE');
      const destination = result.find((row) => row.holder === 'DESTINATION');
      expect(source?.availableMilli).toBe(beforeSource);
      expect(source?.afterMilli).toBe(afterSource);
      expect(destination?.availableMilli).toBe(beforeDestination);
      expect(destination?.afterMilli).toBe(afterDestination);
    },
  );
});
