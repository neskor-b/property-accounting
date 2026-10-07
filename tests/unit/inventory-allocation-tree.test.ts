import { expect, it } from 'vitest';
import { buildInventoryAllocationRows } from '../../src/features/inventory/model/buildInventoryAllocationRows';
import { buildAllocationTree } from '../../src/features/inventory/model/buildAllocationTree';

it('keeps location/person totals and exposes only individual service shares as leaves', () => {
  const base = {
    locationId: 'l',
    locationName: 'Склад',
    personId: 'p',
    personName: 'Іван',
    valueMinor: 0,
    serviceText: '',
    servicePeriodText: null,
  };
  const locations = buildInventoryAllocationRows([
    { ...base, quantityMilli: 2500, serviceOperationId: null, servedSince: null },
    { ...base, quantityMilli: 1000, serviceOperationId: 'a', servedSince: '2026-10-01' },
    { ...base, quantityMilli: 3000, serviceOperationId: 'b', servedSince: '2026-10-01' },
    {
      ...base,
      personId: null,
      personName: null,
      quantityMilli: 500,
      serviceOperationId: null,
      servedSince: null,
    },
  ]);
  const tree = buildAllocationTree(locations);
  expect(tree[0]).toMatchObject({ kind: 'location', storedMilli: 3000, serviceMilli: 4000 });
  const person = (tree[0].children ?? [])[0];
  expect(person).toMatchObject({ kind: 'person', storedMilli: 2500, serviceMilli: 4000 });
  expect(person.children).toHaveLength(2);
  expect(person.children?.map((row) => [row.serviceMilli, row.share?.serviceOperationId])).toEqual([
    [1000, 'a'],
    [3000, 'b'],
  ]);
  expect((tree[0].children ?? [])[1].children).toBeUndefined();
  expect(new Set(person.children?.map((row) => row.key)).size).toBe(2);
  expect(buildAllocationTree([])).toEqual([]);
});

it('preserves every holder and share across a large distribution without mixing locations', () => {
  const shares = Array.from({ length: 50 }, (_, location) =>
    Array.from({ length: 30 }, (_, person) =>
      Array.from({ length: 3 }, (_, entry) => ({
        locationId: `location-${location}`,
        locationName: `Місце ${location}`,
        personId: `person-${person}`,
        personName: `Особа ${person}`,
        quantityMilli: 1000,
        valueMinor: 0,
        serviceText: '',
        servicePeriodText: null,
        serviceOperationId: entry ? `operation-${location}-${person}-${entry}` : null,
        servedSince: entry ? '2026-10-01' : null,
      })),
    ).flat(),
  ).flat();
  const tree = buildAllocationTree(buildInventoryAllocationRows(shares));
  expect(tree).toHaveLength(50);
  expect(tree.reduce((sum, row) => sum + (row.storedMilli ?? 0), 0)).toBe(1500000);
  expect(tree.reduce((sum, row) => sum + row.serviceMilli, 0)).toBe(3000000);
  const people = tree.flatMap((row) => row.children ?? []);
  const entries = people.flatMap((row) => row.children ?? []);
  expect(people).toHaveLength(1500);
  expect(entries).toHaveLength(3000);
  expect(new Set([...tree, ...people, ...entries].map((row) => row.key)).size).toBe(4550);
});
