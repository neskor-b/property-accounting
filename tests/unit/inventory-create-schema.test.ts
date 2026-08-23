import { describe, expect, it } from 'vitest';
import {
  inventoryCreateDefaults,
  inventoryCreateSchema,
} from '../../src/features/inventory/model/inventory-create-schema';
import { initialBalanceRequest } from '../../src/features/inventory/model/inventory-create-request';

const filledCard = {
  ...inventoryCreateDefaults('2026-08-22'),
  inventoryNumber: '0000000000000000000000000000042',
  name: 'Ноутбук',
  unit: 'шт.',
  unitPrice: '1525,00',
};

describe('inventoryCreateSchema', () => {
  it('accepts a card with no balance and no operation fields', () => {
    // Catches a production change that demands operation fields from a user who chose
    // "card only" (§8.2.1, first branch).
    const parsed = inventoryCreateSchema.safeParse(filledCard);

    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.unitPrice).toBe(152_500);
  });

  it('requires the operation type, the location and the quantity for an initial balance', () => {
    // Catches a production change that lets an initial balance be saved without saying where the
    // property landed or how much of it (§8.2.1, second branch; §4.4).
    const parsed = inventoryCreateSchema.safeParse({ ...filledCard, entry: 'WITH_BALANCE' });

    expect(parsed.success).toBe(false);
    const paths = parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'));
    expect(paths).toContain('operationTypeId');
    expect(paths).toContain('locationId');
    expect(paths).toContain('quantity');
  });

  it('refuses a quantity with a fourth decimal and a non-positive one', () => {
    // Catches a production change that rounds a quantity instead of refusing it (§4.3).
    const withBalance = {
      ...filledCard, entry: 'WITH_BALANCE', operationTypeId: 'type-1', locationId: 'location-1',
    };

    const tooPrecise = inventoryCreateSchema.safeParse({ ...withBalance, quantity: '1,2345' });
    const zero = inventoryCreateSchema.safeParse({ ...withBalance, quantity: '0' });

    expect(tooPrecise.success).toBe(false);
    expect(zero.success).toBe(false);
    expect(zero.success ? [] : zero.error.issues.map((issue) => issue.message)).toContain(
      'Кількість має бути більшою за нуль',
    );
  });

  it('leaves an empty responsible person and an empty basis document as "not specified"', () => {
    // Catches a production change that invents a person for a warehouse (§4.4) or sends '' where
    // the boundary expects null.
    const parsed = inventoryCreateSchema.safeParse({
      ...filledCard, entry: 'WITH_BALANCE', operationTypeId: 'type-1',
      locationId: 'location-1', quantity: '2,5',
    });
    if (!parsed.success) throw new Error('fixture');

    const request = initialBalanceRequest(parsed.data, 'inventory-1', 'POSTED');

    expect(request).toEqual({
      operationTypeId: 'type-1',
      state: 'POSTED',
      operationDate: '2026-08-22',
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 2500 }],
    });
  });
});
