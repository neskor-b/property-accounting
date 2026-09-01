import { describe, expect, it } from 'vitest';
import { formatHomeSharePercent } from '../../src/features/home/model/home-share';

describe('formatHomeSharePercent', () => {
  it('rounds a value share to one decimal place', () => {
    expect(formatHomeSharePercent(6240, 10000)).toBe('62.4%');
  });

  it('returns zero for an empty total', () => {
    expect(formatHomeSharePercent(100, 0)).toBe('0%');
  });
});
