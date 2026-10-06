import type BetterSqlite3 from 'better-sqlite3';
import type {
  BalanceKey,
  BalanceSnapshot,
} from '../../application/ports/operation-repository';

export class SqliteBalanceStore {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public read(keys: readonly BalanceKey[]): BalanceSnapshot[] {
    const readBalance = this.sqlite.prepare(
      `SELECT quantity_milli AS quantityMilli
       FROM balances
       WHERE inventory_item_id = ?
         AND location_id = ?
         AND responsible_person_id IS ?
         AND service_operation_id IS ?`,
    );

    return keys.map((key) => {
      const row = readBalance.get(
        key.inventoryItemId,
        key.holder.locationId,
        key.holder.personId,
        key.serviceOperationId,
      ) as { quantityMilli: number } | undefined;
      return { ...key, quantityMilli: row?.quantityMilli ?? 0 };
    });
  }

  public latestUpdatedAt(keys: readonly BalanceKey[]): string | null {
    const readTimestamp = this.sqlite.prepare(
      `SELECT updated_at AS updatedAt
       FROM balances
       WHERE inventory_item_id = ?
         AND location_id = ?
         AND responsible_person_id IS ?
         AND service_operation_id IS ?`,
    );
    let latest: string | null = null;

    for (const key of keys) {
      const row = readTimestamp.get(
        key.inventoryItemId,
        key.holder.locationId,
        key.holder.personId,
        key.serviceOperationId,
      ) as { updatedAt: string } | undefined;
      if (row && (latest === null || row.updatedAt > latest)) {
        latest = row.updatedAt;
      }
    }

    return latest;
  }

  public write(balances: readonly BalanceSnapshot[], timestamp: string): void {
    const updateBalance = this.sqlite.prepare(
      `UPDATE balances
       SET quantity_milli = ?, updated_at = ?
       WHERE inventory_item_id = ?
         AND location_id = ?
         AND responsible_person_id IS ?
         AND service_operation_id IS ?`,
    );
    const insertBalance = this.sqlite.prepare(
      `INSERT INTO balances (
        inventory_item_id,
        location_id,
        responsible_person_id,
        service_operation_id,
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
        balance.serviceOperationId,
      );
      if (updated.changes === 0) {
        insertBalance.run(
          balance.inventoryItemId,
          balance.holder.locationId,
          balance.holder.personId,
          balance.serviceOperationId,
          balance.quantityMilli,
          timestamp,
        );
      }
    }
  }

  /**
   * A launched share cannot outlive the operation that launched it: the
   * reference from `balances` would forbid deleting that operation. Called
   * only once the share has been emptied by reversing the launch.
   */
  public removeLaunchedShares(serviceOperationId: string): void {
    this.sqlite
      .prepare('DELETE FROM balances WHERE service_operation_id = ?')
      .run(serviceOperationId);
  }

  /** Replace only affected keys with their journal projection, including absent keys. */
  public writeReplayed(
    keys: readonly BalanceKey[],
    balances: readonly BalanceSnapshot[],
    timestamp: string,
  ): void {
    const remove = this.sqlite.prepare(`DELETE FROM balances
      WHERE inventory_item_id = ? AND location_id = ?
        AND responsible_person_id IS ? AND service_operation_id IS ?`);
    for (const key of keys) {
      remove.run(
        key.inventoryItemId,
        key.holder.locationId,
        key.holder.personId,
        key.serviceOperationId,
      );
    }
    this.write(
      balances.filter((balance) =>
        keys.some(
          (key) =>
            key.inventoryItemId === balance.inventoryItemId &&
            key.holder.locationId === balance.holder.locationId &&
            key.holder.personId === balance.holder.personId &&
            key.serviceOperationId === balance.serviceOperationId,
        ),
      ),
      timestamp,
    );
  }

  public replaceFromRebuild(
    balances: readonly BalanceSnapshot[],
    timestamp: string,
  ): boolean {
    this.createTemporaryRebuildTable();
    try {
      this.insertTemporaryBalances(balances);
      const wasConsistent = this.temporaryBalancesMatchCurrent();
      this.sqlite.exec('DELETE FROM balances');
      this.sqlite
        .prepare(
          `INSERT INTO balances (
            inventory_item_id,
            location_id,
            responsible_person_id,
            service_operation_id,
            quantity_milli,
            updated_at
          )
          SELECT
            inventory_item_id,
            location_id,
            responsible_person_id,
            service_operation_id,
            quantity_milli,
            ?
          FROM temp.rebuilt_balances
          ORDER BY
            inventory_item_id,
            location_id,
            responsible_person_id,
            service_operation_id`,
        )
        .run(timestamp);
      return wasConsistent;
    } finally {
      this.sqlite.exec('DROP TABLE IF EXISTS temp.rebuilt_balances');
    }
  }

  public matches(balances: readonly BalanceSnapshot[]): boolean {
    this.createTemporaryRebuildTable();
    try {
      this.insertTemporaryBalances(balances);
      return this.temporaryBalancesMatchCurrent();
    } finally {
      this.sqlite.exec('DROP TABLE IF EXISTS temp.rebuilt_balances');
    }
  }

  private createTemporaryRebuildTable(): void {
    this.sqlite.exec(`
      DROP TABLE IF EXISTS temp.rebuilt_balances;
      CREATE TEMP TABLE rebuilt_balances (
        inventory_item_id TEXT NOT NULL,
        location_id TEXT NOT NULL,
        responsible_person_id TEXT,
        service_operation_id TEXT,
        quantity_milli INTEGER NOT NULL
      );
    `);
  }

  private insertTemporaryBalances(balances: readonly BalanceSnapshot[]): void {
    const insertBalance = this.sqlite.prepare(
      `INSERT INTO temp.rebuilt_balances (
        inventory_item_id,
        location_id,
        responsible_person_id,
        service_operation_id,
        quantity_milli
      ) VALUES (?, ?, ?, ?, ?)`,
    );
    for (const balance of balances) {
      insertBalance.run(
        balance.inventoryItemId,
        balance.holder.locationId,
        balance.holder.personId,
        balance.serviceOperationId,
        balance.quantityMilli,
      );
    }
  }

  private temporaryBalancesMatchCurrent(): boolean {
    const difference = this.sqlite
      .prepare(
        `SELECT 1
         FROM (
           SELECT
             inventory_item_id,
             location_id,
             responsible_person_id,
             service_operation_id,
             quantity_milli
           FROM balances
           EXCEPT
           SELECT
             inventory_item_id,
             location_id,
             responsible_person_id,
             service_operation_id,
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
             service_operation_id,
             quantity_milli
           FROM temp.rebuilt_balances
           EXCEPT
           SELECT
             inventory_item_id,
             location_id,
             responsible_person_id,
             service_operation_id,
             quantity_milli
           FROM balances
         )
         LIMIT 1`,
      )
      .get();
    return difference === undefined;
  }
}
