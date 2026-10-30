import type { OperationCardDto } from '../../../shared/operations/contract';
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
    basisDocuments: Object.fromEntries(
      card.basisDocuments.map((basis) => [basis.documentTypeId, basis.documentId]),
    ),
    note: card.note ?? '',
    sourceLocationId: card.sourceLocationId ?? '',
    sourcePersonId: card.sourcePersonId ?? '',
    destinationLocationId: card.destinationLocationId ?? '',
    destinationPersonId: card.destinationPersonId ?? '',
    lines: card.lines.map((line) => ({
      inventoryItemId: line.inventoryItemId,
      servedSince: line.servedSince ?? '',
      quantity: quantityText(line.quantityMilli),
    })),
  };
}

/**
 * «Повторити операцію» (§8.3): the same type, holders, lines and note as `card`, dated `today` and
 * without basis documents, which name one business event. Lines keep the quantities and shares of
 * the original even if the holder no longer has them: the form marks such lines and posting
 * refuses them by the general balance rules.
 */
export function operationFormValuesForRepeat(
  card: OperationCardDto,
  today: string,
  operationTypeId: string,
): OperationFormInput {
  return {
    ...operationFormValuesFromCard(card),
    operationTypeId,
    operationDate: today,
    basisDocuments: {},
  };
}

/**
 * Prefill of the wizard from the route (share spec §5.1): an action on a share names the mechanism,
 * the holder, the number, the share and the quantity. The holder becomes the source if the mechanism takes from a source, and
 * the recipient for an intake; without a mechanism it goes nowhere.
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
            servedSince: '',
            quantity: quantityText(line.quantityMilli),
          }))
        : search.inventoryItemId === undefined
          ? empty.lines
          : [
              {
                inventoryItemId: search.inventoryItemId,
                servedSince:
                  search.chooseShare && holderIsSource
                    ? UNSELECTED_SHARE
                    : (search.servedSince ?? ''),
                quantity:
                  search.quantityMilli === undefined ? '' : quantityText(search.quantityMilli),
              },
            ],
  };
}
