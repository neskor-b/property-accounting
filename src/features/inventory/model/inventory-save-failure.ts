import type { InventoryCreateFormInput } from './inventory-create-schema';
import type { InventoryDetailsFormInput, InventoryFormInput } from './inventory-form-schema';

// Which field fixes which refusal (§9). The card has two catalog fields — the accounting book and
// the category — and `PublicError` is `{code, message}`: it does not say which of them was
// refused. A newly chosen value is the only one the backend can refuse, so REFERENCE_INACTIVE
// is pinned to a field only when exactly one of the two was newly chosen; otherwise it falls
// through to a toast, whose message names the reference.
//
// CATALOG_RECORD_NOT_FOUND is deliberately not mapped here: `ManageInventory` returns it both for
// "the book or category you selected no longer exists" and for "the inventory card itself no longer
// exists", and the code alone cannot tell them apart. An unmapped code falls through to a generic
// toast, which stays correct for both cases.
const detailsFieldByFailureCode: Readonly<Record<string, keyof InventoryDetailsFormInput>> = {
  INVENTORY_NUMBER_REQUIRED: 'inventoryNumber',
  ACTIVE_INVENTORY_NUMBER_EXISTS: 'inventoryNumber',
  INVENTORY_NAME_REQUIRED: 'name',
  INVENTORY_UNIT_REQUIRED: 'unit',
  INVENTORY_PRICE_INVALID: 'unitPrice',
};

// Only the card's edit form has the term fields; card creation never sends a term.
const serviceTermFieldByFailureCode: Readonly<Record<string, keyof InventoryFormInput>> = {
  INVENTORY_SERVICE_TERM_INVALID: 'serviceYears',
  INVENTORY_NOT_IN_SERVICE: 'serviceYears',
};

export type NewlyChosenReferences = {
  readonly bookId: boolean;
  readonly categoryId: boolean;
};

export function inventoryDetailsFailureField(
  code: string,
  newlyChosen: NewlyChosenReferences,
): keyof InventoryDetailsFormInput | null {
  if (code === 'REFERENCE_INACTIVE') {
    if (newlyChosen.bookId !== newlyChosen.categoryId) {
      return newlyChosen.bookId ? 'bookId' : 'categoryId';
    }
    return null;
  }
  return detailsFieldByFailureCode[code] ?? null;
}

export function inventorySaveFailureField(
  code: string,
  newlyChosen: NewlyChosenReferences,
): keyof InventoryFormInput | null {
  return serviceTermFieldByFailureCode[code] ?? inventoryDetailsFailureField(code, newlyChosen);
}

// In card creation a document is only ever the attached one, so DOCUMENT_NOT_FOUND is
// unambiguous here (the basis document is refused later, by the posting).
export function inventoryCreateFailureField(
  code: string,
  newlyChosen: NewlyChosenReferences,
): keyof InventoryCreateFormInput | null {
  return code === 'DOCUMENT_NOT_FOUND' ? 'attachedDocumentId' : inventoryDetailsFailureField(code, newlyChosen);
}
