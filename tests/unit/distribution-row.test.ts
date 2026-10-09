import { describe, expect, it } from 'vitest';
import {
  filterDistributionRowsWithProperty,
  isDistributionParentRow,
} from '../../src/features/home/model/distribution-row';
import type { HomeDashboardDto } from '../../src/shared/home/contract';

function location(
  referenceId: string,
  name: string,
  positionCount: number,
  children: HomeDashboardDto['valueByLocation'][number]['children'],
): HomeDashboardDto['valueByLocation'][number] {
  return { referenceId, name, valueMinor: 0, positionCount, children };
}

describe('isDistributionParentRow', () => {
  it('identifies rows that contain nested distribution entries', () => {
    expect(isDistributionParentRow({ children: [] })).toBe(true);
    expect(isDistributionParentRow({})).toBe(false);
  });
});

describe('filterDistributionRowsWithProperty', () => {
  it('omits empty locations and empty responsible people', () => {
    const result = filterDistributionRowsWithProperty([
      location('empty-location', 'Порожнє місце', 0, []),
      location('active-location', 'Місце з майном', 2, [
        { referenceId: 'empty-person', name: 'Без майна', valueMinor: 0, positionCount: 0 },
        { referenceId: 'active-person', name: 'З майном', valueMinor: 0, positionCount: 2 },
      ]),
    ]);

    expect(result).toEqual([
      location('active-location', 'Місце з майном', 2, [
        { referenceId: 'active-person', name: 'З майном', valueMinor: 0, positionCount: 2 },
      ]),
    ]);
  });
});
