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

function groupDeltas(deltas: readonly BalanceDelta[]): BalanceDelta[] {
  const grouped = new Map<string, BalanceDelta>();
  for (const delta of deltas) {
    const identity = balanceIdentity(keyOf(delta));
    const current = grouped.get(identity);
    grouped.set(identity, {
      inventoryItemId: delta.inventoryItemId,
      holder: delta.holder,
      quantityDelta: (current?.quantityDelta ?? 0) + delta.quantityDelta,
    });
  }
  return [...grouped.values()].sort((left, right) =>
    compareBalanceKeys(keyOf(left), keyOf(right)),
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
): Result<BalanceSnapshot[], InsufficientBalanceError> {
  const balances = new Map(
    currentBalances.map((balance) => [balanceIdentity(balance), balance]),
  );

  for (const stage of stages) {
    for (const delta of groupDeltas(stage)) {
      const identity = balanceIdentity(keyOf(delta));
      const available = balances.get(identity)?.quantity ?? 0;
      const quantity = available + delta.quantityDelta;
      if (quantity < 0) {
        return err(insufficientBalance(delta, available));
      }
      balances.set(identity, { ...keyOf(delta), quantity });
    }
  }

  return ok([...balances.values()].sort(compareBalanceKeys));
}

export function replayPostedOperations(
  operations: readonly OperationDto[],
): Result<BalanceSnapshot[], InconsistentJournalError> {
  let balances: BalanceSnapshot[] = [];

  for (const operation of operations) {
    const deltas = calculateDeltas(operationDraftOf(operation));
    if (!deltas.ok) {
      return err(inconsistentJournal(operation.id));
    }
    const applied = applyBalanceStages(balances, [deltas.value]);
    if (!applied.ok) {
      return err(inconsistentJournal(operation.id));
    }
    balances = applied.value;
  }

  return ok(balances);
}
