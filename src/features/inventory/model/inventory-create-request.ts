import { basisDocumentIdsOf } from '../../documents';
import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import type { OperationPostRequest } from '../../../shared/operations/contract';
import type { InventoryCreateFormValues } from './inventory-create-schema';

/**
 * The single conversion point between the form and the operation contract: empty optional text
 * becomes null, and the quantity becomes integer thousandths. The schema has already refused
 * anything `parseQuantityMilli` cannot read, so a null here would be a programming error.
 */
export function initialBalanceRequest(
  values: InventoryCreateFormValues,
  inventoryItemId: string,
  state: OperationPostRequest['state'],
): OperationPostRequest {
  const quantityMilli = parseQuantityMilli(values.quantity);
  if (quantityMilli === null) {
    throw new Error('initialBalanceRequest called with a quantity the schema should have refused');
  }
  return {
    operationTypeId: values.operationTypeId,
    state,
    operationDate: values.operationDate,
    note: null,
    basisDocumentIds: basisDocumentIdsOf(values.basisDocuments),
    // An incoming movement has no source: the primitive decides the shape (§3.2, §6.2).
    source: null,
    destination: {
      locationId: values.locationId,
      personId: values.personId === '' ? null : values.personId,
    },
    // An intake arrives into storage.
    lines: [{ inventoryItemId, servedSince: null, quantityMilli }],
  };
}
