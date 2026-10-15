import { describe, expect, it } from 'vitest';
import { createGeneratedInventoryNumber } from '../../src/infrastructure/excel-import/generated-inventory-number';

describe('createGeneratedInventoryNumber', () => {
  it('produces a readable GEN-INV number and does not repeat', () => {
    const numbers = Array.from({ length: 50 }, createGeneratedInventoryNumber);
    for (const number of numbers) {
      expect(number).toMatch(/^GEN-INV-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/u);
    }
    expect(new Set(numbers).size).toBe(50);
  });
});
