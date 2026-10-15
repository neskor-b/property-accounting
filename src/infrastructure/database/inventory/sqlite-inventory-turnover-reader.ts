import type BetterSqlite3 from 'better-sqlite3';
import type {
  InventoryAsOfReadFailure,
  InventoryTurnoverCard,
  InventoryTurnoverFilters,
  InventoryTurnoverPeriod,
  InventoryTurnoverReader,
} from '../../../application/inventory/ports';
import { allocateLineValue, calculateLineTotal } from '../../../domain/inventory/inventory';
import {
  turnoverOf,
  type HolderTurnover,
  type TurnoverStatement,
} from '../../../domain/inventory/turnover';
import type { BalanceSnapshot } from '../../../domain/operations/balance-stages';
import { err, ok, type Result } from '../../../domain/result';
import type {
  InventoryTurnoverDto,
  InventoryTurnoverFiguresDto,
  InventoryTurnoverHolderDto,
  InventoryTurnoverItemDto,
} from '../../../shared/inventory/contract';
import { SqliteOperationJournal } from '../operations/sqlite-operation-journal';
import { CatalogValueOverflowError, readCatalogOrFailure } from '../read-or-storage-failure';
import { SqliteInventoryReader } from './sqlite-inventory-reader';

type HolderNames = { locationName: string; personName: string | null };

function holderKey(locationId: string, personId: string | null): string {
  return JSON.stringify([locationId, personId]);
}

function lineTotal(unitPriceMinor: number, quantityMilli: number): number {
  if (quantityMilli === 0) return 0;
  const total = calculateLineTotal({ unitPriceMinor, quantityMilli });
  if (!total.ok) throw new CatalogValueOverflowError();
  return total.value;
}

/** Value of every positive share by the same allocation the list uses, summed per holder. */
function allocatedValueByHolder(
  shares: readonly BalanceSnapshot[],
  unitPriceMinor: number,
): Map<string, number> {
  const positive = shares.filter((share) => share.quantityMilli > 0);
  const allocations = allocateLineValue({
    unitPriceMinor,
    holders: positive.map((share) => ({
      locationId: share.holder.locationId,
      personId: share.holder.personId,
      quantityMilli: share.quantityMilli,
    })),
  });
  if (!allocations.ok) throw new CatalogValueOverflowError();
  const byHolder = new Map<string, number>();
  positive.forEach((share, index) => {
    const key = holderKey(share.holder.locationId, share.holder.personId);
    byHolder.set(key, (byHolder.get(key) ?? 0) + (allocations.value[index]?.valueMinor ?? 0));
  });
  return byHolder;
}

function sumFigures(rows: readonly InventoryTurnoverFiguresDto[]): InventoryTurnoverFiguresDto {
  const total = (pick: (row: InventoryTurnoverFiguresDto) => number): number => {
    const sum = rows.reduce((accumulator, row) => accumulator + pick(row), 0);
    if (!Number.isSafeInteger(sum)) throw new CatalogValueOverflowError();
    return sum;
  };
  return {
    openingMilli: total((row) => row.openingMilli),
    receivedMilli: total((row) => row.receivedMilli),
    issuedMilli: total((row) => row.issuedMilli),
    closingMilli: total((row) => row.closingMilli),
    openingValueMinor: total((row) => row.openingValueMinor ?? 0),
    receivedValueMinor: total((row) => row.receivedValueMinor),
    issuedValueMinor: total((row) => row.issuedValueMinor),
    closingValueMinor: total((row) => row.closingValueMinor ?? 0),
  };
}

/**
 * SQLite `InventoryTurnoverReader`: the journal's posted operations up to the end of the period
 * go through `turnoverOf`; cards come from the same filter code as the list, the holder filters
 * select holder rows, and opening and closing values use the list's allocation so they equal
 * the as-of read to the kopiyka while received and issued are valued per holder on their own.
 * `balances` is never read.
 */
