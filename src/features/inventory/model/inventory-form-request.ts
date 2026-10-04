import type { InventoryCreateRequest, InventoryUpdateRequest } from '../../../shared/schemas';
import type { InventoryFormValues } from './inventory-form-schema';

function inventoryDetailsRequest(values: InventoryFormValues) {
  return {
    inventoryNumber: values.inventoryNumber,
    name: values.name,
    unit: values.unit,
    unitPriceMinor: values.unitPrice,
    bookId: values.bookId,
    categoryId: values.categoryId,
    sheet: values.sheet,
  };
}

export function inventoryCreateRequestFrom(values: InventoryFormValues): InventoryCreateRequest {
  return { ...inventoryDetailsRequest(values), initialServiceTerm: null };
}

export function inventoryUpdateRequestFrom(values: InventoryFormValues): InventoryUpdateRequest['request'] {
  return { ...inventoryDetailsRequest(values), serviceTermChange: { kind: 'KEEP' } };
}
