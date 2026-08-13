import {
  quantityScale,
  validateQuantityMilli,
  type QuantityError,
} from './quantity';
import { err, ok, type Result } from './result';

export type InventoryDetailsInput = {
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookNumber: string | null;
  readonly sheet: string | null;
};

export type InventoryDetailsValidationError = {
  readonly code:
    | 'INVENTORY_NUMBER_REQUIRED'
    | 'INVENTORY_NAME_REQUIRED'
    | 'INVENTORY_UNIT_REQUIRED'
    | 'INVENTORY_PRICE_INVALID';
  readonly message: string;
};

export function validateInventoryDetails(
  input: InventoryDetailsInput,
): Result<InventoryDetailsInput, InventoryDetailsValidationError> {
  const inventoryNumber = input.inventoryNumber.trim();
  if (inventoryNumber.length === 0) {
    return err({
      code: 'INVENTORY_NUMBER_REQUIRED',
      message: 'Інвентарний номер є обов’язковим',
    });
  }
  const name = input.name.trim();
  if (name.length === 0) {
    return err({
      code: 'INVENTORY_NAME_REQUIRED',
      message: 'Найменування майна є обов’язковим',
    });
  }
  const unit = input.unit.trim();
  if (unit.length === 0) {
    return err({
      code: 'INVENTORY_UNIT_REQUIRED',
      message: 'Одиниця виміру є обов’язковою',
    });
  }
  if (!Number.isSafeInteger(input.unitPriceMinor) || input.unitPriceMinor < 0) {
    return err({
      code: 'INVENTORY_PRICE_INVALID',
      message: 'Ціна має бути невід’ємним цілим безпечним числом',
    });
  }
  return ok({ ...input, inventoryNumber, name, unit });
}

export type Holder = {
  locationId: string;
  personId: string | null;
};

export type BalanceDelta = {
  inventoryItemId: string;
  holder: Holder;
  quantityDeltaMilli: number;
};

export type LineTotalInput = {
  unitPriceMinor: number;
  quantityMilli: number;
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

const scale = BigInt(quantityScale);

/** Half-up rounding of a non-negative rational to the nearest kopiyka. */
function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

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

  const quantityValidation = validateQuantityMilli(input.quantityMilli);
  if (!quantityValidation.ok) {
    return quantityValidation;
  }

  const lineTotalMinor = roundHalfUp(
    BigInt(input.unitPriceMinor) * BigInt(input.quantityMilli),
    scale,
  );
  if (lineTotalMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    return err({
      code: 'LINE_TOTAL_OVERFLOW',
      message: 'Сума рядка перевищує безпечний числовий діапазон',
    });
  }

  return ok(Number(lineTotalMinor));
}
