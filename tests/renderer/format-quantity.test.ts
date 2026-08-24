import { describe, expect, it } from 'vitest';
import { formatQuantity } from '../../src/renderer/lib/utils/format-quantity';

describe('formatQuantity', () => {
  it('drops the fraction for whole units', () => {
    // Catches a production change that shows "3,000 шт" for a whole balance.
    expect(formatQuantity(3000, 'шт')).toBe('3 шт');
  });

  it('keeps a meaningful fraction', () => {
    // Catches a production change that rounds milli-units to whole units.
    expect(formatQuantity(2500, 'кг')).toBe('2,5 кг');
  });

  it('keeps three decimal places when present', () => {
    // Catches a production change that truncates the third decimal the milli-unit scale carries.
    expect(formatQuantity(1234, 'кг')).toBe('1,234 кг');
  });

  it('renders a zero balance', () => {
    // Catches a production change that renders an empty cell instead of an explicit zero balance.
    expect(formatQuantity(0, 'шт')).toBe('0 шт');
  });

  it('keeps the sign of a negative balance', () => {
    // Catches a production change that loses the minus sign and reports a shortage as a surplus.
    expect(formatQuantity(-2500, 'кг')).toBe('-2,5 кг');
  });
});
