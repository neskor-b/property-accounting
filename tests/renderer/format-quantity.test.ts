import { describe, expect, it } from 'vitest';
import { formatQuantity } from '../../src/features/inventory/lib/formatQuantity';

describe('formatQuantity', () => {
  it('drops the fraction for whole units', () => {
    expect(formatQuantity(3000, 'шт')).toBe('3 шт');
  });

  it('keeps a meaningful fraction', () => {
    expect(formatQuantity(2500, 'кг')).toBe('2,5 кг');
  });

  it('keeps three decimal places when present', () => {
    expect(formatQuantity(1234, 'кг')).toBe('1,234 кг');
  });

  it('renders a zero balance', () => {
    expect(formatQuantity(0, 'шт')).toBe('0 шт');
  });
});
