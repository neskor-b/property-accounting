import { describe, expect, it } from 'vitest';
import { isDistributionParentRow } from '../../src/features/home/model/distribution-row';

describe('isDistributionParentRow', () => {
  it('identifies rows that contain nested distribution entries', () => {
    expect(isDistributionParentRow({ children: [] })).toBe(true);
    expect(isDistributionParentRow({})).toBe(false);
  });
});
