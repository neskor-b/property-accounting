import { describe, expect, it } from 'vitest';
import type { InventoryCardDto } from '../../src/shared/contracts';
import { buildInventoryAllocationRows } from '../../src/features/inventory/model/buildInventoryAllocationRows';

type Share = InventoryCardDto['holderDistribution'][number];

function share(overrides: Partial<Share>): Share {
  return {
    locationId: 'division-a',
    locationName: 'Підрозділ А',
    personId: 'petro',
    personName: 'Петро',
    serviceOperationId: null,
    servedSince: null,
    serviceText: 'на зберіганні',
    servicePeriodText: null,
    quantityMilli: 1000,
    valueMinor: 10000,
    ...overrides,
  };
}

describe('buildInventoryAllocationRows', () => {
  it('groups locations and people with exact storage and service totals', () => {
    const rows = buildInventoryAllocationRows([
      share({ quantityMilli: 2500, valueMinor: 25000 }),
      share({
        serviceOperationId: 'early',
        servedSince: '2026-10-01',
        quantityMilli: 3000,
        valueMinor: 30000,
      }),
      share({ personId: 'ivan', personName: 'Іван', quantityMilli: 4000, valueMinor: 40000 }),
      share({
        locationId: 'warehouse',
        locationName: 'Склад',
        personId: null,
        personName: null,
        quantityMilli: 5000,
        valueMinor: 50000,
      }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      label: 'Підрозділ А',
      quantityMilli: 9500,
      inServiceMilli: 3000,
    });
    expect(rows[0].children).toMatchObject([
      { label: 'Іван', quantityMilli: 4000, inServiceMilli: 0 },
      { label: 'Петро', quantityMilli: 5500, inServiceMilli: 3000 },
    ]);
    expect(rows[0].children[1].storedShare?.quantityMilli).toBe(2500);
    expect(rows[0].children[1].serviceShares).toHaveLength(1);
    expect(rows[1].children[0].serviceShares).toEqual([]);
    expect(rows[1].children).toMatchObject([
      { label: 'Без відповідальної особи', quantityMilli: 5000 },
    ]);
  });

  it('keeps separate commissions on the same date and stable keys when input order changes', () => {
    const shares = [
      share({ serviceOperationId: 'late', servedSince: '2026-10-05' }),
      share({ serviceOperationId: 'early-b', servedSince: '2026-10-01' }),
      share({ serviceOperationId: 'early-a', servedSince: '2026-10-01' }),
      share({}),
    ];
    const rows = buildInventoryAllocationRows(shares);
    const person = rows[0].children[0];
    expect(person.serviceShares).toMatchObject([
      { serviceOperationId: 'early-a' },
      { serviceOperationId: 'early-b' },
      { serviceOperationId: 'late' },
    ]);
    expect(new Set(person.serviceShares.map((row) => row.key)).size).toBe(3);
    expect(person.storedShare).toMatchObject({ serviceOperationId: null, quantityMilli: 1000 });
    expect(buildInventoryAllocationRows([...shares].reverse())).toEqual(rows);
  });

  it('groups by identity, not matching display names', () => {
    const rows = buildInventoryAllocationRows([
      share({}),
      share({ personId: 'another-petro' }),
      share({ locationId: 'another-location' }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].children).toHaveLength(2);
    expect(rows[1].children).toHaveLength(1);
    expect(buildInventoryAllocationRows([])).toEqual([]);
  });
});
