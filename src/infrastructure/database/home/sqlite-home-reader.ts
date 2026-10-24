import { documentAttentionPredicate } from '../documents/document-attention-predicate';
import { aggregateHomeBalances } from './aggregate-home-balances';
import { aggregateHomeRelationships } from './aggregate-home-relationships';
import type { HomeBalanceRow } from './home-balance-row';
import type BetterSqlite3 from 'better-sqlite3';
import { readCatalogOrFailure, readOrStorageFailure } from '../read-or-storage-failure';
import type { Result } from '../../../domain/result';
import type { HomeFailure } from '../../../application/home/failures';
import type { HomeReader } from '../../../application/home/ports';
import type {
  HomeOverviewDto,
  HomeRelationshipsDto,
  HomeRelationshipsRequest,
  HomeRemindersDto,
  HomeRecentOperationDto,
  ConfigurationCountsDto,
  HomeDocumentReminderDto,
  HomeOperationReminderDto,
  HomeReminderGroupDto,
} from '../../../shared/home/contract';

type DocumentReminderRow = HomeDocumentReminderDto & {
  readonly totalCount: number;
};

type OperationReminderRow = HomeOperationReminderDto & {
  readonly totalCount: number;
};

type OperationTypeRow = HomeOverviewDto['quickActions'][number];

function mapDocumentReminder(row: DocumentReminderRow): HomeDocumentReminderDto {
  return {
    documentId: row.documentId,
    documentTypeName: row.documentTypeName,
    number: row.number,
    documentDate: row.documentDate,
    statusName: row.statusName,
  };
}

function mapOperationReminder(row: OperationReminderRow): HomeOperationReminderDto {
  return {
    operationId: row.operationId,
    operationTypeName: row.operationTypeName,
    operationDate: row.operationDate,
    documentId: row.documentId,
    documentNumber: row.documentNumber,
    documentTypeName: row.documentTypeName,
  };
}

