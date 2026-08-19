import type { InventoryFormInput } from './inventory-form-schema';

// Which field fixes which refusal (§9). The card's only catalog field is the accounting book, so
// REFERENCE_INACTIVE is unambiguous here; when the card gains a second catalog field (item 4 of
// the roadmap adds location), this mapping needs the referenceType the error already carries.
//
// CATALOG_RECORD_NOT_FOUND is deliberately not mapped here: `ManageInventory` returns it both for
// "the accounting book you selected no longer exists" and for "the inventory card itself no longer
// exists", and `PublicError` carries only `{code, message}` — no recordType to tell the two apart
// at this layer. An unmapped code falls through to the generic footer alert, which stays correct
// for both cases; disambiguating it is reference-catalog-screen territory (roadmap item 9, §8.5).
const fieldByFailureCode: Readonly<Record<string, keyof InventoryFormInput>> = {
  INVENTORY_NUMBER_REQUIRED: 'inventoryNumber',
  ACTIVE_INVENTORY_NUMBER_EXISTS: 'inventoryNumber',
  INVENTORY_NAME_REQUIRED: 'name',
  INVENTORY_UNIT_REQUIRED: 'unit',
  INVENTORY_PRICE_INVALID: 'unitPrice',
  REFERENCE_INACTIVE: 'bookId',
};

export function inventorySaveFailureField(code: string): keyof InventoryFormInput | null {
  return fieldByFailureCode[code] ?? null;
}
