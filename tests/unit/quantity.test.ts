import { describe, expect, it } from 'vitest';
import { calculateLineTotal } from '../../src/domain/inventory';
import {
  maximumQuantityMilli,
  quantityScale,
  validateQuantityMilli,
} from '../../src/domain/quantity';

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
    expect(result.ok === false && result.error.code).toBe(
      'QUANTITY_NOT_POSITIVE',
    );
  });

  it('rejects a negative quantity', () => {
    const result = validateQuantityMilli(-1);
    expect(result.ok === false && result.error.code).toBe(
      'QUANTITY_NOT_POSITIVE',
    );
  });

  it('rejects a fractional milli-unit', () => {
    const result = validateQuantityMilli(1.5);
    expect(result.ok === false && result.error.code).toBe(
      'QUANTITY_NOT_INTEGER',
    );
  });

  it('rejects a quantity above the maximum', () => {
    const result = validateQuantityMilli(maximumQuantityMilli + 1);
    expect(result.ok === false && result.error.code).toBe('QUANTITY_TOO_LARGE');
  });
});

describe('calculateLineTotal', () => {
  it('multiplies price by whole units', () => {
    expect(
      calculateLineTotal({ unitPriceMinor: 1250, quantityMilli: 3000 }),
    ).toEqual({ ok: true, value: 3750 });
  });

  it('handles a fractional quantity', () => {
    expect(
      calculateLineTotal({ unitPriceMinor: 1000, quantityMilli: 2500 }),
    ).toEqual({ ok: true, value: 2500 });
  });

  it('rounds half up', () => {
    expect(
      calculateLineTotal({ unitPriceMinor: 1, quantityMilli: 500 }),
    ).toEqual({ ok: true, value: 1 });
  });

  it('rounds below half down', () => {
    expect(
      calculateLineTotal({ unitPriceMinor: 1, quantityMilli: 499 }),
    ).toEqual({ ok: true, value: 0 });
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
    expect(result.ok === false && result.error.code).toBe(
      'LINE_TOTAL_OVERFLOW',
    );
  });
});
