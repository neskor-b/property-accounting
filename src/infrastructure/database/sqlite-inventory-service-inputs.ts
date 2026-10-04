import type BetterSqlite3 from 'better-sqlite3';
import type { ServiceMovement, ServiceOverride } from '../../domain/inventory-service-term';

type MovementRow = ServiceMovement & { readonly inventoryId: string };

type OverrideRow = ServiceOverride & { readonly inventoryId: string };

/**
 * Posted changes of each card's total balance, one row per operation. A transfer nets to zero
 * across its lines of the same card, so it never interrupts a service period.
 */
export function readServiceMovements(
  database: BetterSqlite3.Database,
  inventoryIds: readonly string[],
): Map<string, ServiceMovement[]> {
  const rows = database
    .prepare(
      `SELECT
         operation_lines.inventory_item_id AS inventoryId,
         operations.id AS operationId,
         operations.operation_date AS operationDate,
         operations.posted_at AS postedAt,
         SUM(CASE operation_types.primitive
               WHEN 'INCOMING' THEN operation_lines.quantity_milli
               WHEN 'OUTGOING' THEN -operation_lines.quantity_milli
               ELSE 0
             END) AS deltaMilli
       FROM operation_lines
       JOIN operations ON operations.id = operation_lines.operation_id
       JOIN operation_types ON operation_types.id = operations.operation_type_id
       WHERE operations.state = 'POSTED'
         AND operation_lines.inventory_item_id IN (SELECT value FROM json_each(?))
       GROUP BY operation_lines.inventory_item_id, operations.id`,
    )
    .all(JSON.stringify(inventoryIds)) as MovementRow[];
  const movementsByInventory = new Map<string, ServiceMovement[]>();
  for (const { inventoryId, ...movement } of rows) {
    movementsByInventory.set(inventoryId, [...(movementsByInventory.get(inventoryId) ?? []), movement]);
  }
  return movementsByInventory;
}

export function readServiceOverrides(
  database: BetterSqlite3.Database,
  inventoryIds: readonly string[],
): Map<string, ServiceOverride> {
  const rows = database
    .prepare(
      `SELECT
         inventory_item_id AS inventoryId,
         period_start_date AS periodStart,
         served_since_date AS servedSince
       FROM inventory_item_service_overrides
       WHERE inventory_item_id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(inventoryIds)) as OverrideRow[];
  return new Map(
    rows.map(({ inventoryId, periodStart, servedSince }) => [inventoryId, { periodStart, servedSince }]),
  );
}
