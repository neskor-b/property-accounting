import type { InventoryCreateRequest, InventoryUpdateRequest } from '../../../shared/schemas';
import type { InventorySummaryDto } from '../../../shared/contracts';
import type { InventoryCreateFormValues } from './inventory-create-schema';
import type { InventoryFormValues } from './inventory-form-schema';
import { isZeroServiceTerm, sameServiceTerm, serviceTermPartsOf } from './service-term-fields';

/** What the user asked of the manual service term on this save. */
export type ServiceTermAction = 'AS_ENTERED' | 'RESET';

function inventoryDetailsRequest(values: InventoryFormValues) {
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

/**
 * A manual term is entered together with the opening balance and is bound to that operation's
 * date; zeros, or a card created without a balance, mean no manual term at all.
 */
export function inventoryCreateRequestFrom(values: InventoryCreateFormValues): InventoryCreateRequest {
  const parts = serviceTermPartsOf(values);
  const hasInitialTerm = values.entry === 'WITH_BALANCE' && !isZeroServiceTerm(parts);
  return {
    ...inventoryDetailsRequest(values),
    initialServiceTerm: hasInitialTerm ? { parts, periodStart: values.operationDate } : null,
  };
}

/** Unchanged fields write nothing: saving another requisite must never turn the derived term into
 * a manual one. */
export function inventoryUpdateRequestFrom(input: {
  readonly values: InventoryFormValues;
  readonly inventory: Pick<InventorySummaryDto, 'serviceTerm' | 'totalQuantityMilli'>;
  readonly termAction: ServiceTermAction;
}): InventoryUpdateRequest['request'] {
  const { values, inventory, termAction } = input;
  const parts = serviceTermPartsOf(values);
  const isEditable = inventory.serviceTerm !== null && inventory.totalQuantityMilli > 0;
  const serviceTermChange: InventoryUpdateRequest['request']['serviceTermChange'] =
    termAction === 'RESET'
      ? { kind: 'RESET' }
      : isEditable && !sameServiceTerm(parts, inventory.serviceTerm)
        ? { kind: 'SET', parts }
        : { kind: 'KEEP' };
  return { ...inventoryDetailsRequest(values), serviceTermChange };
}
