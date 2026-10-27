import { quantityScale, validateQuantityMilli, type QuantityError } from '../quantity';
import { err, ok, type Result } from '../result';

export type InventoryDetailsInput = {
  readonly nomenclatureNumber: string;
  /** Optional second requisite; a blank value is stored as `null`. */
  readonly inventoryNumber: string | null;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookId: string | null;
  readonly sheet: string | null;
};

export type InventoryDetailsValidationError = {
  readonly code:
    | 'NOMENCLATURE_NUMBER_REQUIRED'
    | 'INVENTORY_NAME_REQUIRED'
    | 'INVENTORY_UNIT_REQUIRED'
    | 'INVENTORY_PRICE_INVALID';
  readonly message: string;
};

export function validateInventoryDetails(
  input: InventoryDetailsInput,
): Result<InventoryDetailsInput, InventoryDetailsValidationError> {
  const nomenclatureNumber = input.nomenclatureNumber.trim();
  if (nomenclatureNumber.length === 0) {
    return err({
      code: 'NOMENCLATURE_NUMBER_REQUIRED',
      message: 'Номенклатурний номер є обов’язковим',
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
  const inventoryNumber = input.inventoryNumber?.trim() || null;
  return ok({ ...input, nomenclatureNumber, inventoryNumber, name, unit });
}

export type Holder = {
  locationId: string;
  personId: string | null;
};

export type LineValueHolder = Holder & {
  readonly quantityMilli: number;
};

export type AllocatedLineValue = LineValueHolder & {
  readonly valueMinor: number;
};

export type HolderFilter = {
  readonly locationId?: string;
  readonly personId?: string | null;
};

/** Whether one balance row satisfies a location/person filter — **one condition on one row**,
 * never two independent ones (decision 35/126 of the spec): a card that holds ten units under a
 * different person at the very same location does not belong in a "this person at this location"
 * selection. The single rule behind the list's `EXISTS` filter, its holder totals, and the export
 * file's per-row holder listing — kept in `domain` so none of those three can drift from it. */
export function holderMatchesFilter(holder: Holder, filter: HolderFilter): boolean {
  return (
    (!filter.locationId || holder.locationId === filter.locationId) &&
    (filter.personId === undefined || holder.personId === filter.personId)
  );
}

export type BalanceDelta = {
  inventoryItemId: string;
  holder: Holder;
  servedSince: string | null;
  quantityDeltaMilli: number;
};

export type LineTotalInput = {
  unitPriceMinor: number;
  quantityMilli: number;
};

export type LineTotalError =
  | QuantityError
  | {
      readonly code: 'UNIT_PRICE_NOT_INTEGER' | 'UNIT_PRICE_NEGATIVE' | 'LINE_TOTAL_OVERFLOW';
      readonly message: string;
    };

const scale = BigInt(quantityScale);

/** Half-up rounding of a non-negative rational to the nearest kopiyka. */
function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function calculateLineTotal(input: LineTotalInput): Result<number, LineTotalError> {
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

export function allocateLineValue(input: {
  readonly unitPriceMinor: number;
  readonly holders: readonly LineValueHolder[];
}): Result<readonly AllocatedLineValue[], LineTotalError> {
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
  if (input.holders.length === 0) {
    return ok([]);
  }

  let totalQuantityMilli = 0n;
  for (const holder of input.holders) {
    const validation = validateQuantityMilli(holder.quantityMilli);
    if (!validation.ok) {
      return validation;
    }
    totalQuantityMilli += BigInt(holder.quantityMilli);
  }
  if (totalQuantityMilli > BigInt(Number.MAX_SAFE_INTEGER)) {
    return err({
      code: 'LINE_TOTAL_OVERFLOW',
      message: 'Сума рядка перевищує безпечний числовий діапазон',
    });
  }

  const totalResult = calculateLineTotal({
    unitPriceMinor: input.unitPriceMinor,
    quantityMilli: Number(totalQuantityMilli),
  });
  if (!totalResult.ok) {
    return totalResult;
  }

  // Service changes split shares, not holders: round between holders first.
  const groups = new Map<string, { holder: LineValueHolder; indices: number[] }>();
  input.holders.forEach((holder, index) => {
    const identity = JSON.stringify([holder.locationId, holder.personId]);
    const group = groups.get(identity);
    if (group) {
      group.holder = {
        ...group.holder,
        quantityMilli: group.holder.quantityMilli + holder.quantityMilli,
      };
      group.indices.push(index);
    } else {
      groups.set(identity, { holder: { ...holder }, indices: [index] });
    }
  });
  if (groups.size < input.holders.length) {
    const grouped = [...groups.values()];
    const holderValues = allocateLineValue({
      unitPriceMinor: input.unitPriceMinor,
      holders: grouped.map((group) => group.holder),
    });
    if (!holderValues.ok) return holderValues;
    const shares = input.holders.map((holder) => ({ ...holder, valueMinor: 0 }));
    grouped.forEach((group, groupIndex) => {
      const value = BigInt(holderValues.value[groupIndex].valueMinor);
      const quantity = BigInt(group.holder.quantityMilli);
      const ranked = group.indices
        .map((index) => {
          const numerator = value * BigInt(shares[index].quantityMilli);
          shares[index].valueMinor = Number(numerator / quantity);
          return { index, remainder: numerator % quantity };
        })
        .sort((left, right) =>
          left.remainder === right.remainder
            ? left.index - right.index
            : left.remainder > right.remainder
              ? -1
              : 1,
        );
      let residual =
        value - group.indices.reduce((sum, index) => sum + BigInt(shares[index].valueMinor), 0n);
      for (const share of ranked) {
        if (residual === 0n) break;
        shares[share.index].valueMinor += 1;
        residual -= 1n;
      }
    });
    return ok(shares);
  }

  const denominator = BigInt(quantityScale);
  const allocations = input.holders.map((holder, index) => {
    const exactNumerator = BigInt(input.unitPriceMinor) * BigInt(holder.quantityMilli);
    const valueMinor = exactNumerator / denominator;
    return {
      index,
      holder,
      valueMinor,
      remainder: exactNumerator % denominator,
    };
  });
  const floorTotal = allocations.reduce((sum, allocation) => sum + allocation.valueMinor, 0n);
  let residual = BigInt(totalResult.value) - floorTotal;
  const ranked = [...allocations].sort((left, right) => {
    if (left.remainder !== right.remainder) {
      return left.remainder > right.remainder ? -1 : 1;
    }
    const locationOrder = left.holder.locationId.localeCompare(right.holder.locationId);
    if (locationOrder !== 0) {
      return locationOrder;
    }
    return (left.holder.personId ?? '').localeCompare(right.holder.personId ?? '');
  });
  const allocated = allocations.map((allocation) => ({
    ...allocation.holder,
    valueMinor: Number(allocation.valueMinor),
  }));
  for (const allocation of ranked) {
    if (residual === 0n) {
      break;
    }
    allocated[allocation.index] = {
      ...allocated[allocation.index],
      valueMinor: allocated[allocation.index].valueMinor + 1,
    };
    residual -= 1n;
  }
  const totalAllocated = allocated.reduce(
    (sum, allocation) => sum + BigInt(allocation.valueMinor),
    0n,
  );
  if (
    totalAllocated !== BigInt(totalResult.value) ||
    totalAllocated > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    return err({
      code: 'LINE_TOTAL_OVERFLOW',
      message: 'Сума рядка перевищує безпечний числовий діапазон',
    });
  }
  return ok(allocated);
}
