import type BetterSqlite3 from 'better-sqlite3';
import type {
  InventoryAsOfReader,
  InventoryAsOfReadFailure,
  InventoryFilters,
  InventoryListQuery,
} from '../../../application/inventory/ports';
import { netBalancesOf, type BalanceSnapshot } from '../../../domain/operations/balance-stages';
import { err, ok, type Result } from '../../../domain/result';
import type {
  InventoryAsOfContradictionDto,
  InventoryAsOfPageDto,
} from '../../../shared/inventory/contract';
import { SqliteOperationJournal } from '../operations/sqlite-operation-journal';
import { readCatalogOrFailure } from '../read-or-storage-failure';
import {
  defaultSystem,
  SqliteInventoryReader,
  type CatalogSystem,
} from './sqlite-inventory-reader';

/** What one read sees: the reader over the date's snapshot and the shares that netted negative. */
type DateSnapshot = {
  readonly reader: SqliteInventoryReader;
  readonly negativeShares: readonly BalanceSnapshot[];
};

/**
 * SQLite `InventoryAsOfReader`. Every call nets the posted journal up to the date, writes the
 * positive shares into the connection's temporary table `balances_as_of`, reads through a
 * `SqliteInventoryReader` pointed at it and drops the table before returning, whether the read
 * succeeds or throws. The live `balances` table is never read or written.
 */
export class SqliteInventoryAsOfReader implements InventoryAsOfReader {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
  ) {}

  public search(query: InventoryListQuery, asOf: string) {
    return this.readAsOf(asOf, ({ reader, negativeShares }) => {
      const page = reader.search(query);
      if (!page.ok) return page;
      const contradictions = this.contradictionsOf(negativeShares, query);
      const result: InventoryAsOfPageDto = { ...page.value, contradictions };
      return ok(result);
    });
  }

  public listForExport(filters: InventoryFilters, asOf: string) {
    return this.readAsOf(asOf, ({ reader }) => reader.listForExport(filters));
  }

  public contradictions(filters: Pick<InventoryFilters, 'locationId' | 'personId'>, asOf: string) {
    return this.readAsOf(asOf, ({ negativeShares }) =>
      ok(this.contradictionsOf(negativeShares, filters)),
    );
  }

  public filterOptions(filters: InventoryFilters, asOf: string) {
    return this.readAsOf(asOf, ({ reader }) => reader.filterOptions(filters));
  }

  private readAsOf<Value>(
    asOf: string,
    read: (snapshot: DateSnapshot) => Result<Value, InventoryAsOfReadFailure>,
  ): Result<Value, InventoryAsOfReadFailure> {
    try {
      const snapshot = readCatalogOrFailure({
        sqlite: this.sqlite,
        read: () => this.materialize(asOf),
      });
      if (!snapshot.ok) return snapshot;
      if (!snapshot.value.ok) return snapshot.value;
      return read(snapshot.value.value);
    } finally {
      this.sqlite.exec('DROP TABLE IF EXISTS temp.balances_as_of');
    }
  }

  private materialize(asOf: string): Result<DateSnapshot, InventoryAsOfReadFailure> {
    const journal = new SqliteOperationJournal({
      createId: () => {
        throw new Error('An as-of read cannot create ids');
      },
    });
    const netted = netBalancesOf(journal.readPostedUpTo(this.sqlite, asOf));
    if (!netted.ok) return err(netted.error);
    this.sqlite.exec('DROP TABLE IF EXISTS temp.balances_as_of');
    this.sqlite.exec(`
      CREATE TEMP TABLE balances_as_of (
        inventory_item_id TEXT NOT NULL,
        location_id TEXT NOT NULL,
        responsible_person_id TEXT,
        served_since TEXT,
        quantity_milli INTEGER NOT NULL
      )
    `);
    const insert = this.sqlite.prepare(
      `INSERT INTO balances_as_of
         (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const share of netted.value) {
      if (share.quantityMilli > 0) {
        insert.run(
          share.inventoryItemId,
          share.holder.locationId,
          share.holder.personId,
          share.servedSince,
          share.quantityMilli,
        );
      }
    }
    return ok({
      reader: new SqliteInventoryReader(
        this.sqlite,
        { ...this.system, today: () => asOf },
        'balances_as_of',
      ),
      negativeShares: netted.value.filter((share) => share.quantityMilli < 0),
    });
  }

  private contradictionsOf(
    negativeShares: readonly BalanceSnapshot[],
    holder: Pick<InventoryFilters, 'locationId' | 'personId'>,
  ): InventoryAsOfContradictionDto[] {
    const describe = this.sqlite.prepare(
      `SELECT inventory_items.nomenclature_number AS nomenclatureNumber,
              inventory_items.inventory_number AS inventoryNumber,
              inventory_items.name AS name,
              locations.name AS locationName,
              (SELECT responsible_people.name FROM responsible_people
                WHERE responsible_people.id = ?) AS personName
       FROM inventory_items, locations
       WHERE inventory_items.id = ? AND locations.id = ?`,
    );
    return negativeShares
      .filter(
        (share) =>
          (!holder.locationId || share.holder.locationId === holder.locationId) &&
          (holder.personId === undefined ||
            (holder.personId === null
              ? share.holder.personId === null
              : share.holder.personId === holder.personId)),
      )
      .map((share) => {
        const names = describe.get(
          share.holder.personId,
          share.inventoryItemId,
          share.holder.locationId,
        ) as Pick<
          InventoryAsOfContradictionDto,
          'nomenclatureNumber' | 'inventoryNumber' | 'name' | 'locationName' | 'personName'
        >;
        return {
          inventoryItemId: share.inventoryItemId,
          ...names,
          servedSince: share.servedSince,
          quantityMilli: share.quantityMilli,
        };
      })
      .sort(
        (left, right) =>
          left.nomenclatureNumber.localeCompare(right.nomenclatureNumber) ||
          left.locationName.localeCompare(right.locationName) ||
          (left.personName ?? '').localeCompare(right.personName ?? '') ||
          (left.servedSince ?? '').localeCompare(right.servedSince ?? ''),
      );
  }
}
