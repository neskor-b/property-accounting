import { describe, expect, it } from 'vitest';
import { formatInventoryItemLabel } from '../../src/features/inventory/lib/formatInventoryItemLabel';

describe('formatInventoryItemLabel', () => {
  it('combines the nomenclature number and name with an em dash', () => {
    expect(
      formatInventoryItemLabel({
        id: 'inventory-1',
        nomenclatureNumber: 'ІНВ-001',
        inventoryNumber: null,
        name: 'Ноутбук',
        unit: 'шт.',
        unitPriceMinor: 0,
        bookId: null,
        bookName: null,
        categoryId: null,
        categoryName: null,
        sourceId: null,
        sourceName: null,
        sheet: null,
        isActive: true,
        serviceState: { kind: 'NONE' },
        serviceStateText: '—',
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
