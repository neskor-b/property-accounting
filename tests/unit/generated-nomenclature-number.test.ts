import { describe, expect, it } from 'vitest';
import { createGeneratedNomenclatureNumber } from '../../src/infrastructure/excel-import/generated-nomenclature-number';

describe('createGeneratedNomenclatureNumber', () => {
  it('produces a readable GEN-INV number and does not repeat', () => {
    const numbers = Array.from({ length: 50 }, createGeneratedNomenclatureNumber);
    for (const number of numbers) {
      expect(number).toMatch(/^GEN-INV-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/u);
    }
    expect(new Set(numbers).size).toBe(50);
  });
});
