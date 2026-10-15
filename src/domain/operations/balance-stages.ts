/**
 * The balance projection's pure stages: applying an operation's deltas with the
 * no-negative-balance and safe-integer checks, reversing them, and replaying the
 * whole journal. Incremental updates and a full rebuild both go through here, so
 * they produce the same numbers. Integers only.
 */

import type { BalanceDelta, Holder } from '../inventory/inventory';
import { err, ok, type Result } from '../result';
import { calculateDeltas } from './accounting';
import type { OperationLine, PostedMovement } from './operations';

/** One share of a balance: what is held, by whom, since when. */
export type BalanceKey = {
  readonly inventoryItemId: string;
  readonly holder: Holder;
  /** Calendar date identifying the share; `null` — the share is in storage. */
  readonly servedSince: string | null;
};

export type BalanceSnapshot = BalanceKey & {
  readonly quantityMilli: number;
};

/** A journal entry as replay reads it: the operation's id and the movement it recorded. */
export type RecordedMovement = Readonly<Omit<PostedMovement, 'operationId' | 'lines'>> & {
  readonly id: string;
  readonly lines: readonly OperationLine[];
};

export type InsufficientBalanceError = {
  readonly code: 'INSUFFICIENT_BALANCE';
  readonly message: string;
  readonly inventoryItemId: string;
  readonly holder: Holder;
  readonly servedSince: string | null;
  readonly available: number;
  readonly requested: number;
};

export type BalanceQuantityRangeError = {
  readonly code: 'BALANCE_QUANTITY_OUT_OF_RANGE';
  readonly message: string;
  readonly inventoryItemId: string;
  readonly holder: Holder;
  readonly servedSince: string | null;
};

export type InconsistentJournalError = {
  readonly code: 'INCONSISTENT_JOURNAL';
  readonly message: string;
  readonly operationId: string;
};

function compareBalanceKeys(left: BalanceKey, right: BalanceKey): number {
  return (
    left.inventoryItemId.localeCompare(right.inventoryItemId) ||
    left.holder.locationId.localeCompare(right.holder.locationId) ||
    (left.holder.personId ?? '').localeCompare(right.holder.personId ?? '') ||
    // A share in storage (no service date) goes first.
    (left.servedSince ?? '').localeCompare(right.servedSince ?? '')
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

function balanceQuantityOutOfRange(delta: BalanceDelta): BalanceQuantityRangeError {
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
    [...grouped.values()].sort((left, right) => compareBalanceKeys(keyOf(left), keyOf(right))),
  );
}

function movementOf(operation: RecordedMovement): PostedMovement {
  return {
    operationId: operation.id,
    primitive: operation.primitive,
    operationDate: operation.operationDate,
    source: operation.source,
    destination: operation.destination,
    lines: [...operation.lines],
  };
}

function insufficientBalance(delta: BalanceDelta, available: number): InsufficientBalanceError {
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

/** The refusal for a journal that no longer replays without a negative balance. */
export function inconsistentJournal(operationId: string): InconsistentJournalError {
  return {
    code: 'INCONSISTENT_JOURNAL',
    message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
    operationId,
  };
}

/** Returns the distinct full share keys changed by these stages. */
export function affectedBalanceKeys(stages: readonly (readonly BalanceDelta[])[]): BalanceKey[] {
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
): Result<BalanceSnapshot[], InsufficientBalanceError | BalanceQuantityRangeError> {
  const balances = new Map(currentBalances.map((balance) => [balanceIdentity(balance), balance]));

  for (const stage of stages) {
    const groupedDeltas = groupDeltas(stage);
    if (!groupedDeltas.ok) {
      return groupedDeltas;
    }
    for (const delta of groupedDeltas.value) {
      const identity = balanceIdentity(keyOf(delta));
      const available = balances.get(identity)?.quantityMilli ?? 0;
      const quantityMilli = addBalanceQuantity(available, delta.quantityDeltaMilli, delta);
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

/**
 * Reconstructs a posted operation's historical effect for replay or reversal.
 * Validates original lines before combining their effects, without applying the
 * editable request-line limit to synthetic totals; invalid history
 * returns INCONSISTENT_JOURNAL and unsafe sums return BALANCE_QUANTITY_OUT_OF_RANGE.
 */
export function historicalOperationDeltas(
  operation: RecordedMovement,
): Result<BalanceDelta[], InconsistentJournalError | BalanceQuantityRangeError> {
  const movement = movementOf(operation);
  if (movement.lines.length === 0) return err(inconsistentJournal(operation.id));
  const historicalDeltas: BalanceDelta[] = [];
  for (const line of movement.lines) {
    const deltas = calculateDeltas({ ...movement, lines: [line] });
    if (!deltas.ok) return err(inconsistentJournal(operation.id));
    historicalDeltas.push(...deltas.value);
  }
  return groupDeltas(historicalDeltas);
}

/** Rebuilds date-keyed balances without changing historical operation rows. */
export function replayPostedOperations(
  operations: readonly RecordedMovement[],
): Result<BalanceSnapshot[], InconsistentJournalError | BalanceQuantityRangeError> {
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

/**
 * The net balance every share holds after the given posted operations: each operation's
 * historical deltas summed per share, with no ordering and no sufficiency check. Operations
 * entered with back dates can leave a share negative; this returns it as is and the caller
 * decides how to show it. Shares that net to zero are dropped.
 */
export function netBalancesOf(
  operations: readonly RecordedMovement[],
): Result<BalanceSnapshot[], InconsistentJournalError | BalanceQuantityRangeError> {
  const deltas: BalanceDelta[] = [];
  for (const operation of operations) {
    const operationDeltas = historicalOperationDeltas(operation);
    if (!operationDeltas.ok) return operationDeltas;
    for (const delta of operationDeltas.value) {
      deltas.push(delta);
    }
  }
  const grouped = groupDeltas(deltas);
  if (!grouped.ok) return grouped;
  return ok(
    grouped.value
      .filter((delta) => delta.quantityDeltaMilli !== 0)
      .map((delta) => ({ ...keyOf(delta), quantityMilli: delta.quantityDeltaMilli })),
  );
}
