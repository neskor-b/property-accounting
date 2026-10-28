import type { FieldPath } from 'react-hook-form';
import type { OperationTypeBasisDocumentGroupDto } from '../../../shared/operation-types/contract';
import type { PublicError } from '../../../shared/ipc/result';
import { basisFailureFields } from '../../documents';
import type { InventoryCreateFormInput } from './inventory-create-schema';

// Which field fixes which refusal of the posting step (§9). Deliberately absent:
// REFERENCE_INACTIVE and REFERENCE_NOT_FOUND — their payload does not say which catalog field
// failed, and the two catalog fields of this form (location, responsible person) are
// indistinguishable at this layer, so both fall through to the general alert whose message names
// the catalog.
const fieldByFailureCode: Readonly<Record<string, keyof InventoryCreateFormInput>> = {
  QUANTITY_NOT_POSITIVE: 'quantity',
  QUANTITY_NOT_INTEGER: 'quantity',
  QUANTITY_TOO_LARGE: 'quantity',
  OPERATION_LINES_REQUIRED: 'quantity',
  DESTINATION_REQUIRED: 'locationId',
  OPERATION_DATE_INVALID: 'operationDate',
  OPERATION_TYPE_NOT_FOUND: 'operationTypeId',
};

/**
 * The creation form's fields a posting refusal lands on, for `useSaveFailure`: a basis refusal
 * lands on the field of every document type it names; `null` — the refusal belongs to no field.
 */
export function operationSaveFailureField(
  failure: PublicError,
  groups: readonly OperationTypeBasisDocumentGroupDto[] = [],
): FieldPath<InventoryCreateFormInput> | readonly FieldPath<InventoryCreateFormInput>[] | null {
  const basisFields = basisFailureFields(failure, 'basisDocuments', groups);
  if (basisFields !== null) {
    return basisFields as readonly FieldPath<InventoryCreateFormInput>[];
  }
  return fieldByFailureCode[failure.code] ?? null;
}
