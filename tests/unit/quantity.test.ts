import { describe, expect, it } from 'vitest';
import {
  allocateLineValue,
  calculateLineTotal,
  holderMatchesFilter,
} from '../../src/domain/inventory/inventory';
import {
  formatQuantityMilli,
  maximumQuantityMilli,
  quantityScale,
  validateQuantityMilli,
} from '../../src/domain/quantity';

describe('holderMatchesFilter', () => {
  it('distinguishes an unassigned holder from an omitted person filter', () => {
    expect(holderMatchesFilter({ locationId: 'a', personId: 'person-a' }, { personId: null })).toBe(
      false,
    );
    expect(holderMatchesFilter({ locationId: 'a', personId: null }, { personId: null })).toBe(true);
    expect(holderMatchesFilter({ locationId: 'a', personId: null }, { personId: 'person-a' })).toBe(
      false,
    );
  });

  const holder = { locationId: 'location-a', personId: 'person-a' };

  it('matches everything when the filter is empty', () => {
    expect(holderMatchesFilter(holder, {})).toBe(true);
  });

  it('matches on location alone', () => {
    expect(holderMatchesFilter(holder, { locationId: 'location-a' })).toBe(true);
    expect(holderMatchesFilter(holder, { locationId: 'location-b' })).toBe(false);
  });

  it('matches on person alone', () => {
    expect(holderMatchesFilter(holder, { personId: 'person-a' })).toBe(true);
    expect(holderMatchesFilter(holder, { personId: 'person-b' })).toBe(false);
  });

  it('requires both on the same row, not independently (decision 35/126)', () => {
    expect(holderMatchesFilter(holder, { locationId: 'location-a', personId: 'person-b' })).toBe(
      false,
    );
    expect(holderMatchesFilter(holder, { locationId: 'location-a', personId: 'person-a' })).toBe(
      true,
    );
  });
});

describe('validateQuantityMilli', () => {
  it('accepts one whole unit', () => {
    expect(validateQuantityMilli(quantityScale)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('accepts the smallest representable quantity', () => {
    expect(validateQuantityMilli(1).ok).toBe(true);
  });

  it('rejects zero', () => {
    const result = validateQuantityMilli(0);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error.code).toBe('QUANTITY_NOT_POSITIVE');
  });

  it('rejects a negative quantity', () => {
    const result = validateQuantityMilli(-1);
    expect(result.ok === false && result.error.code).toBe('QUANTITY_NOT_POSITIVE');
  });

  it('rejects a fractional milli-unit', () => {
    const result = validateQuantityMilli(1.5);
    expect(result.ok === false && result.error.code).toBe('QUANTITY_NOT_INTEGER');
  });

  it('rejects a quantity above the maximum', () => {
    const result = validateQuantityMilli(maximumQuantityMilli + 1);
    expect(result.ok === false && result.error.code).toBe('QUANTITY_TOO_LARGE');
  });
});

describe('calculateLineTotal', () => {
  it('multiplies price by whole units', () => {
    expect(calculateLineTotal({ unitPriceMinor: 1250, quantityMilli: 3000 })).toEqual({
      ok: true,
      value: 3750,
    });
  });

  it('handles a fractional quantity', () => {
    expect(calculateLineTotal({ unitPriceMinor: 1000, quantityMilli: 2500 })).toEqual({
      ok: true,
      value: 2500,
    });
  });

  it('rounds half up', () => {
    expect(calculateLineTotal({ unitPriceMinor: 1, quantityMilli: 500 })).toEqual({
      ok: true,
      value: 1,
    });
  });

  it('rounds below half down', () => {
    expect(calculateLineTotal({ unitPriceMinor: 1, quantityMilli: 499 })).toEqual({
      ok: true,
      value: 0,
    });
  });

  it('rejects a negative price', () => {
    const result = calculateLineTotal({
      unitPriceMinor: -1,
      quantityMilli: 1000,
    });
    expect(result.ok === false && result.error.code).toBe('UNIT_PRICE_NEGATIVE');
  });

  it('rejects a total beyond the safe integer range', () => {
    const result = calculateLineTotal({
      unitPriceMinor: Number.MAX_SAFE_INTEGER,
      quantityMilli: maximumQuantityMilli,
    });
    expect(result.ok === false && result.error.code).toBe('LINE_TOTAL_OVERFLOW');
  });
});

describe('allocateLineValue', () => {
  it('keeps holder values unchanged when a holder is split into service shares', () => {
    expect(
      allocateLineValue({
        unitPriceMinor: 1,
        holders: [
          { locationId: 'a', personId: null, quantityMilli: 250 },
          { locationId: 'a', personId: null, quantityMilli: 250 },
          { locationId: 'b', personId: null, quantityMilli: 500 },
        ],
      }),
    ).toEqual({
      ok: true,
      value: [
        { locationId: 'a', personId: null, quantityMilli: 250, valueMinor: 1 },
        { locationId: 'a', personId: null, quantityMilli: 250, valueMinor: 0 },
        { locationId: 'b', personId: null, quantityMilli: 500, valueMinor: 0 },
      ],
    });
  });

  it('allocates the rounded line total by largest remainder and stable holder id', () => {
    expect(
      allocateLineValue({
        unitPriceMinor: 1,
        holders: [
          { locationId: 'b', personId: null, quantityMilli: 500 },
          { locationId: 'a', personId: null, quantityMilli: 500 },
        ],
      }),
    ).toEqual({
      ok: true,
      value: [
        { locationId: 'b', personId: null, quantityMilli: 500, valueMinor: 0 },
        { locationId: 'a', personId: null, quantityMilli: 500, valueMinor: 1 },
      ],
    });
  });

  it('keeps a zero-price holder visible and zero-valued', () => {
    const result = allocateLineValue({
      unitPriceMinor: 0,
      holders: [{ locationId: 'warehouse', personId: null, quantityMilli: 1250 }],
    });
    expect(result.ok && result.value[0]?.valueMinor).toBe(0);
  });

  it('returns an empty allocation for a zero-balance card', () => {
    expect(allocateLineValue({ unitPriceMinor: 100, holders: [] })).toEqual({
      ok: true,
      value: [],
    });
  });

  it('rejects an unsafe allocated total', () => {
    const result = allocateLineValue({
      unitPriceMinor: Number.MAX_SAFE_INTEGER,
      holders: [{ locationId: 'warehouse', personId: null, quantityMilli: 2000 }],
    });
    expect(result.ok === false && result.error.code).toBe('LINE_TOTAL_OVERFLOW');
  });
});

describe('formatQuantityMilli', () => {
  it.each([
    [0, '0'],
    [20_000, '20'],
    [1_500, '1,5'],
    [1_005, '1,005'],
    [250, '0,25'],
    [-1_500, '-1,5'],
  ])('writes %i thousandths as %s', (milli, text) => {
    expect(formatQuantityMilli(milli)).toBe(text);
  });
});
