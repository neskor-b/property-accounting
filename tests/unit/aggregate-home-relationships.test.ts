import { expect, it } from 'vitest';
import { CatalogValueOverflowError } from '../../src/infrastructure/database/read-or-storage-failure';
import { aggregateHomeRelationships } from '../../src/infrastructure/database/home/aggregate-home-relationships';
import type { HomeBalanceRow } from '../../src/infrastructure/database/home/home-balance-row';
import type { HomeRelationshipsDto } from '../../src/shared/home/contract';

const common = {
  sourceId: 'source-a',
  sourceName: 'Джерело А',
  categoryId: 'category-a',
  categoryName: 'Категорія А',
  bookId: 'book-a',
  bookName: 'Книга А',
  locationId: 'location-a',
  locationName: 'Склад А',
} as const;

const rows: readonly HomeBalanceRow[] = [
  {
    ...common,
    inventoryItemId: 'item-a',
    unitPriceMinor: 100,
    personId: 'person-a',
    personName: 'Петро',
    servedSince: null,
    quantityMilli: 1000,
  },
  {
    ...common,
    inventoryItemId: 'item-a',
    unitPriceMinor: 100,
    personId: 'person-a',
    personName: 'Петро',
    servedSince: '2026-10-01',
    quantityMilli: 1000,
  },
  {
    ...common,
    inventoryItemId: 'item-a',
    unitPriceMinor: 100,
    personId: null,
    personName: null,
    servedSince: '2026-10-02',
    quantityMilli: 1000,
  },
  {
    ...common,
    inventoryItemId: 'item-b',
    unitPriceMinor: 0,
    personId: 'person-b',
    personName: 'Іван',
    servedSince: null,
    quantityMilli: 1000,
  },
];

const onlyMissingRows: readonly HomeBalanceRow[] = [
  {
    ...common,
    inventoryItemId: 'item-missing',
    unitPriceMinor: 100,
    personId: null,
    personName: null,
    servedSince: null,
    quantityMilli: 1000,
  },
];

const overflowRows: readonly HomeBalanceRow[] = ['item-a', 'item-b'].map((inventoryItemId) => ({
  ...common,
  inventoryItemId,
  unitPriceMinor: Number.MAX_SAFE_INTEGER,
  personId: 'person-a',
  personName: 'Петро',
  servedSince: null,
  quantityMilli: 1000,
}));

function normalizePairs(relationships: HomeRelationshipsDto) {
  return relationships.groups
    .flatMap((group) =>
      group.children.map((child) => ({
        pair: [group.key, child.key].sort().join('/'),
        positionCount: child.positionCount,
        valueMinor: child.valueMinor,
      })),
    )
    .sort((left, right) => left.pair.localeCompare(right.pair));
}

it('counts distinct related references and positions while reconciling allocated value', () => {
  const result = aggregateHomeRelationships(rows, 'SOURCE', 'PERSON');
  expect(result).toMatchObject({
    primaryDimension: 'SOURCE',
    secondaryDimension: 'PERSON',
    groups: [
      {
        key: 'source-a',
        isMissing: false,
        relatedCount: 2,
        positionCount: 2,
        valueMinor: 300,
      },
    ],
  });
  expect(result.groups[0].children).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: 'person-a', positionCount: 1, valueMinor: 200 }),
      expect.objectContaining({ key: 'person-b', positionCount: 1, valueMinor: 0 }),
      expect.objectContaining({
        key: 'MISSING',
        isMissing: true,
        positionCount: 1,
        valueMinor: 100,
      }),
    ]),
  );
  expect(result.groups[0].children.reduce((sum, child) => sum + child.valueMinor, 0)).toBe(300);
});

it('does not count missing references but counts both service categories', () => {
  const people = aggregateHomeRelationships(rows, 'SOURCE', 'PERSON');
  expect(people.groups[0].relatedCount).toBe(2);
  const onlyMissing = aggregateHomeRelationships(onlyMissingRows, 'SOURCE', 'PERSON');
  expect(onlyMissing.groups[0]).toMatchObject({ relatedCount: 0 });
  expect(onlyMissing.groups[0].children).toEqual([
    expect.objectContaining({ key: 'MISSING', isMissing: true }),
  ]);
  const service = aggregateHomeRelationships(rows, 'SOURCE', 'SERVICE');
  expect(service.groups[0].relatedCount).toBe(2);
  expect(service.groups[0].children).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: 'STORED', referenceId: null, isMissing: false }),
      expect.objectContaining({ key: 'IN_SERVICE', referenceId: null, isMissing: false }),
    ]),
  );
});

it('transposes the same pairs without changing their values', () => {
  const forward = aggregateHomeRelationships(rows, 'SOURCE', 'PERSON');
  const reverse = aggregateHomeRelationships(rows, 'PERSON', 'SOURCE');
  expect(normalizePairs(forward)).toEqual(normalizePairs(reverse));
});

it('rejects an unsafe allocated total', () => {
  expect(() => aggregateHomeRelationships(overflowRows, 'SOURCE', 'PERSON')).toThrow(
    CatalogValueOverflowError,
  );
});
