import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import type { MovementPrimitive, OperationPostRequest } from '../../../shared/schemas';
import type { OperationFormValues } from './operation-form-schema';
import {
  changesServiceState,
  hasDestinationFields,
  lineLaunch,
  takesFromSource,
  UNSELECTED_SHARE,
} from './mechanism-sides';

/**
 * Єдина точка перетворення форми в контракт. Бік, якого механізм не має, їде `null`: shape
 * запиту визначає механізм, а не заповненість полів (§3.2, §6.2). Механізм стану має одного
 * тримача — він їде і джерелом, і отримувачем (спека часток §3).
 */
export function operationPostRequest(
  values: OperationFormValues,
  primitive: MovementPrimitive,
  state: OperationPostRequest['state'],
): OperationPostRequest {
  const source = takesFromSource(primitive)
    ? {
        locationId: values.sourceLocationId,
        personId: values.sourcePersonId === '' ? null : values.sourcePersonId,
      }
    : null;
  const destination = hasDestinationFields(primitive)
    ? {
        locationId: values.destinationLocationId,
        personId: values.destinationPersonId === '' ? null : values.destinationPersonId,
      }
    : null;

  return {
    operationTypeId: values.operationTypeId,
    state,
    operationDate: values.operationDate,
    note: values.note === '' ? null : values.note,
    documentId: values.documentId === '' ? null : values.documentId,
    source,
    destination: changesServiceState(primitive) ? source : destination,
    lines: values.lines.map((line) => {
      if (takesFromSource(primitive) && line.serviceOperationId === UNSELECTED_SHARE) {
        throw new Error('Оберіть частку майна');
      }
      const quantityMilli = parseQuantityMilli(line.quantity);
      if (quantityMilli === null) {
        throw new Error(
          'operationPostRequest called with a quantity the schema should have refused',
        );
      }
      return {
        inventoryItemId: line.inventoryItemId,
        quantityMilli,
        serviceOperationId: lineLaunch(primitive, line.serviceOperationId),
      };
    }),
  };
}