export class SqliteInventoryTurnoverReader implements InventoryTurnoverReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public statement(input: {
    readonly filters: InventoryTurnoverFilters;
    readonly period: InventoryTurnoverPeriod;
  }): Result<InventoryTurnoverDto, InventoryAsOfReadFailure> {
    const read = readCatalogOrFailure({
      sqlite: this.sqlite,
      read: () => this.build(input.filters, input.period),
    });
    if (!read.ok) return read;
    return read.value;
  }

  private build(
    filters: InventoryTurnoverFilters,
    period: InventoryTurnoverPeriod,
  ): Result<InventoryTurnoverDto, InventoryAsOfReadFailure> {
    const journal = new SqliteOperationJournal({
      createId: () => {
        throw new Error('A turnover read cannot create ids');
      },
    });
    const turnover = turnoverOf({
      operations: journal.readPostedUpTo(this.sqlite, period.to),
      periodStart: period.from,
      periodEnd: period.to,
    });
    if (!turnover.ok) return err(turnover.error);

    const cards = new SqliteInventoryReader(this.sqlite).cardsMatching(filters);
    const names = this.holderNames(turnover.value.holders);
    const items: InventoryTurnoverItemDto[] = [];
    for (const card of cards) {
      const item = this.itemOf(card, turnover.value, filters, names);
      if (item !== null) items.push(item);
    }
    const figures = sumFigures(items.map((item) => item.figures));
    return ok({
      items,
      totals: {
        positionCount: items.length,
        openingValueMinor: figures.openingValueMinor ?? 0,
        receivedValueMinor: figures.receivedValueMinor,
        issuedValueMinor: figures.issuedValueMinor,
        closingValueMinor: figures.closingValueMinor ?? 0,
      },
      hasContradiction: items.some((item) => item.hasContradiction),
    });
  }

  private itemOf(
    card: InventoryTurnoverCard,
    statement: TurnoverStatement,
    filters: InventoryTurnoverFilters,
    names: Map<string, HolderNames>,
  ): InventoryTurnoverItemDto | null {
    const rows = statement.holders.filter(
      (row) =>
        row.inventoryItemId === card.id &&
        (!filters.locationId || row.holder.locationId === filters.locationId) &&
        (filters.personId === undefined ||
          (filters.personId === null
            ? row.holder.personId === null
            : row.holder.personId === filters.personId)),
    );
    if (rows.length === 0) return null;
    const openingValues = allocatedValueByHolder(
      statement.openingShares.filter((share) => share.inventoryItemId === card.id),
      card.unitPriceMinor,
    );
    const closingValues = allocatedValueByHolder(
      statement.closingShares.filter((share) => share.inventoryItemId === card.id),
      card.unitPriceMinor,
    );
    const holders = rows
      .map((row): InventoryTurnoverHolderDto => {
        const key = holderKey(row.holder.locationId, row.holder.personId);
        const label = names.get(key);
        return {
          locationId: row.holder.locationId,
          locationName: label?.locationName ?? '—',
          personId: row.holder.personId,
          personName: label?.personName ?? null,
          openingMilli: row.openingMilli,
          receivedMilli: row.receivedMilli,
          issuedMilli: row.issuedMilli,
          closingMilli: row.closingMilli,
          openingValueMinor:
            row.openingMilli < 0
              ? null
              : row.openingMilli === 0
                ? 0
                : (openingValues.get(key) ?? 0),
          receivedValueMinor: lineTotal(card.unitPriceMinor, row.receivedMilli),
          issuedValueMinor: lineTotal(card.unitPriceMinor, row.issuedMilli),
          closingValueMinor:
            row.closingMilli < 0
              ? null
              : row.closingMilli === 0
                ? 0
                : (closingValues.get(key) ?? 0),
          hasContradiction: row.openingMilli < 0 || row.closingMilli < 0,
        };
      })
      .sort(
        (left, right) =>
          left.locationName.localeCompare(right.locationName) ||
          (left.personName ?? '').localeCompare(right.personName ?? ''),
      );
    return {
      inventoryItemId: card.id,
      inventoryNumber: card.inventoryNumber,
      name: card.name,
      unit: card.unit,
      unitPriceMinor: card.unitPriceMinor,
      figures: sumFigures(holders),
      hasContradiction: holders.some((holder) => holder.hasContradiction),
      holders,
    };
  }

  /** Place and person names of every holder the statement mentions, by holder key. */
  private holderNames(rows: readonly HolderTurnover[]): Map<string, HolderNames> {
    const locationIds = [...new Set(rows.map((row) => row.holder.locationId))];
    const personIds = [
      ...new Set(
        rows.flatMap((row) => (row.holder.personId === null ? [] : [row.holder.personId])),
      ),
    ];
    const nameById = (table: 'locations' | 'responsible_people', ids: readonly string[]) =>
      new Map(
        (
          this.sqlite
            .prepare(`SELECT id, name FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`)
            .all(JSON.stringify(ids)) as { id: string; name: string }[]
        ).map((row) => [row.id, row.name]),
      );
    const locations = nameById('locations', locationIds);
    const people = nameById('responsible_people', personIds);
    return new Map(
      rows.map((row) => [
        holderKey(row.holder.locationId, row.holder.personId),
        {
          locationName: locations.get(row.holder.locationId) ?? '—',
          personName:
            row.holder.personId === null ? null : (people.get(row.holder.personId) ?? null),
        },
      ]),
    );
  }
}
