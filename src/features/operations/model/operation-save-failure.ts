import type { OperationFormInput } from './operation-form-schema';

// Which form field each posting failure code points to (specification §9). Line-level codes
// (balance, quantity, share, reference) are absent on purpose: `PublicError` carries no payload
// naming the line, so they become a toast and the inline preview names the line.
// See architecture.md, "Рядок називає попередній перегляд, причину — відмова".
const fieldByFailureCode: Readonly<Record<string, keyof OperationFormInput>> = {
  BASIS_DOCUMENT_REQUIRED: 'documentId',
  BASIS_DOCUMENT_TYPE_NOT_ALLOWED: 'documentId',
  DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT: 'documentId',
  DOCUMENT_NOT_ALLOWED: 'documentId',
  DOCUMENT_NOT_FOUND: 'documentId',
  SOURCE_REQUIRED: 'sourceLocationId',
  SOURCE_NOT_ALLOWED: 'sourceLocationId',
  SAME_ENDPOINT: 'sourceLocationId',
  HOLDER_MISMATCH: 'sourceLocationId',
  DESTINATION_REQUIRED: 'destinationLocationId',
  OPERATION_DATE_INVALID: 'operationDate',
  SERVICE_DATE_IN_FUTURE: 'operationDate',
  OPERATION_TYPE_NOT_FOUND: 'operationTypeId',
  OPERATION_TYPE_PRIMITIVE_LOCKED: 'operationTypeId',
};

export function operationSaveFailureField(code: string): keyof OperationFormInput | null {
  return fieldByFailureCode[code] ?? null;
}
