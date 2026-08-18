import { describe, expect, it } from 'vitest';
import { inventoryFormSchema } from '../../src/features/inventory/model/inventory-form-schema';
import { inventoryFormValuesToRequest } from '../../src/features/inventory/model/inventory-form-request';

const validFormInput = {
  inventoryNumber: '0000042',
  name: 'Ноутбук',
  unit: 'шт.',
  unitPrice: '1525.00',
  bookId: '',
  sheet: 'Аркуш-12',
};

describe('inventory form schema', () => {
  it('transforms the select’s empty-choice sentinel to null, the only conversion point for an unset book', () => {
    // Catches a production change that leaks the Ant Design Select's '' "nothing chosen" value past the form boundary.
    const values = inventoryFormSchema.parse({ ...validFormInput, bookId: '' });
    expect(values.bookId).toBeNull();
  });

  it('passes a chosen book id through unchanged', () => {
    // Catches a production change that drops or mangles an actually-selected book id.
    const values = inventoryFormSchema.parse({ ...validFormInput, bookId: 'book-1' });
    expect(values.bookId).toBe('book-1');
  });
});

describe('inventory form request', () => {
  it('maps form values onto the create request without inventing fields', () => {
    // Catches a production change that sends a field the strict IPC schema does not declare or drops one it does.
    const request = inventoryFormValuesToRequest({
      inventoryNumber: '0000042', name: 'Ноутбук', unit: 'шт.', unitPrice: 152_500, bookId: 'book-1', sheet: 'Аркуш-12',
    });

    expect(request).toEqual({
      inventoryNumber: '0000042', name: 'Ноутбук', unit: 'шт.', unitPriceMinor: 152_500, bookId: 'book-1', sheet: 'Аркуш-12',
    });
  });

  it('carries a null book id through to the request unchanged', () => {
    // Catches a production change that reintroduces an empty string instead of null across the IPC boundary.
    const request = inventoryFormValuesToRequest({
      inventoryNumber: '0000042', name: 'Ноутбук', unit: 'шт.', unitPrice: 152_500, bookId: null, sheet: null,
    });

    expect(request.bookId).toBeNull();
  });
});
