import type { PageDto } from '../../../shared/page';

import { readOrStorageFailure } from '../read-or-storage-failure';
import { replayPostedOperations } from '../../../domain/operations/balance-stages';
import { ok } from '../../../domain/result';
import { SqliteOperationJournal } from './sqlite-operation-journal';
import { SqliteBalanceProjection } from './sqlite-balance-projection';
import type BetterSqlite3 from 'better-sqlite3';

import type {
  AvailableBalanceQuery,
  OperationJournalQuery,
  OperationReader,
  SourcePeopleQuery,
} from '../../../application/operations/ports';
import type {
  AvailableBalanceDto,
  OperationCardDto,
  OperationCardLineDto,
  OperationQuantityImpactDto,
  OperationJournalRowDto,
} from '../../../shared/operations/contract';
import { readTagsByRecord, readTagsForRecord } from '../record-tags/sqlite-record-tag-reader';

function quantityImpact(
  currentMilli: number,
  changeMilli: number,
  state: OperationCardDto['state'],
  historicalBeforeMilli: number | null,
): OperationQuantityImpactDto {
  if (state === 'POSTED') {
    if (historicalBeforeMilli === null) {
      throw new Error('Posted operation side has no historical balance');
    }
    return {
      beforeMilli: historicalBeforeMilli,
      changeMilli,
      afterMilli: historicalBeforeMilli + changeMilli,
    };
  }
  return {
    beforeMilli: currentMilli,
    changeMilli,
    afterMilli: currentMilli + changeMilli,
  };
}

const journalSelect = `
  SELECT
    operations.id,
    operations.operation_type_id AS operationTypeId,
    operation_types.name AS operationTypeName,
    operation_types.primitive,
    operations.state,
    operations.operation_date AS operationDate,
    operations.document_id AS documentId,
    documents.number AS documentNumber,
    documents.document_type_id AS documentTypeId,
    document_types.name AS documentTypeName,
    source_location.name AS sourceLocationName,
    source_person.name AS sourcePersonName,
    destination_location.name AS destinationLocationName,
    destination_person.name AS destinationPersonName,
    operations.edited_at AS editedAt,
    (SELECT COUNT(*) FROM operation_lines WHERE operation_lines.operation_id = operations.id) AS lineCount
  FROM operations
  JOIN operation_types ON operation_types.id = operations.operation_type_id
  LEFT JOIN documents ON documents.id = operations.document_id
  LEFT JOIN document_types ON document_types.id = documents.document_type_id
  LEFT JOIN locations AS source_location ON source_location.id = operations.source_location_id
  LEFT JOIN responsible_people AS source_person ON source_person.id = operations.source_person_id
  LEFT JOIN locations AS destination_location ON destination_location.id = operations.destination_location_id
  LEFT JOIN responsible_people AS destination_person ON destination_person.id = operations.destination_person_id
`;

