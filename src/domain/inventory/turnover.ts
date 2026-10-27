import { err, ok, type Result } from '../result';
import {
  historicalOperationDeltas,
  netBalancesOf,
  type BalanceQuantityRangeError,
  type BalanceSnapshot,
  type InconsistentJournalError,
  type RecordedMovement,
} from '../operations/balance-stages';
import type { Holder } from './inventory';

/** What one holder had, received, issued and had left for one nomenclature number over a period. */
export type HolderTurnover = {
  readonly inventoryItemId: string;
  readonly holder: Holder;
  readonly openingMilli: number;
  readonly receivedMilli: number;
  /** Positive: how much left the holder. */
  readonly issuedMilli: number;
  readonly closingMilli: number;
};

export type TurnoverStatement = {
  readonly holders: readonly HolderTurnover[];
  /** Shares as of the end of the day before the period starts. */
  readonly openingShares: readonly BalanceSnapshot[];
  /** Shares as of the end of the last day of the period. */
  readonly closingShares: readonly BalanceSnapshot[];
};

type Figures = {
  inventoryItemId: string;
  holder: Holder;
  openingMilli: number;
  receivedMilli: number;
  issuedMilli: number;
  closingMilli: number;
};

type FigureField = 'openingMilli' | 'receivedMilli' | 'issuedMilli' | 'closingMilli';

function holderIdentity(inventoryItemId: string, holder: Holder): string {
  return JSON.stringify([inventoryItemId, holder.locationId, holder.personId]);
}

function rangeError(inventoryItemId: string, holder: Holder): BalanceQuantityRangeError {
  return {
    code: 'BALANCE_QUANTITY_OUT_OF_RANGE',
    message: 'Кількість залишку перевищує безпечний числовий діапазон',
    inventoryItemId,
    holder,
    servedSince: null,
  };
}

/**
 * Turnover of every holder over `[periodStart, periodEnd]` (calendar dates, both inclusive) from
 * the posted operations: opening is the net balance of operations dated before the start, closing
 * the net balance of operations dated up to the end, and each operation inside the period moves a
 * holder by its net quantity over all of the holder's shares — positive is received, negative is
 * issued. A move between shares of one holder (commissioning, returning to storage) nets to zero
 * and is no turnover. Because closing and opening are sums over the same operations plus the
 * period's, `closing = opening + received − issued` holds for every row by construction. A
 * negative opening or closing (operations entered with back dates) is returned as is. Holders
 * whose four figures are all zero are left out.
 */
export function turnoverOf(input: {
  readonly operations: readonly RecordedMovement[];
  readonly periodStart: string;
  readonly periodEnd: string;
}): Result<TurnoverStatement, InconsistentJournalError | BalanceQuantityRangeError> {
  const { operations, periodStart, periodEnd } = input;
  const upToEnd = operations.filter((operation) => operation.operationDate <= periodEnd);
  const before = upToEnd.filter((operation) => operation.operationDate < periodStart);
  const inPeriod = upToEnd.filter((operation) => operation.operationDate >= periodStart);

  const opening = netBalancesOf(before);
  if (!opening.ok) return opening;
  const closing = netBalancesOf(upToEnd);
  if (!closing.ok) return closing;

  const figures = new Map<string, Figures>();
  const figuresOf = (inventoryItemId: string, holder: Holder): Figures => {
    const identity = holderIdentity(inventoryItemId, holder);
    let found = figures.get(identity);
    if (found === undefined) {
      found = {
        inventoryItemId,
        holder,
        openingMilli: 0,
        receivedMilli: 0,
        issuedMilli: 0,
        closingMilli: 0,
      };
      figures.set(identity, found);
    }
    return found;
  };
  const add = (
    row: Figures,
    field: FigureField,
    amountMilli: number,
  ): BalanceQuantityRangeError | null => {
    const sum = row[field] + amountMilli;
    if (!Number.isSafeInteger(sum)) return rangeError(row.inventoryItemId, row.holder);
    row[field] = sum;
    return null;
  };

  for (const share of opening.value) {
    const row = figuresOf(share.inventoryItemId, share.holder);
    const failure = add(row, 'openingMilli', share.quantityMilli);
    if (failure) return err(failure);
  }
  for (const share of closing.value) {
    const row = figuresOf(share.inventoryItemId, share.holder);
    const failure = add(row, 'closingMilli', share.quantityMilli);
    if (failure) return err(failure);
  }
  for (const operation of inPeriod) {
    const deltas = historicalOperationDeltas(operation);
    if (!deltas.ok) return deltas;
    const netByHolder = new Map<
      string,
      { inventoryItemId: string; holder: Holder; netMilli: number }
    >();
    for (const delta of deltas.value) {
      const identity = holderIdentity(delta.inventoryItemId, delta.holder);
      const current = netByHolder.get(identity) ?? {
        inventoryItemId: delta.inventoryItemId,
        holder: delta.holder,
        netMilli: 0,
      };
      current.netMilli += delta.quantityDeltaMilli;
      if (!Number.isSafeInteger(current.netMilli)) {
        return err(rangeError(delta.inventoryItemId, delta.holder));
      }
      netByHolder.set(identity, current);
    }
    for (const { inventoryItemId, holder, netMilli } of netByHolder.values()) {
      if (netMilli === 0) continue;
      const row = figuresOf(inventoryItemId, holder);
      const failure =
        netMilli > 0 ? add(row, 'receivedMilli', netMilli) : add(row, 'issuedMilli', -netMilli);
      if (failure) return err(failure);
    }
  }

  const holders = [...figures.entries()]
    .filter(
      ([, row]) =>
        row.openingMilli !== 0 ||
        row.receivedMilli !== 0 ||
        row.issuedMilli !== 0 ||
        row.closingMilli !== 0,
    )
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, row]) => row);
  return ok({ holders, openingShares: opening.value, closingShares: closing.value });
}
