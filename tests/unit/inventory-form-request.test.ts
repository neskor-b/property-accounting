import { describe, expect, it } from 'vitest';
import { inventoryFormValuesToRequest } from '../../src/features/inventory/model/inventory-form-request';

describe('inventory form request', () => {
  it('maps form values onto the create request without inventing fields', () => {
    // Catches a production change that sends a field the strict IPC schema does not declare or drops one it does.
    const request = inventoryFormValuesToRequest({
      inventoryNumber: '0000042', name: 'Ноутбук', unit: 'шт.', unitPrice: 152_500, bookNumber: null, sheet: 'Аркуш-12',
    });

    expect(request).toEqual({
      inventoryNumber: '0000042', name: 'Ноутбук', unit: 'шт.', unitPriceMinor: 152_500, bookNumber: null, sheet: 'Аркуш-12',
    });
  });
});
