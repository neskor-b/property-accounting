import type BetterSqlite3 from 'better-sqlite3';
import { CatalogQueryError, type Page } from '../../application/ports/catalog-repositories';
import type {
  OperationCardDto,
  OperationJournalQuery,
  OperationJournalRowDto,
  OperationQueryRepository,
} from '../../application/ports/operation-queries';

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
    void operationId;
    throw new Error('not implemented');
  }
}
