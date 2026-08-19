import type { InventoryFormInput } from './inventory-form-schema';

// Which field fixes which refusal (§9). The card's only catalog field is the accounting book, so
// REFERENCE_INACTIVE is unambiguous here; when the card gains a second catalog field (item 4 of
// the roadmap adds location), this mapping needs the referenceType the error already carries.
const fieldByFailureCode: Readonly<Record<string, keyof InventoryFormInput>> = {
  INVENTORY_NUMBER_REQUIRED: 'inventoryNumber',
  ACTIVE_INVENTORY_NUMBER_EXISTS: 'inventoryNumber',
  INVENTORY_NAME_REQUIRED: 'name',
  INVENTORY_UNIT_REQUIRED: 'unit',
  INVENTORY_PRICE_INVALID: 'unitPrice',
  REFERENCE_INACTIVE: 'bookId',
  REFERENCE_NOT_FOUND: 'bookId',
};

export function inventorySaveFailureField(code: string): keyof InventoryFormInput | null {
  return fieldByFailureCode[code] ?? null;
}
