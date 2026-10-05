import type { InventoryCreateRequest, InventoryUpdateRequest } from '../../../shared/schemas';
import type { InventorySummaryDto } from '../../../shared/contracts';
import type { InventoryCreateFormValues } from './inventory-create-schema';
import type { InventoryDetailsFormValues, InventoryFormValues } from './inventory-form-schema';
import { sameServiceTerm, serviceTermPartsOf } from './service-term-fields';

function inventoryDetailsRequest(values: InventoryDetailsFormValues) {
  return {
    inventoryNumber: values.inventoryNumber,
    name: values.name,
    unit: values.unit,
    unitPriceMinor: values.unitPrice,
    bookId: values.bookId,
    categoryId: values.categoryId,
    sheet: values.sheet,
  };
}

/** A new card starts on storage: the term begins only with «Почати експлуатацію». */
export function inventoryCreateRequestFrom(values: InventoryCreateFormValues): InventoryCreateRequest {
  return { ...inventoryDetailsRequest(values), attachedDocumentId: null };
}

/** Unchanged term fields write nothing, and a card outside service never sends a term: the
 * backend refuses it there regardless. */
export function inventoryUpdateRequestFrom(input: {
  readonly values: InventoryFormValues;
  readonly inventory: Pick<InventorySummaryDto, 'serviceState'>;
}): InventoryUpdateRequest['request'] {
  const { values, inventory } = input;
  const parts = serviceTermPartsOf(values);
  const { serviceState } = inventory;
  const serviceTermChange: InventoryUpdateRequest['request']['serviceTermChange'] =
    serviceState.kind === 'IN_SERVICE' && !sameServiceTerm(parts, serviceState.term)
      ? { kind: 'SET', parts }
      : { kind: 'KEEP' };
  return { ...inventoryDetailsRequest(values), serviceTermChange };
}
