import { err, ok, type Result } from './result';

/** Quantities are stored as integer thousandths of a unit. */
export const quantityScale = 1000;

/** One billion units. Bounds the product with price before the overflow check. */
export const maximumQuantityMilli = 1_000_000_000_000;

export type QuantityError = {
  readonly code:
    | 'QUANTITY_NOT_INTEGER'
    | 'QUANTITY_NOT_POSITIVE'
    | 'QUANTITY_TOO_LARGE';
  readonly message: string;
};

export function validateQuantityMilli(
  quantityMilli: number,
): Result<void, QuantityError> {
  if (!Number.isSafeInteger(quantityMilli)) {
    return err({
      code: 'QUANTITY_NOT_INTEGER',
      message: 'Кількість має бути цілим числом тисячних часток одиниці',
    });
  }
  if (quantityMilli <= 0) {
    return err({
      code: 'QUANTITY_NOT_POSITIVE',
      message: 'Кількість має бути більшою за нуль',
    });
  }
  if (quantityMilli > maximumQuantityMilli) {
    return err({
      code: 'QUANTITY_TOO_LARGE',
      message: 'Кількість перевищує допустимий діапазон',
    });
  }

  return ok(undefined);
}
