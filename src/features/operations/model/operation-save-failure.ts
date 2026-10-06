import type { OperationFormInput } from './operation-form-schema';

// Яке поле форми відповідає якому коду відмови проведення (§9). Деліберативно відсутні:
// INSUFFICIENT_BALANCE, QUANTITY_NOT_INTEGER, QUANTITY_NOT_POSITIVE, QUANTITY_TOO_LARGE,
// DUPLICATE_SHARE, SHARE_NOT_IN_STORAGE, SHARE_NOT_IN_SERVICE і REFERENCE_NOT_FOUND / REFERENCE_INACTIVE — `PublicError` не несе
// payload (рішення 52, 53), тож жоден із них не може вказати, який саме рядок масиву винен;
// їх показує загальний toast, а конкретний рядок називає вбудований перегляд «було → після».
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
