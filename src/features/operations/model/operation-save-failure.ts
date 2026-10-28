import type { FieldPath } from 'react-hook-form';
import type { OperationTypeBasisDocumentGroupDto } from '../../../shared/operation-types/contract';
import type { PublicError } from '../../../shared/ipc/result';
import { basisFailureFields } from '../../documents';
import type { OperationFormInput } from './operation-form-schema';

// Which form field each posting failure code points to (specification §9). Line-level codes
// (balance, quantity, share, reference) are absent on purpose: `PublicError` carries no payload
// naming the line, so they become a toast and the inline preview names the line.
// See architecture.md, "Рядок називає попередній перегляд, причину — відмова".
const fieldByFailureCode: Readonly<Record<string, keyof OperationFormInput>> = {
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

/**
 * The wizard's fields a save refusal lands on, for `useSaveFailure`: a basis refusal lands on the
 * field of every document type it names; `null` — the refusal belongs to no field.
 */
export function operationSaveFailureField(
  failure: PublicError,
  groups: readonly OperationTypeBasisDocumentGroupDto[] = [],
): FieldPath<OperationFormInput> | readonly FieldPath<OperationFormInput>[] | null {
  const basisFields = basisFailureFields(failure, 'basisDocuments', groups);
  if (basisFields !== null) {
    return basisFields as readonly FieldPath<OperationFormInput>[];
  }
  return fieldByFailureCode[failure.code] ?? null;
}
