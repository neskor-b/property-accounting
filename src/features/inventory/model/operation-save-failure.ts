import type { InventoryCreateFormInput } from './inventory-create-schema';

// Which field fixes which refusal of the posting step (§9). Deliberately absent:
// REFERENCE_INACTIVE and REFERENCE_NOT_FOUND — `PublicError` is {code, message}, and the two
// catalog fields of this form (location, responsible person) are indistinguishable at this layer,
// so both fall through to the general alert whose message names the catalog (Task 10).
const fieldByFailureCode: Readonly<Record<string, keyof InventoryCreateFormInput>> = {
  BASIS_DOCUMENT_REQUIRED: 'documentId',
  BASIS_DOCUMENT_TYPE_NOT_ALLOWED: 'documentId',
  DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT: 'documentId',
  DOCUMENT_NOT_ALLOWED: 'documentId',
  DOCUMENT_NOT_FOUND: 'documentId',
  QUANTITY_NOT_POSITIVE: 'quantity',
  QUANTITY_NOT_INTEGER: 'quantity',
  QUANTITY_TOO_LARGE: 'quantity',
  OPERATION_LINES_REQUIRED: 'quantity',
  DESTINATION_REQUIRED: 'locationId',
  OPERATION_DATE_INVALID: 'operationDate',
  OPERATION_TYPE_NOT_FOUND: 'operationTypeId',
};

export function operationSaveFailureField(code: string): keyof InventoryCreateFormInput | null {
  return fieldByFailureCode[code] ?? null;
}
