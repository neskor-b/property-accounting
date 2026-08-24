import { describe, expect, it } from 'vitest';
import { parseQuantityMilli } from '../../src/renderer/lib/utils/parse-quantity';

describe('parseQuantityMilli', () => {
  it('converts up to three decimals into integer thousandths', () => {
    // Catches a production change that lets float arithmetic decide a quantity (CLAUDE.md §1).
    expect(parseQuantityMilli('1')).toBe(1000);
    expect(parseQuantityMilli('0,5')).toBe(500);
    expect(parseQuantityMilli('0.001')).toBe(1);
    expect(parseQuantityMilli('1234,567')).toBe(1234567);
    expect(parseQuantityMilli(' 2,25 ')).toBe(2250);
  });

  it('refuses anything that is not such a quantity', () => {
    // Catches a production change that silently rounds a fourth decimal away instead of refusing.
    expect(parseQuantityMilli('')).toBeNull();
    expect(parseQuantityMilli('1,2345')).toBeNull();
    expect(parseQuantityMilli('-1')).toBeNull();
    expect(parseQuantityMilli('дві')).toBeNull();
    expect(parseQuantityMilli('1e3')).toBeNull();
    expect(parseQuantityMilli('99999999999999')).toBeNull();
  });
});
