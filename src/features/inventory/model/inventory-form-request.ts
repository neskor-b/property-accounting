import type {
  InventoryCreateRequest,
  InventoryUpdateRequest,
} from '../../../shared/inventory/contract';
import type { InventoryCreateFormValues } from './inventory-create-schema';
import type { InventoryDetailsFormValues } from './inventory-form-schema';

function inventoryDetailsRequest(values: InventoryDetailsFormValues) {
  return {
    nomenclatureNumber: values.nomenclatureNumber,
    inventoryNumber: values.inventoryNumber,
    name: values.name,
    unit: values.unit,
    unitPriceMinor: values.unitPrice,
    bookId: values.bookId,
    categoryId: values.categoryId,
    sourceId: values.sourceId,
    sheet: values.sheet,
  };
}

/** A new card starts on storage: service begins only with a commissioning operation. */
export function inventoryCreateRequestFrom(
  values: InventoryCreateFormValues,
): InventoryCreateRequest {
  return {
    ...inventoryDetailsRequest(values),
    // The attachment belongs to the balance branch; a document picked before switching back to
    // «Поки лише картка» must not travel with a card-only request.
    attachedDocumentId:
      values.entry === 'WITH_BALANCE' && values.attachedDocumentId !== ''
        ? values.attachedDocumentId
        : null,
  };
}

/** A card created on its own, without the creation screen's attached document. */
export function inventoryCardOnlyRequestFrom(
  values: InventoryDetailsFormValues,
): InventoryCreateRequest {
  return { ...inventoryDetailsRequest(values), attachedDocumentId: null };
}

export function inventoryUpdateRequestFrom(
  values: InventoryDetailsFormValues,
): InventoryUpdateRequest['request'] {
  return inventoryDetailsRequest(values);
}