/** Reads home summaries and reminders; persistence refusals are values, defects propagate. */
export class SqliteHomeReader implements HomeReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  /** Reads reminder categories without touching balances or journal health. */
  public async getReminders(): Promise<Result<HomeRemindersDto, HomeFailure>> {
    return readOrStorageFailure({ sqlite: this.sqlite, read: () => this.readReminders() });
  }

  /** Reads the latest ten entries with linked document identities in one query. */
  public async getRecentOperations(): Promise<
    Result<readonly HomeRecentOperationDto[], HomeFailure>
  > {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () =>
        this.sqlite
          .prepare(
            `
        SELECT operations.id AS operationId, operation_types.name AS operationTypeName,
          operations.operation_date AS operationDate, operations.created_at AS createdAt,
          operations.state, operations.document_id AS documentId,
          documents.number AS documentNumber, document_types.name AS documentTypeName
        FROM operations
        JOIN operation_types ON operation_types.id = operations.operation_type_id
        LEFT JOIN documents ON documents.id = operations.document_id
        LEFT JOIN document_types ON document_types.id = documents.document_type_id
        ORDER BY operations.created_at DESC, operations.id DESC LIMIT 10
      `,
          )
          .all() as HomeRecentOperationDto[],
    });
  }

  private readReminders(): HomeRemindersDto {
    return {
      unsignedDocuments: this.readDocumentReminders(documentAttentionPredicate('UNSIGNED')),
      signedWithoutPostedOperation: this.readDocumentReminders(
        documentAttentionPredicate('SIGNED_WITHOUT_POSTING'),
      ),
      unfinishedDocuments: this.readDocumentReminders(documentAttentionPredicate('UNFINISHED')),
      draftOperations: this.readOperationReminders(),
    };
  }

  /** Reads current balances independently of reminders and journal health. */
  public async getOverview(): Promise<Result<Omit<HomeOverviewDto, 'setupProgress'>, HomeFailure>> {
    return readCatalogOrFailure({
      sqlite: this.sqlite,
      read: () => {
        const rows = this.readPositiveBalanceRows();
        return { ...aggregateHomeBalances(rows), quickActions: this.readQuickActions() };
      },
    });
  }

  /** Reads one selected relationship pair without composing other home sections. */
  public async getRelationships(
    request: HomeRelationshipsRequest,
  ): Promise<Result<HomeRelationshipsDto, HomeFailure>> {
    return readCatalogOrFailure({
      sqlite: this.sqlite,
      read: () =>
        aggregateHomeRelationships(
          this.readPositiveBalanceRows(),
          request.primaryDimension,
          request.secondaryDimension,
        ),
    });
  }

  private readPositiveBalanceRows(): readonly HomeBalanceRow[] {
    return this.sqlite
      .prepare(
        `
          SELECT balances.inventory_item_id AS inventoryItemId,
            inventory_items.unit_price_minor AS unitPriceMinor,
            balances.location_id AS locationId, locations.name AS locationName,
            balances.responsible_person_id AS personId, responsible_people.name AS personName,
            balances.served_since AS servedSince, balances.quantity_milli AS quantityMilli,
            inventory_items.book_id AS bookId, accounting_books.name AS bookName,
            inventory_item_sources.source_id AS sourceId, inventory_sources.name AS sourceName,
            inventory_item_categories.category_id AS categoryId, inventory_categories.name AS categoryName
          FROM balances
          JOIN inventory_items ON inventory_items.id = balances.inventory_item_id
          JOIN locations ON locations.id = balances.location_id
          LEFT JOIN responsible_people ON responsible_people.id = balances.responsible_person_id
          LEFT JOIN accounting_books ON accounting_books.id = inventory_items.book_id
          LEFT JOIN inventory_item_sources ON inventory_item_sources.inventory_item_id = inventory_items.id
          LEFT JOIN inventory_sources ON inventory_sources.id = inventory_item_sources.source_id
          LEFT JOIN inventory_item_categories ON inventory_item_categories.inventory_item_id = inventory_items.id
          LEFT JOIN inventory_categories ON inventory_categories.id = inventory_item_categories.category_id
          WHERE balances.quantity_milli > 0
          ORDER BY locations.name, responsible_people.name, balances.location_id, balances.served_since
        `,
      )
      .all() as HomeBalanceRow[];
  }

  public async getConfigurationCounts(): Promise<Result<ConfigurationCountsDto, HomeFailure>> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        return this.sqlite
          .prepare(
            `
        SELECT
          (SELECT COUNT(*) FROM statuses WHERE is_active = 1) AS activeStatusCount,
          (SELECT COUNT(*) FROM document_types WHERE is_active = 1) AS activeDocumentTypeCount,
          (SELECT COUNT(*) FROM operation_types WHERE is_active = 1) AS activeOperationTypeCount,
          (SELECT COUNT(*) FROM locations WHERE is_active = 1) AS activeLocationCount
      `,
          )
          .get() as ConfigurationCountsDto;
      },
    });
  }

  private readDocumentReminders(predicate: string): HomeReminderGroupDto<HomeDocumentReminderDto> {
    const rows = this.sqlite
      .prepare(
        `
      SELECT
        documents.id AS documentId,
        document_types.name AS documentTypeName,
        documents.number,
        documents.document_date AS documentDate,
        statuses.name AS statusName,
        COUNT(*) OVER() AS totalCount
      FROM documents
      JOIN document_types ON document_types.id = documents.document_type_id
      JOIN statuses ON statuses.id = documents.status_id
      WHERE ${predicate}
      ORDER BY documents.created_at DESC, documents.id DESC
      LIMIT 5
    `,
      )
      .all() as DocumentReminderRow[];
    return {
      totalCount: rows[0]?.totalCount ?? 0,
      items: rows.map(mapDocumentReminder),
    };
  }

  private readOperationReminders(): HomeReminderGroupDto<HomeOperationReminderDto> {
    const rows = this.sqlite
      .prepare(
        `
      SELECT
        operations.id AS operationId,
        operation_types.name AS operationTypeName,
        operations.operation_date AS operationDate,
        operations.document_id AS documentId,
        documents.number AS documentNumber,
        document_types.name AS documentTypeName,
        COUNT(*) OVER() AS totalCount
      FROM operations
      JOIN operation_types ON operation_types.id = operations.operation_type_id
      LEFT JOIN documents ON documents.id = operations.document_id
      LEFT JOIN document_types ON document_types.id = documents.document_type_id
      WHERE operations.state = 'DRAFT'
      ORDER BY operations.created_at DESC, operations.id DESC
      LIMIT 5
    `,
      )
      .all() as OperationReminderRow[];
    return {
      totalCount: rows[0]?.totalCount ?? 0,
      items: rows.map(mapOperationReminder),
    };
  }

  private readQuickActions(): readonly OperationTypeRow[] {
    return this.sqlite
      .prepare(
        `
      SELECT id AS operationTypeId, name, primitive
      FROM operation_types
      WHERE is_active = 1
      ORDER BY primitive, name, id
    `,
      )
      .all() as OperationTypeRow[];
  }
}
