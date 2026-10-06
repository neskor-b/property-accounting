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
    quantityMilli: 1000,
    valueMinor: 10000,
    ...overrides,
  };
}

describe('buildInventoryAllocationRows', () => {
  it('builds one row per share', () => {
    const shares: readonly Share[] = [
      share({ locationId: 'warehouse', locationName: 'Склад', personId: null, personName: null, quantityMilli: 5000 }),
      share({
        serviceOperationId: 'commission-late',
        servedSince: '2026-10-12',
        serviceText: 'з 12.10.2026 · 0 днів',
        quantityMilli: 10000,
      }),
      share({
        serviceOperationId: 'commission-early',
        servedSince: '2026-10-05',
        serviceText: 'з 05.10.2026 · 7 днів',
        quantityMilli: 10000,
      }),
    ];

    const { rows } = buildInventoryAllocationRows(shares);

    expect(rows.map((row) => ({
      key: row.key,
      locationName: row.locationName,
      personName: row.personName,
      serviceText: row.serviceText,
      quantityMilli: row.quantityMilli,
    }))).toEqual([
      {
        key: 'division-a:petro:commission-early',
        locationName: 'Підрозділ А',
        personName: 'Петро',
        serviceText: 'з 05.10.2026 · 7 днів',
        quantityMilli: 10000,
      },
      {
        key: 'division-a:petro:commission-late',
        locationName: 'Підрозділ А',
        personName: 'Петро',
        serviceText: 'з 12.10.2026 · 0 днів',
        quantityMilli: 10000,
      },
      {
        key: 'warehouse::',
        locationName: 'Склад',
        personName: null,
        serviceText: 'на зберіганні',
        quantityMilli: 5000,
      },
    ]);
  });

  it('summarizes the launched quantity', () => {
    const shares: readonly Share[] = [
      share({ serviceOperationId: 'commission-early', servedSince: '2026-10-05', quantityMilli: 10000 }),
      share({ serviceOperationId: 'commission-late', servedSince: '2026-10-12', quantityMilli: 10000 }),
      share({ locationId: 'warehouse', locationName: 'Склад', personId: null, personName: null, quantityMilli: 5000 }),
    ];

    expect(buildInventoryAllocationRows(shares).serviceSummary).toBe('в експлуатації 20 з 25');
  });
});
