import type BetterSqlite3 from 'better-sqlite3';
import type { BalanceProjection } from '../../../application/operations/ports';
import type { BalanceKey, BalanceSnapshot } from '../../../domain/operations/balance-stages';

type Database = BetterSqlite3.Database;

/**
 * SQLite `BalanceProjection`: the only writer of `balances`. Rebuild comparison goes through a
 * temporary table that is dropped before the method returns, whether it succeeds or throws.
 */
export class SqliteBalanceProjection implements BalanceProjection<Database> {
  public read(transaction: Database, keys: readonly BalanceKey[]): BalanceSnapshot[] {
    const readBalance = transaction.prepare(
      `SELECT quantity_milli AS quantityMilli
       FROM balances
       WHERE inventory_item_id = ?
         AND location_id = ?
         AND responsible_person_id IS ?
         AND served_since IS ?`,
    );

    return keys.map((key) => {
      const row = readBalance.get(
        key.inventoryItemId,
        key.holder.locationId,
        key.holder.personId,
        key.servedSince,
      ) as { quantityMilli: number } | undefined;
      return { ...key, quantityMilli: row?.quantityMilli ?? 0 };
    });
  }

  public latestUpdatedAt(transaction: Database, keys: readonly BalanceKey[]): string | null {
    const readTimestamp = transaction.prepare(
      `SELECT updated_at AS updatedAt
       FROM balances
       WHERE inventory_item_id = ?
         AND location_id = ?
         AND responsible_person_id IS ?
         AND served_since IS ?`,
    );
    let latest: string | null = null;

    for (const key of keys) {
      const row = readTimestamp.get(
        key.inventoryItemId,
        key.holder.locationId,
        key.holder.personId,
        key.servedSince,
      ) as { updatedAt: string } | undefined;
      if (row && (latest === null || row.updatedAt > latest)) {
        latest = row.updatedAt;
      }
    }

    return latest;
  }

  public write(
    transaction: Database,
    input: { readonly balances: readonly BalanceSnapshot[]; readonly at: string },
  ): void {
    const { balances, at: timestamp } = input;
    const updateBalance = transaction.prepare(
      `UPDATE balances
       SET quantity_milli = ?, updated_at = ?
       WHERE inventory_item_id = ?
         AND location_id = ?
         AND responsible_person_id IS ?
         AND served_since IS ?`,
    );
    const insertBalance = transaction.prepare(
      `INSERT INTO balances (
        inventory_item_id,
        location_id,
        responsible_person_id,
        served_since,
        quantity_milli,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
    );

    for (const balance of balances) {
      const updated = updateBalance.run(
        balance.quantityMilli,
        timestamp,
        balance.inventoryItemId,
        balance.holder.locationId,
        balance.holder.personId,
        balance.servedSince,
      );
      if (updated.changes === 0) {
        insertBalance.run(
          balance.inventoryItemId,
          balance.holder.locationId,
          balance.holder.personId,
          balance.servedSince,
          balance.quantityMilli,
          timestamp,
        );
      }
    }
  }

  public writeReplayed(
    transaction: Database,
    input: {
      readonly keys: readonly BalanceKey[];
      readonly balances: readonly BalanceSnapshot[];
      readonly at: string;
    },
  ): void {
    const { keys, balances, at: timestamp } = input;
    const remove = transaction.prepare(`DELETE FROM balances
      WHERE inventory_item_id = ? AND location_id = ?
        AND responsible_person_id IS ? AND served_since IS ?`);
    for (const key of keys) {
      remove.run(key.inventoryItemId, key.holder.locationId, key.holder.personId, key.servedSince);
    }
    this.write(transaction, {
      balances: balances.filter((balance) =>
        keys.some(
          (key) =>
            key.inventoryItemId === balance.inventoryItemId &&
            key.holder.locationId === balance.holder.locationId &&
            key.holder.personId === balance.holder.personId &&
            key.servedSince === balance.servedSince,
        ),
      ),
      at: timestamp,
    });
  }

  public replaceFromRebuild(
    transaction: Database,
    input: { readonly balances: readonly BalanceSnapshot[]; readonly at: string },
  ): boolean {
    const { balances, at: timestamp } = input;
    this.createTemporaryRebuildTable(transaction);
    try {
      this.insertTemporaryBalances(transaction, balances);
      const wasConsistent = this.temporaryBalancesMatchCurrent(transaction);
      transaction.exec('DELETE FROM balances');
      transaction
        .prepare(
          `INSERT INTO balances (
            inventory_item_id,
            location_id,
            responsible_person_id,
            served_since,
            quantity_milli,
            updated_at
          )
          SELECT
            inventory_item_id,
            location_id,
            responsible_person_id,
            served_since,
            quantity_milli,
            ?
          FROM temp.rebuilt_balances
          ORDER BY
            inventory_item_id,
            location_id,
            responsible_person_id,
            served_since`,
        )
        .run(timestamp);
      return wasConsistent;
    } finally {
      transaction.exec('DROP TABLE IF EXISTS temp.rebuilt_balances');
    }
  }

  public matches(transaction: Database, balances: readonly BalanceSnapshot[]): boolean {
    this.createTemporaryRebuildTable(transaction);
    try {
      this.insertTemporaryBalances(transaction, balances);
      return this.temporaryBalancesMatchCurrent(transaction);
    } finally {
      transaction.exec('DROP TABLE IF EXISTS temp.rebuilt_balances');
    }
  }

  private createTemporaryRebuildTable(transaction: Database): void {
    transaction.exec(`
      DROP TABLE IF EXISTS temp.rebuilt_balances;
      CREATE TEMP TABLE rebuilt_balances (
        inventory_item_id TEXT NOT NULL,
        location_id TEXT NOT NULL,
        responsible_person_id TEXT,
        served_since TEXT,
        quantity_milli INTEGER NOT NULL
      );
    `);
  }

  private insertTemporaryBalances(
    transaction: Database,
    balances: readonly BalanceSnapshot[],
  ): void {
    const insertBalance = transaction.prepare(
      `INSERT INTO temp.rebuilt_balances (
        inventory_item_id,
        location_id,
        responsible_person_id,
        served_since,
        quantity_milli
      ) VALUES (?, ?, ?, ?, ?)`,
    );
    for (const balance of balances) {
      insertBalance.run(
        balance.inventoryItemId,
        balance.holder.locationId,
        balance.holder.personId,
        balance.servedSince,
        balance.quantityMilli,
      );
    }
  }

  private temporaryBalancesMatchCurrent(transaction: Database): boolean {
    const difference = transaction
      .prepare(
        `SELECT 1
         FROM (
           SELECT
             inventory_item_id,
             location_id,
             responsible_person_id,
             served_since,
             quantity_milli
           FROM balances
           EXCEPT
           SELECT
             inventory_item_id,
             location_id,
             responsible_person_id,
             served_since,
             quantity_milli
           FROM temp.rebuilt_balances
         )
         UNION ALL
         SELECT 1
         FROM (
           SELECT
             inventory_item_id,
             location_id,
             responsible_person_id,
             served_since,
             quantity_milli
           FROM temp.rebuilt_balances
           EXCEPT
           SELECT
             inventory_item_id,
             location_id,
             responsible_person_id,
             served_since,
             quantity_milli
           FROM balances
         )
         LIMIT 1`,
      )
      .get();
    return difference === undefined;
  }
}
