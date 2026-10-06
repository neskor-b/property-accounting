import { describe, expect, it } from 'vitest';
import type { InventoryCardDto } from '../../src/shared/contracts';
import {
  buildInventoryAllocationRows,
  countAssignedPeople,
} from '../../src/features/inventory/model/buildInventoryAllocationRows';

type Holder = InventoryCardDto['holderDistribution'][number];

describe('buildInventoryAllocationRows', () => {
  it('builds a collapsed location summary with responsible people as child rows', () => {
    const holders: readonly Holder[] = [
      {
        locationId: 'warehouse',
        locationName: 'A-склад',
        personId: 'ivan',
        personName: 'Іван',
        serviceOperationId: null,
        servedSince: null,
        serviceText: 'на зберіганні',
        quantityMilli: 5000,
        valueMinor: 50000,
      },
      {
        locationId: 'office',
        locationName: 'B-офіс',
        personId: 'maria',
        personName: 'Марія',
        serviceOperationId: null,
        servedSince: null,
        serviceText: 'на зберіганні',
        quantityMilli: 15000,
        valueMinor: 150000,
      },
      {
        locationId: 'warehouse',
        locationName: 'A-склад',
        personId: 'andrii',
        personName: 'Андрій',
        serviceOperationId: null,
        servedSince: null,
        serviceText: 'на зберіганні',
        quantityMilli: 10000,
        valueMinor: 100000,
      },
    ];

    const rows = buildInventoryAllocationRows(holders, 30000);

    expect(countAssignedPeople(holders)).toBe(3);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      key: 'location:warehouse',
      locationId: 'warehouse',
      locationName: 'A-склад',
      personName: null,
      quantityMilli: 15000,
      valueMinor: 150000,
      assignedPersonCount: 2,
      hasUnassigned: false,
      isLocationSummary: true,
    });
    expect(rows[0]?.sharePercent).toBe(50);
    expect(rows[0]?.children?.map((row) => ({
      locationName: row.locationName,
      personName: row.personName,
      quantityMilli: row.quantityMilli,
      valueMinor: row.valueMinor,
      isLocationSummary: row.isLocationSummary,
    }))).toEqual([
      {
        locationName: '',
        personName: 'Андрій',
        quantityMilli: 10000,
        valueMinor: 100000,
        isLocationSummary: false,
      },
      {
        locationName: '',
        personName: 'Іван',
        quantityMilli: 5000,
        valueMinor: 50000,
        isLocationSummary: false,
      },
    ]);
    expect(rows[0]?.children?.[0]?.sharePercent).toBeCloseTo(33.333, 3);
    expect(rows[0]?.children?.[1]?.sharePercent).toBeCloseTo(16.667, 3);

    expect(rows[1]).toMatchObject({
      key: 'holder:office:maria',
      locationName: 'B-офіс',
      personName: 'Марія',
      quantityMilli: 15000,
      valueMinor: 150000,
      assignedPersonCount: 1,
      hasUnassigned: false,
      isLocationSummary: false,
    });
    expect(rows[1]?.sharePercent).toBe(50);
    expect(rows[1]?.children).toBeUndefined();
  });

  it('marks an unassigned part inside a location group', () => {
    const holders: readonly Holder[] = [
      {
        locationId: 'warehouse',
        locationName: 'Склад',
        personId: null,
        personName: null,
        serviceOperationId: null,
        servedSince: null,
        serviceText: 'на зберіганні',
        quantityMilli: 2000,
        valueMinor: 20000,
      },
      {
        locationId: 'warehouse',
        locationName: 'Склад',
        personId: 'ivan',
        personName: 'Іван',
        serviceOperationId: null,
        servedSince: null,
        serviceText: 'на зберіганні',
        quantityMilli: 3000,
        valueMinor: 30000,
      },
    ];

    const rows = buildInventoryAllocationRows(holders, 5000);

    expect(rows[0]).toMatchObject({
      quantityMilli: 5000,
      assignedPersonCount: 1,
      hasUnassigned: true,
      isLocationSummary: true,
    });
  });
});
