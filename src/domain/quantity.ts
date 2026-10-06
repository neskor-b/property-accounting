import { err, ok, type Result } from './result';

/** Quantities are stored as integer thousandths of a unit. */
export const quantityScale = 1000;

/** One billion units. Bounds the product with price before the overflow check. */
export const maximumQuantityMilli = 1_000_000_000_000;

/**
 * Plain text for a count in a sentence: whole units, a decimal comma only when thousandths
 * remain. Integer arithmetic only, so no rounding can creep into accounting text.
 */
export function formatQuantityMilli(quantityMilli: number): string {
  const sign = quantityMilli < 0 ? '-' : '';
  const absolute = Math.abs(quantityMilli);
  const whole = Math.trunc(absolute / quantityScale);
  const thousandths = absolute % quantityScale;
  if (thousandths === 0) {
    return `${sign}${whole}`;
  }
  const fraction = String(thousandths).padStart(3, '0').replace(/0+$/, '');
  return `${sign}${whole},${fraction}`;
}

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
