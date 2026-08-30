import type BetterSqlite3 from 'better-sqlite3';
import { CatalogQueryError, type Page } from '../../application/ports/catalog-repositories';
import type {
  AvailableBalanceDto,
  AvailableBalanceQuery,
  OperationCardDto,
  OperationCardLineDto,
  OperationQuantityImpactDto,
  OperationJournalQuery,
  OperationJournalRowDto,
  OperationQueryRepository,
} from '../../application/ports/operation-queries';

function quantityImpact(
  currentMilli: number,
  changeMilli: number,
  state: OperationCardDto['state'],
): OperationQuantityImpactDto {
  if (state === 'POSTED') {
    return {
      beforeMilli: currentMilli - changeMilli,
      changeMilli,
      afterMilli: currentMilli,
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

/** Лише читання: жодного INSERT, UPDATE чи транзакції в цьому файлі. */
export class SqliteOperationQueries implements OperationQueryRepository {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async list(
    query: OperationJournalQuery,
  ): Promise<Page<OperationJournalRowDto>> {
    try {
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
        .all(...parameters, query.limit, query.offset) as OperationJournalRowDto[];
      return {
        items: rows,
        total: total.count,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати журнал операцій',
      );
    }
  }

  public async getCard(operationId: string): Promise<OperationCardDto | null> {
    try {
      const header = this.sqlite
        .prepare(
          `${journalSelect}
           WHERE operations.id = ?`,
        )
        .get(operationId) as (OperationJournalRowDto & { readonly documentTypeId: string | null }) | undefined;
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
        lines: this.readCardLines(operationId, detail, header.state),
        editedAt: header.editedAt,
        createdAt: detail.createdAt,
        updatedAt: detail.updatedAt,
      };
    } catch (error) {
      if (error instanceof CatalogQueryError) {
        throw error;
      }
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати картку операції',
      );
    }
  }

  /**
   * Поточний залишок за комбінацією «номер + місце + особа» — те саме, що
   * бачить проєкція. `COALESCE` дає нуль там, де рядка залишку немає: нуль і
   * «немає рядка» — це той самий стан обліку.
   */
  private readCardLines(
    operationId: string,
    holders: {
      readonly sourceLocationId: string | null;
      readonly sourcePersonId: string | null;
      readonly destinationLocationId: string | null;
      readonly destinationPersonId: string | null;
    },
    state: OperationCardDto['state'],
  ): readonly OperationCardLineDto[] {
    const rows = this.sqlite
      .prepare(
        `SELECT operation_lines.inventory_item_id AS inventoryItemId,
                inventory_items.inventory_number AS inventoryNumber,
                inventory_items.name AS inventoryName,
                inventory_items.unit,
                operation_lines.quantity_milli AS quantityMilli
         FROM operation_lines
         JOIN inventory_items ON inventory_items.id = operation_lines.inventory_item_id
         WHERE operation_lines.operation_id = ?
         ORDER BY operation_lines.created_at, operation_lines.id`,
      )
      .all(operationId) as {
        readonly inventoryItemId: string;
        readonly inventoryNumber: string;
        readonly inventoryName: string;
        readonly unit: string;
        readonly quantityMilli: number;
      }[];

    return rows.map((row) => {
      const sourceBalanceMilli = this.readBalance(
        row.inventoryItemId,
        holders.sourceLocationId,
        holders.sourcePersonId,
      );
      const destinationBalanceMilli = this.readBalance(
        row.inventoryItemId,
        holders.destinationLocationId,
        holders.destinationPersonId,
      );
      return {
        ...row,
        sourceBalanceMilli,
        destinationBalanceMilli,
        sourceQuantityImpact:
          sourceBalanceMilli === null
            ? null
            : quantityImpact(sourceBalanceMilli, -row.quantityMilli, state),
        destinationQuantityImpact:
          destinationBalanceMilli === null
            ? null
            : quantityImpact(destinationBalanceMilli, row.quantityMilli, state),
      };
    });
  }

  public async availableBalances(
    query: AvailableBalanceQuery,
  ): Promise<readonly AvailableBalanceDto[]> {
    try {
      const placeholders = query.inventoryItemIds
        .map(() => '?')
        .join(', ');
      const rows = this.sqlite
        .prepare(
          `SELECT inventory_item_id AS inventoryItemId,
                  COALESCE(SUM(quantity_milli), 0) AS quantityMilli
           FROM balances
           WHERE location_id = ?
             AND responsible_person_id IS ?
             AND inventory_item_id IN (${placeholders})
           GROUP BY inventory_item_id`,
        )
        .all(
          query.locationId,
          query.personId,
          ...query.inventoryItemIds,
        ) as AvailableBalanceDto[];
      return rows;
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати доступні залишки',
      );
    }
  }

  private readBalance(
    inventoryItemId: string,
    locationId: string | null,
    personId: string | null,
  ): number | null {
    if (locationId === null) {
      return null;
    }
    const row = this.sqlite
      .prepare(
        `SELECT COALESCE(SUM(quantity_milli), 0) AS quantityMilli
         FROM balances
         WHERE inventory_item_id = ?
           AND location_id = ?
           AND responsible_person_id IS ?`,
      )
      .get(inventoryItemId, locationId, personId) as { quantityMilli: number };
    return row.quantityMilli;
  }
}
