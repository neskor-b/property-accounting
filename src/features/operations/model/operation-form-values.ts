import type { OperationCardDto } from '../../../shared/contracts';
import type { OperationFormInput } from './operation-form-schema';

/**
 * The inverse of `parseQuantityMilli`, deliberately without `Intl.NumberFormat`'s grouping
 * separators: the value must re-parse through the same function the schema uses, and a
 * thousands separator would not.
 */
function quantityText(quantityMilli: number): string {
  const whole = Math.trunc(quantityMilli / 1000);
  const fraction = quantityMilli % 1000;
  if (fraction === 0) {
    return String(whole);
  }
  return `${whole}.${String(fraction).padStart(3, '0').replace(/0+$/, '')}`;
}

/**
 * Картка — єдине джерело наповнення форми редагування (рішення 47). Кількість
 * повертається в текст тим самим форматером, яким її показує таблиця, щоб
 * незмінене поле не змінювало числа після збереження.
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
      quantity: quantityText(line.quantityMilli),
    })),
  };
}
