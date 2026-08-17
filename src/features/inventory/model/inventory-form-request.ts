import type { InventoryCreateRequest } from '../../../shared/schemas';
import type { InventoryFormValues } from './inventory-form-schema';

export function inventoryFormValuesToRequest(values: InventoryFormValues): InventoryCreateRequest {
  return {
    inventoryNumber: values.inventoryNumber,
    name: values.name,
    unit: values.unit,
    unitPriceMinor: values.unitPrice,
    bookNumber: values.bookNumber,
    sheet: values.sheet,
  };
}
