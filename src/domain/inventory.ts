import { validateQuantity, type QuantityError } from './quantity';
import { err, ok, type Result } from './result';

export type Holder = {
  locationId: string;
  personId: string | null;
};

export type BalanceDelta = {
  inventoryItemId: string;
  holder: Holder;
  quantityDelta: number;
};

export type LineTotalInput = {
  unitPriceMinor: number;
  quantity: number;
};

export type LineTotalError =
  | QuantityError
  | {
      readonly code:
        | 'UNIT_PRICE_NOT_INTEGER'
        | 'UNIT_PRICE_NEGATIVE'
        | 'LINE_TOTAL_OVERFLOW';
      readonly message: string;
    };

export function calculateLineTotal(
  input: LineTotalInput,
): Result<number, LineTotalError> {
  if (!Number.isSafeInteger(input.unitPriceMinor)) {
    return err({
      code: 'UNIT_PRICE_NOT_INTEGER',
      message: 'Ціна за одиницю має бути цілим безпечним числом',
    });
  }
  if (input.unitPriceMinor < 0) {
    return err({
      code: 'UNIT_PRICE_NEGATIVE',
      message: 'Ціна за одиницю не може бути від’ємною',
    });
  }

  const quantityValidation = validateQuantity(input.quantity);
  if (!quantityValidation.ok) {
    return quantityValidation;
  }

  const lineTotalMinor = input.unitPriceMinor * input.quantity;
  if (!Number.isSafeInteger(lineTotalMinor)) {
    return err({
      code: 'LINE_TOTAL_OVERFLOW',
      message: 'Сума рядка перевищує безпечний числовий діапазон',
    });
  }

  return ok(lineTotalMinor);
}
