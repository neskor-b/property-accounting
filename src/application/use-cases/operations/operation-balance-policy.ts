import { calculateDeltas } from '../../../domain/accounting';
import type { BalanceDelta } from '../../../domain/inventory';
import { err, ok, type Result } from '../../../domain/result';
import type {
  AppError,
  BalanceKey,
  BalanceSnapshot,
  OperationDto,
} from '../../ports/operation-repository';

type InsufficientBalanceError = Extract<
  AppError,
  { code: 'INSUFFICIENT_BALANCE' }
>;

type BalanceQuantityRangeError = Extract<
  AppError,
  { code: 'BALANCE_QUANTITY_OUT_OF_RANGE' }
>;

type InconsistentJournalError = Extract<
  AppError,
  { code: 'INCONSISTENT_JOURNAL' }
>;

function compareBalanceKeys(left: BalanceKey, right: BalanceKey): number {
  return (
    left.inventoryItemId.localeCompare(right.inventoryItemId) ||
    left.holder.locationId.localeCompare(right.holder.locationId) ||
    (left.holder.personId ?? '').localeCompare(right.holder.personId ?? '')
  );
}

function balanceIdentity(key: BalanceKey): string {
  return JSON.stringify([
    key.inventoryItemId,
    key.holder.locationId,
    key.holder.personId,
  ]);
}

function keyOf(delta: BalanceDelta): BalanceKey {
  return {
    inventoryItemId: delta.inventoryItemId,
    holder: delta.holder,
  };
}

function balanceQuantityOutOfRange(
  delta: BalanceDelta,
): BalanceQuantityRangeError {
  return {
    code: 'BALANCE_QUANTITY_OUT_OF_RANGE',
    message: 'Кількість залишку перевищує безпечний числовий діапазон',
    inventoryItemId: delta.inventoryItemId,
    holder: delta.holder,
  };
}

function addBalanceQuantity(
  currentQuantity: number,
  quantityDelta: number,
  delta: BalanceDelta,
): Result<number, BalanceQuantityRangeError> {
  const quantity = currentQuantity + quantityDelta;
  if (
    !Number.isSafeInteger(currentQuantity) ||
    !Number.isSafeInteger(quantityDelta) ||
    !Number.isSafeInteger(quantity)
  ) {
    return err(balanceQuantityOutOfRange(delta));
  }
  return ok(quantity);
}

function groupDeltas(
  deltas: readonly BalanceDelta[],
): Result<BalanceDelta[], BalanceQuantityRangeError> {
  const grouped = new Map<string, BalanceDelta>();
  for (const delta of deltas) {
    const identity = balanceIdentity(keyOf(delta));
    const current = grouped.get(identity);
    const groupedQuantity = addBalanceQuantity(
      current?.quantityDelta ?? 0,
      delta.quantityDelta,
      delta,
    );
    if (!groupedQuantity.ok) {
      return groupedQuantity;
    }
    grouped.set(identity, {
      inventoryItemId: delta.inventoryItemId,
      holder: delta.holder,
      quantityDelta: groupedQuantity.value,
    });
  }
  return ok(
    [...grouped.values()].sort((left, right) =>
      compareBalanceKeys(keyOf(left), keyOf(right)),
    ),
  );
}

function operationDraftOf(operation: OperationDto) {
  return {
    kind: operation.kind,
    state: operation.state,
    operationDate: operation.operationDate,
    note: operation.note,
    documentId: operation.documentId,
    source: operation.source,
    destination: operation.destination,
    lines: [...operation.lines],
  };
}

function insufficientBalance(
  delta: BalanceDelta,
  available: number,
): InsufficientBalanceError {
  return {
    code: 'INSUFFICIENT_BALANCE',
    message: 'Недостатньо майна у джерелі',
    inventoryItemId: delta.inventoryItemId,
    holder: delta.holder,
    available,
    requested: -delta.quantityDelta,
  };
}

function inconsistentJournal(operationId: string): InconsistentJournalError {
  return {
    code: 'INCONSISTENT_JOURNAL',
    message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
    operationId,
  };
}

export function affectedBalanceKeys(
  stages: readonly (readonly BalanceDelta[])[],
): BalanceKey[] {
  const affected = new Map<string, BalanceKey>();
  for (const stage of stages) {
    for (const delta of stage) {
      const key = keyOf(delta);
      affected.set(balanceIdentity(key), key);
    }
  }
  return [...affected.values()].sort(compareBalanceKeys);
}

export function invertDeltas(
  deltas: readonly BalanceDelta[],
): BalanceDelta[] {
  return deltas.map((delta) => ({
    ...delta,
    quantityDelta: -delta.quantityDelta,
  }));
}

export function applyBalanceStages(
  currentBalances: readonly BalanceSnapshot[],
  stages: readonly (readonly BalanceDelta[])[],
): Result<
  BalanceSnapshot[],
  InsufficientBalanceError | BalanceQuantityRangeError
> {
  const balances = new Map(
    currentBalances.map((balance) => [balanceIdentity(balance), balance]),
  );

  for (const stage of stages) {
    const groupedDeltas = groupDeltas(stage);
    if (!groupedDeltas.ok) {
      return groupedDeltas;
    }
    for (const delta of groupedDeltas.value) {
      const identity = balanceIdentity(keyOf(delta));
      const available = balances.get(identity)?.quantity ?? 0;
      const quantity = addBalanceQuantity(
        available,
        delta.quantityDelta,
        delta,
      );
      if (!quantity.ok) {
        return quantity;
      }
      if (quantity.value < 0) {
        return err(insufficientBalance(delta, available));
      }
      balances.set(identity, { ...keyOf(delta), quantity: quantity.value });
    }
  }

  return ok([...balances.values()].sort(compareBalanceKeys));
}

export function replayPostedOperations(
  operations: readonly OperationDto[],
): Result<
  BalanceSnapshot[],
  InconsistentJournalError | BalanceQuantityRangeError
> {
  let balances: BalanceSnapshot[] = [];

  for (const operation of operations) {
    const deltas = calculateDeltas(operationDraftOf(operation));
    if (!deltas.ok) {
      return err(inconsistentJournal(operation.id));
    }
    const applied = applyBalanceStages(balances, [deltas.value]);
    if (!applied.ok) {
      if (applied.error.code === 'BALANCE_QUANTITY_OUT_OF_RANGE') {
        return err(applied.error);
      }
      return err(inconsistentJournal(operation.id));
    }
    balances = applied.value;
  }

  return ok(balances);
}
