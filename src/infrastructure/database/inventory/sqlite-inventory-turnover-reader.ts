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
import { ok, type Result } from '../../../domain/result';
import type {
  InventoryFilterOptionDto,
  InventoryFilterOptionsDto,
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

/** The two card-level reference dimensions `cardCountsByAttribute` groups, and the two holder
 * dimensions grouped from the statement's own rows — the five fields `filterOptions` answers. */
type TurnoverReferenceDimension = 'BOOK' | 'CATEGORY' | 'SOURCE';
type TurnoverHolderDimension = 'LOCATION' | 'PERSON';

/** A card-level filter dropped for its own dimension before `cardsMatching` runs — the turnover
 * equivalent of `dropOwnFilter` in `sqlite-inventory-reader.ts`, scoped to the fields this reader
 * passes to `cardsMatching` (location and person are not card-level, so they are never dropped
 * here). */
const dropOwnCardFilter: Record<
  TurnoverReferenceDimension,
  (filters: InventoryTurnoverFilters) => InventoryTurnoverFilters
> = {
  BOOK: (filters) => ({ ...filters, bookId: undefined, sheet: undefined }),
  CATEGORY: (filters) => ({ ...filters, categoryId: undefined }),
  SOURCE: (filters) => ({ ...filters, sourceId: undefined }),
};

/** Whether a statement's holder row belongs to the selection a location/person filter names — the
 * one predicate `itemOf` and `filterOptions` both apply, so counting a field's options and
 * building the statement never disagree on what a holder filter means. */
function holderRowMatches(
  row: HolderTurnover,
  filters: Pick<InventoryTurnoverFilters, 'locationId' | 'personId'>,
): boolean {
  return (
    (!filters.locationId || row.holder.locationId === filters.locationId) &&
    (filters.personId === undefined ||
      (filters.personId === null
        ? row.holder.personId === null
        : row.holder.personId === filters.personId))
  );
}

/** The statement's holder rows grouped by card once, so neither `itemOf` nor `filterOptions`
 * filters the whole array again for every card. */
function groupHoldersByItem(
  rows: readonly HolderTurnover[],
): Map<string, readonly HolderTurnover[]> {
  const byItem = new Map<string, HolderTurnover[]>();
  for (const row of rows) {
    const existing = byItem.get(row.inventoryItemId);
    if (existing) {
      existing.push(row);
    } else {
      byItem.set(row.inventoryItemId, [row]);
    }
  }
  return byItem;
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

  /**
   * How many cards each occurring value of book, category, source, location or person would
   * leave in this same period's result, that field's own filter excluded — `filterOptions`'
   * turnover equivalent. `turnoverOf` runs once and every dimension counts over its holder rows;
   * `referenceId === null` never reaches the response, since the turnover screen has no "not
   * named" option for any of the five fields.
   */
  public filterOptions(input: {
    readonly filters: InventoryTurnoverFilters;
    readonly period: InventoryTurnoverPeriod;
  }): Result<InventoryFilterOptionsDto, InventoryAsOfReadFailure> {
    const read = readCatalogOrFailure({
      sqlite: this.sqlite,
      read: () => this.buildFilterOptions(input.filters, input.period),
    });
    if (!read.ok) return read;
    return read.value;
  }

  /** The period's turnover, built once for `build` and `buildFilterOptions` alike — a statement's
   * journal read never runs twice for one call. */
  private readTurnover(
    period: InventoryTurnoverPeriod,
  ): Result<TurnoverStatement, InventoryAsOfReadFailure> {
    const journal = new SqliteOperationJournal({
      createId: () => {
        throw new Error('A turnover read cannot create ids');
      },
    });
    return turnoverOf({
      operations: journal.readPostedUpTo(this.sqlite, period.to),
      periodStart: period.from,
      periodEnd: period.to,
    });
  }

  private build(
    filters: InventoryTurnoverFilters,
    period: InventoryTurnoverPeriod,
  ): Result<InventoryTurnoverDto, InventoryAsOfReadFailure> {
    const turnover = this.readTurnover(period);
    if (!turnover.ok) return turnover;

    const cards = new SqliteInventoryReader(this.sqlite).cardsMatching(filters);
    const holdersByItem = groupHoldersByItem(turnover.value.holders);
    const names = this.holderNames(turnover.value.holders);
    const items: InventoryTurnoverItemDto[] = [];
    for (const card of cards) {
      const item = this.itemOf(
        card,
        turnover.value,
        holdersByItem.get(card.id) ?? [],
        filters,
        names,
      );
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

  private buildFilterOptions(
    filters: InventoryTurnoverFilters,
    period: InventoryTurnoverPeriod,
  ): Result<InventoryFilterOptionsDto, InventoryAsOfReadFailure> {
    const turnover = this.readTurnover(period);
    if (!turnover.ok) return turnover;

    const holdersByItem = groupHoldersByItem(turnover.value.holders);
    const cardReader = new SqliteInventoryReader(this.sqlite);
    return ok({
      BOOK: this.referenceCounts('BOOK', filters, holdersByItem, cardReader),
      CATEGORY: this.referenceCounts('CATEGORY', filters, holdersByItem, cardReader),
      SOURCE: this.referenceCounts('SOURCE', filters, holdersByItem, cardReader),
      LOCATION: this.holderCounts('LOCATION', filters, holdersByItem, cardReader),
      PERSON: this.holderCounts('PERSON', filters, holdersByItem, cardReader),
    });
  }

  /** BOOK/CATEGORY/SOURCE: the cards `cardsMatching` selects without this dimension's own filter,
   * kept to the ones with at least one holder row the full (location and person) filters admit —
   * book/category/source never change which holder rows exist — then grouped by
   * `cardCountsByAttribute`, the same count the live list uses. A card with no value for the
   * dimension groups under `referenceId: null`, which is dropped: the turnover screen never offers
   * a missing value. */
  private referenceCounts(
    dimension: TurnoverReferenceDimension,
    filters: InventoryTurnoverFilters,
    holdersByItem: Map<string, readonly HolderTurnover[]>,
    cardReader: SqliteInventoryReader,
  ): readonly InventoryFilterOptionDto[] {
    const candidates = cardReader.cardsMatching(dropOwnCardFilter[dimension](filters));
    const matchingIds = candidates
      .filter((card) =>
        (holdersByItem.get(card.id) ?? []).some((row) => holderRowMatches(row, filters)),
      )
      .map((card) => card.id);
    return cardReader
      .cardCountsByAttribute({ dimension, inventoryItemIds: matchingIds })
      .filter((option) => option.referenceId !== null);
  }

  /** LOCATION/PERSON: the cards `cardsMatching` selects under the full card-level filters (a
   * holder filter never narrows `cardsMatching`'s own selection), grouped by the holder rows that
   * satisfy every holder condition except this dimension's own — the same drop `holderRowMatches`
   * already describes, never a second predicate that happens to agree with it. A row with no
   * person is never grouped under a visible `null` bucket. */
  private holderCounts(
    dimension: TurnoverHolderDimension,
    filters: InventoryTurnoverFilters,
    holdersByItem: Map<string, readonly HolderTurnover[]>,
    cardReader: SqliteInventoryReader,
  ): readonly InventoryFilterOptionDto[] {
    const candidates = cardReader.cardsMatching(filters);
    const narrowed: Pick<InventoryTurnoverFilters, 'locationId' | 'personId'> =
      dimension === 'LOCATION' ? { personId: filters.personId } : { locationId: filters.locationId };
    const cardIdsByReference = new Map<string, Set<string>>();
    for (const card of candidates) {
      for (const row of holdersByItem.get(card.id) ?? []) {
        if (!holderRowMatches(row, narrowed)) continue;
        const referenceId = dimension === 'LOCATION' ? row.holder.locationId : row.holder.personId;
        if (referenceId === null) continue;
        const cardIds = cardIdsByReference.get(referenceId) ?? new Set<string>();
        cardIds.add(card.id);
        cardIdsByReference.set(referenceId, cardIds);
      }
    }
    return [...cardIdsByReference.entries()].map(([referenceId, cardIds]) => ({
      referenceId,
      cardCount: cardIds.size,
    }));
  }

  private itemOf(
    card: InventoryTurnoverCard,
    statement: TurnoverStatement,
    holderRows: readonly HolderTurnover[],
    filters: InventoryTurnoverFilters,
    names: Map<string, HolderNames>,
  ): InventoryTurnoverItemDto | null {
    const rows = holderRows.filter((row) => holderRowMatches(row, filters));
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
      nomenclatureNumber: card.nomenclatureNumber,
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
