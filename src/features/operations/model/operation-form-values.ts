import type { OperationCardDto } from '../../../shared/contracts';
import { emptyOperationForm, type OperationFormInput } from './operation-form-schema';
import type { OperationCreateSearchParams } from './operation-create-search-params';
import { hasDestinationFields, takesFromSource, UNSELECTED_SHARE } from './mechanism-sides';

/**
 * The inverse of `parseQuantityMilli`, deliberately without `Intl.NumberFormat`'s grouping
 * separators: the value must re-parse through the same function the schema uses, and a
 * thousands separator would not.
 */
export function quantityText(quantityMilli: number): string {
  const whole = Math.trunc(quantityMilli / 1000);
  const fraction = quantityMilli % 1000;
  if (fraction === 0) {
    return String(whole);
  }
  return `${whole}.${String(fraction).padStart(3, '0').replace(/0+$/, '')}`;
}

/**
 * The edit form's values from the operation card, its only source (see architecture.md, "Картка
 * операції наповнює форму редагування"). Quantity becomes text through the same formatter the
 * table uses, so an untouched field saves the same number.
 */
export function operationFormValuesFromCard(card: OperationCardDto): OperationFormInput {
  return {
    operationTypeId: card.operationTypeId,
    operationDate: card.operationDate,
    documentId: card.documentId ?? '',
    note: card.note ?? '',
    sourceLocationId: card.sourceLocationId ?? '',
    sourcePersonId: card.sourcePersonId ?? '',
    destinationLocationId: card.destinationLocationId ?? '',
    destinationPersonId: card.destinationPersonId ?? '',
    lines: card.lines.map((line) => ({
      inventoryItemId: line.inventoryItemId,
      serviceOperationId: line.serviceOperationId ?? '',
      quantity: quantityText(line.quantityMilli),
    })),
  };
}

/**
 * Передзаповнення майстра з маршруту (спека часток §5.1): дія над часткою називає механізм,
 * тримача, номер, частку й кількість. Тримач стає джерелом, якщо механізм бере з джерела, і
 * отримувачем — для надходження; без механізму він нікуди не потрапляє.
 */
export function operationFormValuesFromSearch(
  search: OperationCreateSearchParams,
  today: string,
  operationTypeId: string,
): OperationFormInput {
  const empty = emptyOperationForm(today, operationTypeId);
  const holderLocationId = search.locationId ?? '';
  const holderPersonId = search.personId ?? '';
  const holderIsSource = takesFromSource(search.primitive ?? null);
  const holderIsDestination = !holderIsSource && hasDestinationFields(search.primitive ?? null);

  return {
    ...empty,
    sourceLocationId: holderIsSource ? holderLocationId : '',
    sourcePersonId: holderIsSource ? holderPersonId : '',
    destinationLocationId: holderIsDestination ? holderLocationId : '',
    destinationPersonId: holderIsDestination ? holderPersonId : '',
    lines:
      search.primitive === 'COMMISSION' && search.receivedLines?.length
        ? search.receivedLines.map((line) => ({
            inventoryItemId: line.inventoryItemId,
            serviceOperationId: '',
            quantity: quantityText(line.quantityMilli),
          }))
        : search.inventoryItemId === undefined
          ? empty.lines
          : [
              {
                inventoryItemId: search.inventoryItemId,
                serviceOperationId:
                  search.chooseShare && holderIsSource
                    ? UNSELECTED_SHARE
                    : (search.serviceOperationId ?? ''),
                quantity:
                  search.quantityMilli === undefined ? '' : quantityText(search.quantityMilli),
              },
            ],
  };
}