/** Read-only: no INSERT, UPDATE or transaction in this file. */
export class SqliteOperationReader implements OperationReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async list(query: OperationJournalQuery) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: (): PageDto<OperationJournalRowDto> => {
        const parameters: unknown[] = [];
        const clauses: string[] = [];
        if (query.state === 'DRAFT' || query.state === 'POSTED') {
          clauses.push('operations.state = ?');
          parameters.push(query.state);
        }
        if (query.operationTypeId) {
          clauses.push('operations.operation_type_id = ?');
          parameters.push(query.operationTypeId);
        }
        if (query.dateFrom) {
          clauses.push('operations.operation_date >= ?');
          parameters.push(query.dateFrom);
        }
        if (query.dateTo) {
          clauses.push('operations.operation_date <= ?');
          parameters.push(query.dateTo);
        }
        if (query.editedOnly) {
          clauses.push('operations.edited_at IS NOT NULL');
        }
        const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        const total = this.sqlite
          .prepare(`SELECT COUNT(*) AS count FROM operations ${where}`)
          .get(...parameters) as { count: number };
        const rows = this.sqlite
          .prepare(
            `${journalSelect}
           ${where}
           ORDER BY operations.operation_date DESC, operations.created_at DESC, operations.id
           LIMIT ? OFFSET ?`,
          )
          .all(...parameters, query.limit, query.offset) as Omit<
          OperationJournalRowDto,
          'tags' | 'sourceServedSinceDates'
        >[];
        const tagsByOperation = readTagsByRecord(
          this.sqlite,
          'OPERATION',
          rows.map((row) => row.id),
        );
        const sourceDates = this.sqlite
          .prepare(
            `
        SELECT DISTINCT operation_lines.operation_id AS operationId,
          operation_lines.served_since AS servedSince
        FROM operation_lines
        WHERE operation_lines.operation_id IN (SELECT value FROM json_each(?))
        ORDER BY operationId, servedSince
      `,
          )
          .all(JSON.stringify(rows.map((row) => row.id))) as {
          operationId: string;
          servedSince: string | null;
        }[];
        const datesByOperation = new Map<string, (string | null)[]>();
        for (const share of sourceDates) {
          const dates = datesByOperation.get(share.operationId) ?? [];
          dates.push(share.servedSince);
          datesByOperation.set(share.operationId, dates);
        }
        return {
          items: rows.map((row) => ({
            ...row,
            tags: tagsByOperation.get(row.id) ?? [],
            sourceServedSinceDates: datesByOperation.get(row.id) ?? [],
          })),
          total: total.count,
          limit: query.limit ?? 50,
          offset: query.offset ?? 0,
        };
      },
    });
  }

  public async getCard(operationId: string) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: (): OperationCardDto | null => {
        const header = this.sqlite
          .prepare(
            `${journalSelect}
           WHERE operations.id = ?`,
          )
          .get(operationId) as
          | (Omit<OperationJournalRowDto, 'tags'> & {
              readonly documentTypeId: string | null;
            })
          | undefined;
        if (!header) {
          return null;
        }
        const detail = this.sqlite
          .prepare(
            `SELECT operations.note,
                  operations.source_location_id AS sourceLocationId,
                  operations.source_person_id AS sourcePersonId,
                  operations.destination_location_id AS destinationLocationId,
                  operations.destination_person_id AS destinationPersonId,
                  operations.created_at AS createdAt,
                  operations.updated_at AS updatedAt
           FROM operations
           WHERE operations.id = ?`,
          )
          .get(operationId) as {
          readonly note: string | null;
          readonly sourceLocationId: string | null;
          readonly sourcePersonId: string | null;
          readonly destinationLocationId: string | null;
          readonly destinationPersonId: string | null;
          readonly createdAt: string;
          readonly updatedAt: string;
        };
        return {
          id: header.id,
          operationTypeId: header.operationTypeId,
          operationTypeName: header.operationTypeName,
          primitive: header.primitive,
          state: header.state,
          operationDate: header.operationDate,
          note: detail.note,
          documentId: header.documentId,
          documentNumber: header.documentNumber,
          documentTypeName: header.documentTypeName,
          sourceLocationId: detail.sourceLocationId,
          sourcePersonId: detail.sourcePersonId,
          destinationLocationId: detail.destinationLocationId,
          destinationPersonId: detail.destinationPersonId,
          documentTypeId: header.documentTypeId,
          sourceLocationName: header.sourceLocationName,
          sourcePersonName: header.sourcePersonName,
          destinationLocationName: header.destinationLocationName,
          destinationPersonName: header.destinationPersonName,
          lines: this.readCardLines(operationId, header.state),
          editedAt: header.editedAt,
          createdAt: detail.createdAt,
          updatedAt: detail.updatedAt,
          tags: readTagsForRecord(this.sqlite, 'OPERATION', operationId),
        };
      },
    });
  }

  /** One screen query: the current projection for a draft and a historical fold for a posted operation. */
  private readCardLines(
    operationId: string,
    state: OperationCardDto['state'],
  ): readonly OperationCardLineDto[] {
    const rows = this.sqlite
      .prepare(
        `WITH target_operation AS (
           SELECT id,
                  state,
                  posted_at AS postedAt,
                  source_location_id AS sourceLocationId,
                  source_person_id AS sourcePersonId,
                  destination_location_id AS destinationLocationId,
                  destination_person_id AS destinationPersonId
           FROM operations
           WHERE id = ?
         ),
         target_lines AS (
           SELECT operation_lines.id AS operationLineId,
                  operation_lines.inventory_item_id AS inventoryItemId,
                  inventory_items.nomenclature_number AS nomenclatureNumber,
                  inventory_items.name AS inventoryName,
                  inventory_items.unit,
                  operation_lines.quantity_milli AS quantityMilli,
                  operation_lines.served_since AS sourceServedSince,
                  CASE operation_types.primitive
                    WHEN 'TRANSFER' THEN operation_lines.served_since
                    WHEN 'COMMISSION' THEN operations.operation_date
                  END AS destinationServedSince,
                  operation_lines.created_at AS createdAt
           FROM operation_lines
           JOIN operations ON operations.id = operation_lines.operation_id
           JOIN operation_types ON operation_types.id = operations.operation_type_id
           JOIN inventory_items ON inventory_items.id = operation_lines.inventory_item_id
           WHERE operation_lines.operation_id = ?
         ),
         target_inventory AS (
           SELECT DISTINCT inventoryItemId
           FROM target_lines
         ),
         historical_movements AS (
           SELECT history_lines.inventory_item_id AS inventoryItemId,
                  history_operations.source_location_id AS locationId,
                  history_operations.source_person_id AS personId,
                  history_lines.served_since AS servedSince,
                  -history_lines.quantity_milli AS quantityDeltaMilli
           FROM target_inventory
           JOIN operation_lines AS history_lines
             ON history_lines.inventory_item_id = target_inventory.inventoryItemId
           JOIN operations AS history_operations
             ON history_operations.id = history_lines.operation_id
           CROSS JOIN target_operation
           WHERE target_operation.state = 'POSTED'
             AND history_operations.state = 'POSTED'
             AND history_operations.source_location_id IS NOT NULL
             AND (
               history_operations.posted_at < target_operation.postedAt
               OR (
                 history_operations.posted_at = target_operation.postedAt
                 AND history_operations.id < target_operation.id
               )
             )
           UNION ALL
           SELECT history_lines.inventory_item_id,
                  history_operations.destination_location_id,
                  history_operations.destination_person_id,
                  CASE history_types.primitive
                    WHEN 'TRANSFER' THEN history_lines.served_since
                    WHEN 'COMMISSION' THEN history_operations.operation_date
                  END,
                  history_lines.quantity_milli
           FROM target_inventory
           JOIN operation_lines AS history_lines
             ON history_lines.inventory_item_id = target_inventory.inventoryItemId
           JOIN operations AS history_operations
             ON history_operations.id = history_lines.operation_id
           JOIN operation_types AS history_types
             ON history_types.id = history_operations.operation_type_id
           CROSS JOIN target_operation
           WHERE target_operation.state = 'POSTED'
             AND history_operations.state = 'POSTED'
             AND history_operations.destination_location_id IS NOT NULL
             AND (
               history_operations.posted_at < target_operation.postedAt
               OR (
                 history_operations.posted_at = target_operation.postedAt
                 AND history_operations.id < target_operation.id
               )
             )
         ),
         historical_balances AS (
           SELECT inventoryItemId,
                  locationId,
                  personId,
                  servedSince,
                  SUM(quantityDeltaMilli) AS quantityMilli
           FROM historical_movements
           GROUP BY inventoryItemId, locationId, personId, servedSince
         )
         SELECT target_lines.inventoryItemId,
                target_lines.nomenclatureNumber,
                target_lines.inventoryName,
                target_lines.unit,
                target_lines.quantityMilli,
                target_lines.sourceServedSince AS servedSince,
                CASE
                  WHEN target_operation.sourceLocationId IS NULL THEN NULL
                  ELSE target_lines.sourceServedSince
                END AS sourceServedSince,
                CASE
                  WHEN target_operation.destinationLocationId IS NULL THEN NULL
                  ELSE target_lines.destinationServedSince
                END AS destinationServedSince,
                CASE
                  WHEN target_operation.sourceLocationId IS NULL THEN NULL
                  ELSE COALESCE(source_balance.quantity_milli, 0)
                END AS sourceBalanceMilli,
                CASE
                  WHEN target_operation.destinationLocationId IS NULL THEN NULL
                  ELSE COALESCE(destination_balance.quantity_milli, 0)
                END AS destinationBalanceMilli,
                CASE
                  WHEN target_operation.sourceLocationId IS NULL THEN NULL
                  ELSE COALESCE(source_history.quantityMilli, 0)
                END AS sourceHistoricalBeforeMilli,
                CASE
                  WHEN target_operation.destinationLocationId IS NULL THEN NULL
                  ELSE COALESCE(destination_history.quantityMilli, 0)
                END AS destinationHistoricalBeforeMilli
         FROM target_lines
         CROSS JOIN target_operation
         LEFT JOIN balances AS source_balance
           ON source_balance.inventory_item_id = target_lines.inventoryItemId
          AND source_balance.location_id = target_operation.sourceLocationId
          AND source_balance.responsible_person_id IS target_operation.sourcePersonId
          AND source_balance.served_since IS target_lines.sourceServedSince
         LEFT JOIN balances AS destination_balance
           ON destination_balance.inventory_item_id = target_lines.inventoryItemId
          AND destination_balance.location_id = target_operation.destinationLocationId
          AND destination_balance.responsible_person_id IS target_operation.destinationPersonId
          AND destination_balance.served_since IS target_lines.destinationServedSince
         LEFT JOIN historical_balances AS source_history
           ON source_history.inventoryItemId = target_lines.inventoryItemId
          AND source_history.locationId = target_operation.sourceLocationId
          AND source_history.personId IS target_operation.sourcePersonId
          AND source_history.servedSince IS target_lines.sourceServedSince
         LEFT JOIN historical_balances AS destination_history
           ON destination_history.inventoryItemId = target_lines.inventoryItemId
          AND destination_history.locationId = target_operation.destinationLocationId
          AND destination_history.personId IS target_operation.destinationPersonId
          AND destination_history.servedSince IS target_lines.destinationServedSince
         ORDER BY target_lines.createdAt, target_lines.operationLineId`,
      )
      .all(operationId, operationId) as {
      readonly inventoryItemId: string;
      readonly nomenclatureNumber: string;
      readonly inventoryName: string;
      readonly unit: string;
      readonly quantityMilli: number;
      readonly servedSince: string | null;
      readonly sourceServedSince: string | null;
      readonly destinationServedSince: string | null;
      readonly sourceBalanceMilli: number | null;
      readonly destinationBalanceMilli: number | null;
      readonly sourceHistoricalBeforeMilli: number | null;
      readonly destinationHistoricalBeforeMilli: number | null;
    }[];

    return rows.map(
      ({ sourceHistoricalBeforeMilli, destinationHistoricalBeforeMilli, ...row }) => ({
        ...row,
        sourceQuantityImpact:
          row.sourceBalanceMilli === null
            ? null
            : quantityImpact(
                row.sourceBalanceMilli,
                -row.quantityMilli,
                state,
                sourceHistoricalBeforeMilli,
              ),
        destinationQuantityImpact:
          row.destinationBalanceMilli === null
            ? null
            : quantityImpact(
                row.destinationBalanceMilli,
                row.quantityMilli,
                state,
                destinationHistoricalBeforeMilli,
              ),
      }),
    );
  }

  public async sourcePeople(query: SourcePeopleQuery) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const rows = this.sqlite
          .prepare(
            `SELECT responsible_person_id AS personId
           FROM balances
           WHERE location_id = ?
             AND responsible_person_id IS NOT NULL
           GROUP BY responsible_person_id
           HAVING SUM(quantity_milli) > 0
           ORDER BY responsible_person_id`,
          )
          .all(query.locationId) as { personId: string }[];
        return rows.map((row) => row.personId);
      },
    });
  }

  public async availableBalances(query: AvailableBalanceQuery) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const placeholders = query.inventoryItemIds.map(() => '?').join(', ');
        const rows = this.sqlite
          .prepare(
            `SELECT balances.inventory_item_id AS inventoryItemId,
                  balances.served_since AS servedSince,
                  balances.quantity_milli AS quantityMilli
           FROM balances
           JOIN inventory_items ON inventory_items.id = balances.inventory_item_id
           WHERE balances.location_id = ?
             AND balances.responsible_person_id IS ?
             AND balances.inventory_item_id IN (${placeholders})
             AND balances.quantity_milli > 0
           ORDER BY inventory_items.nomenclature_number,
                    balances.inventory_item_id,
                    balances.served_since IS NOT NULL,
                    balances.served_since`,
          )
          .all(
            query.locationId,
            query.personId,
            ...query.inventoryItemIds,
          ) as AvailableBalanceDto[];
        return rows;
      },
    });
  }
  /** Reads projection health; an unreplayable journal is a typed accounting failure. */
  public async checkBalances() {
    const read = readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const operations = new SqliteOperationJournal({
          createId: () => {
            throw new Error('Balance check cannot create ids');
          },
        }).readPostedChronologically(this.sqlite);
        const replayed = replayPostedOperations(operations);
        if (!replayed.ok) return replayed;
        return ok({
          wasConsistent: new SqliteBalanceProjection().matches(this.sqlite, replayed.value),
          operationCount: operations.length,
          balanceCount: replayed.value.length,
        });
      },
    });
    return read.ok ? read.value : read;
  }
}
