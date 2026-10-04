import { describe, expect, it } from 'vitest';
import { formatInventoryItemLabel } from '../../src/features/inventory/lib/formatInventoryItemLabel';

describe('formatInventoryItemLabel', () => {
  it('combines the inventory number and name with an em dash', () => {
    expect(
      formatInventoryItemLabel({
        id: 'inventory-1',
        inventoryNumber: 'ІНВ-001',
        name: 'Ноутбук',
        unit: 'шт.',
        unitPriceMinor: 0,
        bookId: null,
        bookName: null,
        categoryId: null,
        categoryName: null,
        sheet: null,
        isActive: true,
        serviceTerm: null,
        serviceTermText: 'не в експлуатації',
        totalQuantityMilli: 0,
        totalValueMinor: 0,
        holderQuantityMilli: null,
        holderValueMinor: null,
        createdAt: '2026-08-30T00:00:00.000Z',
        updatedAt: '2026-08-30T00:00:00.000Z',
      }),
    ).toBe('ІНВ-001 — Ноутбук');
  });
});
