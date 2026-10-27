import type { InventoryCreateFormInput } from './inventory-create-schema';
import type { InventoryDetailsFormInput } from './inventory-form-schema';

// Which field fixes which refusal (§9). The card has three catalog fields — the accounting book,
// the category and the source — and `PublicError` is `{code, message}`: it does not say which of
// them was refused. A newly chosen value is the only one the backend can refuse, so
// REFERENCE_INACTIVE is pinned to a field only when exactly one of the three was newly chosen;
// otherwise it falls through to a toast, whose message names the reference.
//
// CATALOG_RECORD_NOT_FOUND is deliberately not mapped here: `InventoryCommands` returns it both for
// "the book, category or source you selected no longer exists" and for "the inventory card itself no longer
// exists", and the code alone cannot tell them apart. An unmapped code falls through to a generic
// toast, which stays correct for both cases.
const detailsFieldByFailureCode: Readonly<Record<string, keyof InventoryDetailsFormInput>> = {
  NOMENCLATURE_NUMBER_REQUIRED: 'nomenclatureNumber',
  ACTIVE_NOMENCLATURE_NUMBER_EXISTS: 'nomenclatureNumber',
  INVENTORY_NUMBER_EXISTS: 'inventoryNumber',
  INVENTORY_NAME_REQUIRED: 'name',
  INVENTORY_UNIT_REQUIRED: 'unit',
  INVENTORY_PRICE_INVALID: 'unitPrice',
};

const referenceFields = ['bookId', 'categoryId', 'sourceId'] as const;

export type NewlyChosenReferences = {
  readonly bookId: boolean;
  readonly categoryId: boolean;
  readonly sourceId: boolean;
};

export function inventoryDetailsFailureField(
  code: string,
  newlyChosen: NewlyChosenReferences,
): keyof InventoryDetailsFormInput | null {
  if (code === 'REFERENCE_INACTIVE') {
    const chosen = referenceFields.filter((field) => newlyChosen[field]);
    return chosen.length === 1 ? (chosen[0] ?? null) : null;
  }
  return detailsFieldByFailureCode[code] ?? null;
}

// In card creation a document is only ever the attached one, so DOCUMENT_NOT_FOUND is
// unambiguous here (the basis document is refused later, by the posting).
export function inventoryCreateFailureField(
  code: string,
  newlyChosen: NewlyChosenReferences,
): keyof InventoryCreateFormInput | null {
  return code === 'DOCUMENT_NOT_FOUND'
    ? 'attachedDocumentId'
    : inventoryDetailsFailureField(code, newlyChosen);
}
