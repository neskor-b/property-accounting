import { err, ok, type Result } from './result';

export type QuantityError = {
  readonly code: 'QUANTITY_NOT_INTEGER' | 'QUANTITY_NOT_POSITIVE';
  readonly message: string;
};

export function validateQuantity(
  quantity: number,
): Result<void, QuantityError> {
  if (!Number.isSafeInteger(quantity)) {
    return err({
      code: 'QUANTITY_NOT_INTEGER',
      message: 'Кількість має бути цілим безпечним числом',
    });
  }
  if (quantity <= 0) {
    return err({
      code: 'QUANTITY_NOT_POSITIVE',
      message: 'Кількість має бути більшою за нуль',
    });
  }

  return ok(undefined);
}
