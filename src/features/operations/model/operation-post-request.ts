import { parseQuantityMilli } from '../../../renderer/lib/utils';
import type { MovementPrimitive, OperationPostRequest } from '../../../shared/schemas';
import type { OperationFormValues } from './operation-form-schema';

/**
 * Єдина точка перетворення форми в контракт. Бік, якого примітив не має, їде
 * `null`: shape запиту визначає примітив, а не заповненість полів (§3.2, §6.2).
 */
export function operationPostRequest(
  values: OperationFormValues,
  primitive: MovementPrimitive,
  state: OperationPostRequest['state'],
): OperationPostRequest {
  return {
    operationTypeId: values.operationTypeId,
    state,
    operationDate: values.operationDate,
    note: values.note === '' ? null : values.note,
    documentId: values.documentId === '' ? null : values.documentId,
    source:
      primitive === 'TRANSFER' || primitive === 'OUTGOING'
        ? {
            locationId: values.sourceLocationId,
            personId: values.sourcePersonId === '' ? null : values.sourcePersonId,
          }
        : null,
    destination:
      primitive === 'INCOMING' || primitive === 'TRANSFER'
        ? {
            locationId: values.destinationLocationId,
            personId: values.destinationPersonId === '' ? null : values.destinationPersonId,
          }
        : null,
    lines: values.lines.map((line) => {
      const quantityMilli = parseQuantityMilli(line.quantity);
      if (quantityMilli === null) {
        throw new Error('operationPostRequest called with a quantity the schema should have refused');
      }
      return { inventoryItemId: line.inventoryItemId, quantityMilli };
    }),
  };
}
