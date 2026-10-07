import { validateQuantityMilli } from '../../../domain/quantity';
import { calculateDeltas } from '../../../domain/accounting';
import type { BalanceDelta } from '../../../domain/inventory';
import type { PostedMovement } from '../../../domain/operations';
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
    (left.holder.personId ?? '').localeCompare(right.holder.personId ?? '') ||
    // A share in storage (no service date) goes first.
    (left.servedSince ?? '').localeCompare(
      right.servedSince ?? '',
    )
  );
}

function balanceIdentity(key: BalanceKey): string {
  return JSON.stringify([
    key.inventoryItemId,
    key.holder.locationId,
    key.holder.personId,
    key.servedSince,
  ]);
}

function keyOf(delta: BalanceDelta): BalanceKey {
  return {
    inventoryItemId: delta.inventoryItemId,
    holder: delta.holder,
    servedSince: delta.servedSince,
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
    servedSince: delta.servedSince,
  };
}

function addBalanceQuantity(
  currentQuantityMilli: number,
  quantityDeltaMilli: number,
  delta: BalanceDelta,
): Result<number, BalanceQuantityRangeError> {
  const quantityMilli = currentQuantityMilli + quantityDeltaMilli;
  if (
    !Number.isSafeInteger(currentQuantityMilli) ||
    !Number.isSafeInteger(quantityDeltaMilli) ||
    !Number.isSafeInteger(quantityMilli)
  ) {
    return err(balanceQuantityOutOfRange(delta));
  }
  return ok(quantityMilli);
}

function groupDeltas(
  deltas: readonly BalanceDelta[],
): Result<BalanceDelta[], BalanceQuantityRangeError> {
  const grouped = new Map<string, BalanceDelta>();
  for (const delta of deltas) {
    const identity = balanceIdentity(keyOf(delta));
    const current = grouped.get(identity);
    const groupedQuantity = addBalanceQuantity(
      current?.quantityDeltaMilli ?? 0,
      delta.quantityDeltaMilli,
      delta,
    );
    if (!groupedQuantity.ok) {
      return groupedQuantity;
    }
    grouped.set(identity, {
      inventoryItemId: delta.inventoryItemId,
      holder: delta.holder,
      servedSince: delta.servedSince,
      quantityDeltaMilli: groupedQuantity.value,
    });
  }
  return ok(
    [...grouped.values()].sort((left, right) =>
      compareBalanceKeys(keyOf(left), keyOf(right)),
    ),
  );
}

function movementOf(operation: OperationDto): PostedMovement {
  return {
    operationId: operation.id,
    primitive: operation.primitive,
    operationDate: operation.operationDate,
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
    servedSince: delta.servedSince,
    available,
    requested: -delta.quantityDeltaMilli,
  };
}

function inconsistentJournal(operationId: string): InconsistentJournalError {
  return {
    code: 'INCONSISTENT_JOURNAL',
    message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
    operationId,
  };
}

/** Returns the distinct full share keys changed by these stages. */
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

/** Reverses an operation effect without changing its share keys. */
export function invertDeltas(deltas: readonly BalanceDelta[]): BalanceDelta[] {
  return deltas.map((delta) => ({
    ...delta,
    quantityDeltaMilli: -delta.quantityDeltaMilli,
  }));
}

/** Applies atomic stages with full-share sufficiency and safe-integer checks. */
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
      const available = balances.get(identity)?.quantityMilli ?? 0;
      const quantityMilli = addBalanceQuantity(
        available,
        delta.quantityDeltaMilli,
        delta,
      );
      if (!quantityMilli.ok) {
        return quantityMilli;
      }
      if (quantityMilli.value < 0) {
        return err(insufficientBalance(delta, available));
      }
      balances.set(identity, {
        ...keyOf(delta),
        quantityMilli: quantityMilli.value,
      });
    }
  }

  return ok([...balances.values()].sort(compareBalanceKeys));
}

/** Coalesces historical rows only for replay; live requests still reject duplicates. */
function replayMovement(operation: OperationDto): Result<PostedMovement,
  InconsistentJournalError | BalanceQuantityRangeError> {
  const holder = operation.source ?? operation.destination;
  if (!holder) return err(inconsistentJournal(operation.id));
  const lines = new Map<string, PostedMovement['lines'][number]>();
  for (const line of operation.lines) {
    if (!validateQuantityMilli(line.quantityMilli).ok) {
      return err(inconsistentJournal(operation.id));
    }
    const identity = JSON.stringify([line.inventoryItemId, line.servedSince]);
    const existing = lines.get(identity);
    const quantity = addBalanceQuantity(existing?.quantityMilli ?? 0,
      line.quantityMilli, { ...line, holder,
        quantityDeltaMilli: line.quantityMilli });
    if (!quantity.ok) return quantity;
    lines.set(identity, { ...line, quantityMilli: quantity.value });
  }
  return ok({ ...movementOf(operation), lines: [...lines.values()] });
}

/**
 * Reconstructs a posted operation's historical effect for replay or reversal.
 * Coalesces legacy date duplicates without changing the journal; invalid history
 * returns INCONSISTENT_JOURNAL and unsafe sums return BALANCE_QUANTITY_OUT_OF_RANGE.
 */
export function historicalOperationDeltas(
  operation: OperationDto,
): Result<BalanceDelta[], InconsistentJournalError | BalanceQuantityRangeError> {
  const movement = replayMovement(operation);
  if (!movement.ok) return movement;
  const deltas = calculateDeltas(movement.value);
  return deltas.ok ? deltas : err(inconsistentJournal(operation.id));
}

/** Rebuilds date-keyed balances without changing historical operation rows. */
export function replayPostedOperations(
  operations: readonly OperationDto[],
): Result<
  BalanceSnapshot[],
  InconsistentJournalError | BalanceQuantityRangeError
> {
  let balances: BalanceSnapshot[] = [];

  for (const operation of operations) {
    const deltas = historicalOperationDeltas(operation);
    if (!deltas.ok) return deltas;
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
