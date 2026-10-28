import { basisDocumentIdsOf } from '../../documents';
import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import type { OperationPostRequest } from '../../../shared/operations/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import type { OperationFormValues } from './operation-form-schema';
import {
  changesServiceState,
  hasDestinationFields,
  takesFromSource,
  UNSELECTED_SHARE,
} from './mechanism-sides';

/**
 * The single point where the form becomes the contract. A side the mechanism does not have goes as `null`: the
 * shape of the request is decided by the mechanism, not by which fields are filled (§3.2, §6.2). A state mechanism has one
 * holder, which goes as both source and recipient (share spec §3).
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
    basisDocumentIds: basisDocumentIdsOf(values.basisDocuments),
    source,
    destination: changesServiceState(primitive) ? source : destination,
    lines: values.lines.map((line) => {
      if (takesFromSource(primitive) && line.servedSince === UNSELECTED_SHARE) {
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
        servedSince: line.servedSince === '' ? null : line.servedSince,
      };
    }),
  };
}
