import { describe, expect, it } from 'vitest';
import type { InventoryCardDto } from '../../src/shared/contracts';
import { shareActionsFor } from '../../src/features/inventory/model/allocation-share-actions';
import {
  buildAllocationTree,
  initialExpandedKeys,
  responsibleCount,
  visibleRowCount,
  type AllocationTreeRow,
} from '../../src/features/inventory/model/buildAllocationTree';
import {
  buildInventoryAllocationRows,
  type InventoryAllocationLocation,
} from '../../src/features/inventory/model/buildInventoryAllocationRows';

type Share = InventoryCardDto['holderDistribution'][number];

function share(overrides: Partial<Share> = {}): Share {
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
    valueMinor: 1000,
    ...overrides,
  };
}

function launched(serviceOperationId: string, overrides: Partial<Share> = {}): Share {
  return share({ serviceOperationId, servedSince: '2026-09-01', servicePeriodText: '1 місяць', ...overrides });
}

function locationRow(shares: readonly Share[] = [share()]): AllocationTreeRow {
  return buildAllocationTree(buildInventoryAllocationRows(shares))[0];
}

function personRow(input: { readonly stored: boolean; readonly served: number }): AllocationTreeRow {
  const shares = [
    ...(input.stored ? [share()] : []),
    ...Array.from({ length: input.served }, (_, index) => launched(`launch-${index}`)),
  ];
  return (locationRow(shares).children ?? [])[0];
}

function serviceRow(): AllocationTreeRow {
  return (personRow({ stored: false, served: 1 }).children ?? [])[0];
}

// Stable keys make the expected expansion readable; the builder's own keys are JSON tuples.
function withKeys(locations: readonly InventoryAllocationLocation[], key: string) {
  return locations.map((location) => ({
    ...location,
    key,
    children: location.children.map((person, index) => ({ ...person, key: `person-${index + 1}` })),
  }));
}

function location(key: string): InventoryAllocationLocation {
  return withKeys(buildInventoryAllocationRows([share()]), key)[0];
}

// One location, two people, the first with three launches.
const tree = buildAllocationTree(
  withKeys(
    buildInventoryAllocationRows([
      launched('a', { servedSince: '2026-09-01' }),
      launched('b', { servedSince: '2026-09-02' }),
      launched('c', { servedSince: '2026-09-03' }),
      share({ personId: 'yarema', personName: 'Ярема' }),
    ]),
    'loc',
  ),
);

describe('shareActionsFor', () => {
  it('offers commission only for stored shares', () =>
    expect(shareActionsFor(personRow({ stored: true, served: 0 })).map((a) => a.action)).toEqual([
      'TRANSFER',
      'OUTGOING',
      'COMMISSION',
    ]));

  it('offers decommission only for served shares', () =>
    expect(shareActionsFor(serviceRow()).map((a) => a.action)).toEqual([
      'TRANSFER',
      'OUTGOING',
      'DECOMMISSION',
    ]));

  it('offers nothing on a location row', () => expect(shareActionsFor(locationRow())).toEqual([]));

  it('targets the first eligible share of a person per action', () => {
    const entries = shareActionsFor(personRow({ stored: true, served: 2 }));

    expect(entries.map((entry) => [entry.action, entry.share.serviceOperationId])).toEqual([
      ['TRANSFER', null],
      ['OUTGOING', null],
      ['COMMISSION', null],
      ['DECOMMISSION', 'launch-0'],
    ]);
  });
});

describe('allocation tree expansion', () => {
  it('counts rows of expanded branches only', () =>
    expect(visibleRowCount(tree, ['loc', 'person-1'])).toBe(6));

  it('expands the only location before the user chooses', () =>
    expect(initialExpandedKeys([location('loc')], null)).toEqual(['loc']));

  it('keeps what the user chose', () => expect(initialExpandedKeys([location('loc')], [])).toEqual([]));

  it('counts the people of a location who are named', () =>
    expect(
      responsibleCount(locationRow([share(), share({ personId: null, personName: null })])),
    ).toBe(1));
});
