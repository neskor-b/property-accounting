import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type {
  InventoryCardDto,
  InventoryDocumentDto,
  InventoryExportRow,
  InventoryFilters,
  InventoryHolderDto,
  InventoryOperationDto,
  InventoryRepository,
  InventorySearch,
  InventorySummaryDto,
  InventoryError,
  Page,
  ReferenceDto,
  ReferenceKind,
  ReferenceQuery,
  ReferenceRepository,
  ReferenceError,
  DocumentCardDto,
  DocumentCatalogError,
  DocumentDto,
  DocumentRepository,
  DocumentSaveResult,
  DocumentSearch,
  LinkedOperationDto,
  LinkedOperationLineDto,
  LinkDocumentsInput,
} from '../../application/ports/catalog-repositories';
import { CatalogQueryError } from '../../application/ports/catalog-repositories';

/**
 * A document is linked to a card exactly when the card's «Документи» tab lists it: the basis of
 * any operation — draft or posted — with a line of the card, or a manual attachment. One
 * definition behind the inventory filter, the document list filter and the document card count.
 */
const inventoryDocumentLinkPairs = `
  SELECT operation_lines.inventory_item_id AS inventory_item_id, operations.document_id AS document_id
  FROM operation_lines
  JOIN operations ON operations.id = operation_lines.operation_id
  WHERE operations.document_id IS NOT NULL
  UNION
  SELECT inventory_item_id, document_id FROM inventory_document_links
`;
import type { DocumentDetails, DocumentInput } from '../../domain/documents';
import {
  allocateLineValue,
  calculateLineTotal,
  holderMatchesFilter,
  type HolderFilter,
} from '../../domain/inventory';
import {
  formatServicePeriod,
  formatServiceState,
  formatShareService,
  summarizeService,
  type InventoryServiceState,
  type ServiceShare,
  type ServiceStateFilter,
} from '../../domain/inventory-service-term';
import { formatQuantityMilli } from '../../domain/quantity';
import { err, ok, type Result } from '../../domain/result';
import { localCalendarDate } from '../local-calendar-date';
import { readTagsByRecord } from './sqlite-record-tag-queries';

type CatalogSystem = {
  readonly createId: () => string;
  readonly now: () => string;
  /** Local calendar date `YYYY-MM-DD` the service term is counted up to. */
  readonly today: () => string;
};

type InventoryRow = Omit<
  InventorySummaryDto,
  'isActive' | 'totalValueMinor' | 'holderQuantityMilli' | 'holderValueMinor' | 'serviceState' | 'serviceStateText'
> & {
  readonly isActive: number;
};

type InventoryHolderRow = Omit<InventoryHolderDto, 'valueMinor' | 'serviceText' | 'servicePeriodText'>;

type InventoryDocumentRow = Omit<InventoryDocumentDto, 'isSigned' | 'isManuallyLinked'> & {
  readonly isSigned: number;
  readonly isManuallyLinked: number;
};

type ReferenceRow = Omit<ReferenceDto, 'isActive'> & {
  readonly isActive: number;
};

type DocumentRow = Omit<DocumentDto, 'isSigned' | 'tags'> & {
  readonly isSigned: number;
};

const referenceTables: Record<ReferenceKind, string> = {
  LOCATION: 'locations',
  RESPONSIBLE_PERSON: 'responsible_people',
  STATUS: 'statuses',
  ACCOUNTING_BOOK: 'accounting_books',
  DOCUMENT_REGISTER: 'document_registers',
  INVENTORY_CATEGORY: 'inventory_categories',
};

const defaultSystem: CatalogSystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
  today: localCalendarDate,
};

function storageFailure(): {
  readonly code: 'STORAGE_FAILURE';
  readonly message: string;
} {
  return {
    code: 'STORAGE_FAILURE',
    message: 'Не вдалося виконати операцію з даними',
  };
}

function inventoryNotFound(inventoryId: string): InventoryError {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Картку майна не знайдено',
    recordType: 'INVENTORY_ITEM',
    recordId: inventoryId,
  };
}

function addCatalogQuantity(total: number, next: number | null): number {
  if (next === null) {
    return total;
  }
  const sum = total + next;
  if (
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(next) ||
    !Number.isSafeInteger(sum)
  ) {
    throw new Error('Catalog total exceeds the safe integer range');
  }
  return sum;
}

function inventorySummary(
  row: InventoryRow,
  serviceState: InventorySummaryDto['serviceState'],
): InventorySummaryDto {
  if (!Number.isSafeInteger(row.totalQuantityMilli)) {
    throw new Error('Catalog total exceeds the safe integer range');
  }
  const totalValue = row.totalQuantityMilli === 0
    ? 0
    : calculateLineTotal({
      unitPriceMinor: row.unitPriceMinor,
      quantityMilli: row.totalQuantityMilli,
    });
  if (totalValue !== 0 && !totalValue.ok) {
    throw new Error('Catalog total exceeds the safe integer range');
  }
  return {
    ...row,
    isActive: row.isActive === 1,
    serviceState,
    serviceStateText: formatServiceState(serviceState, formatQuantityMilli),
    totalValueMinor: totalValue === 0 ? 0 : totalValue.value,
    holderQuantityMilli: null,
    holderValueMinor: null,
  };
}

export class SqliteInventoryRepository implements InventoryRepository {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
  ) {
    this.sqlite.function(
      'catalog_casefold',
      { deterministic: true },
      (value: unknown) => (value === null ? null : String(value).toLocaleLowerCase('uk-UA')),
    );
    this.sqlite.aggregate<number>('catalog_safe_sum', {
      deterministic: true,
      start: 0,
      step: addCatalogQuantity,
    });
  }

  /** Columns and joins `search` and `listForExport` both select — only `WHERE`, `GROUP BY`,
   * ordering and pagination differ between a page of the catalog and the whole filtered export. */
  private readonly inventoryRowSelect = `
    SELECT
      inventory_items.id,
      inventory_items.inventory_number AS inventoryNumber,
      inventory_items.name,
      inventory_items.unit,
      inventory_items.unit_price_minor AS unitPriceMinor,
      inventory_items.book_id AS bookId,
      accounting_books.name AS bookName,
      inventory_item_categories.category_id AS categoryId,
      inventory_categories.name AS categoryName,
      inventory_items.sheet,
      inventory_items.is_active AS isActive,
      inventory_items.created_at AS createdAt,
      inventory_items.updated_at AS updatedAt,
      catalog_safe_sum(balances.quantity_milli) AS totalQuantityMilli
    FROM inventory_items
    LEFT JOIN balances
      ON balances.inventory_item_id = inventory_items.id
    LEFT JOIN accounting_books
      ON accounting_books.id = inventory_items.book_id
    LEFT JOIN inventory_item_categories
      ON inventory_item_categories.inventory_item_id = inventory_items.id
    LEFT JOIN inventory_categories
      ON inventory_categories.id = inventory_item_categories.category_id
  `;

  public async search(
    query: InventorySearch,
  ): Promise<Page<InventorySummaryDto>> {
    try {
      const { where, parameters } = this.selectInventory(query);
      const total = this.sqlite
        .prepare(`SELECT COUNT(*) AS count FROM inventory_items ${where}`)
        .get(...parameters) as { count: number };
      const rows = this.sqlite
        .prepare(
          `${this.inventoryRowSelect}
           ${where}
           GROUP BY inventory_items.id
           ORDER BY inventory_items.inventory_number, inventory_items.id
           LIMIT ? OFFSET ?`,
        )
        .all(...parameters, query.limit, query.offset) as InventoryRow[];
      const items = this.summaries(rows);
      return {
        items: this.applyHolderTotals(items, {
          locationId: query.locationId,
          personId: query.personId,
        }),
        total: total.count,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };
    } catch (error) {
      throw this.toCatalogQueryError(error, 'Не вдалося прочитати каталог майна');
    }
  }

  public async listForExport(filters: InventoryFilters): Promise<readonly InventoryExportRow[]> {
    try {
      const { where, parameters } = this.selectInventory(filters);
      const rows = this.sqlite
        .prepare(
          `${this.inventoryRowSelect}
           ${where}
           GROUP BY inventory_items.id
           ORDER BY inventory_items.inventory_number, inventory_items.id`,
        )
        .all(...parameters) as InventoryRow[];
      const items = this.applyHolderTotals(this.summaries(rows), {
        locationId: filters.locationId,
        personId: filters.personId,
      });
      const balanceRowsByItem = this.readBalanceRowsByItem(items.map((item) => item.id));
      return items.map((item) => ({
        ...item,
        holders: this.allocateHolderValues(balanceRowsByItem.get(item.id) ?? [], item.unitPriceMinor),
      }));
    } catch (error) {
      throw this.toCatalogQueryError(error, 'Не вдалося прочитати перелік майна для експорту');
    }
  }

  private toCatalogQueryError(error: unknown, defaultMessage: string): CatalogQueryError {
    const isOverflow = error instanceof Error && error.message.includes('safe integer');
    return new CatalogQueryError(
      isOverflow ? 'CATALOG_VALUE_OVERFLOW' : 'STORAGE_FAILURE',
      isOverflow ? 'Облікове значення перевищує безпечний числовий діапазон' : defaultMessage,
    );
  }

  public async getCard(id: string): Promise<InventoryCardDto | null> {
    try {
      const row = this.readInventoryRow(id);
      if (!row) {
        return null;
      }
      const [summary] = this.summaries([row]);
      return {
        ...summary,
        holderDistribution: this.readHolders(id, summary.unitPriceMinor),
        operationHistory: this.readOperationHistory(id),
        documents: this.readDocuments(id),
      };
    } catch (error) {
      if (error instanceof CatalogQueryError) {
        throw error;
      }
      if (error instanceof Error && error.message.includes('safe integer')) {
        throw new CatalogQueryError(
          'CATALOG_VALUE_OVERFLOW',
          'Облікове значення перевищує безпечний числовий діапазон',
        );
      }
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати картку майна',
      );
    }
  }

  public async archive(id: string): Promise<Result<void, InventoryError>> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE inventory_items
           SET is_active = 0, updated_at = ?
           WHERE id = ?`,
        )
        .run(this.system.now(), id);
      return result.changes === 0
        ? err(inventoryNotFound(id))
        : ok(undefined);
    } catch {
      return err(storageFailure());
    }
  }

  /** A card's service state is summarized from its positive shares — for the whole batch of
   * cards in one query, never stored. A share's launch date is the date of the operation its
   * balance row points at. */
  private serviceStates(ids: readonly string[]): Map<string, InventoryServiceState> {
    const sharesByCard = new Map<string, ServiceShare[]>();
    if (ids.length > 0) {
      const rows = this.sqlite
        .prepare(
          `SELECT balances.inventory_item_id AS inventoryItemId,
                  balances.quantity_milli AS quantityMilli,
                  launch.operation_date AS servedSince
           FROM balances
           LEFT JOIN operations AS launch ON launch.id = balances.service_operation_id
           WHERE balances.inventory_item_id IN (SELECT value FROM json_each(?))
             AND balances.quantity_milli > 0`,
        )
        .all(JSON.stringify(ids)) as (ServiceShare & { readonly inventoryItemId: string })[];
      for (const { inventoryItemId, ...share } of rows) {
        sharesByCard.set(inventoryItemId, [...(sharesByCard.get(inventoryItemId) ?? []), share]);
      }
    }
    const today = this.system.today();
    return new Map(ids.map((id) => [id, summarizeService({ shares: sharesByCard.get(id) ?? [], today })]));
  }

  private summaries(rows: readonly InventoryRow[]): InventorySummaryDto[] {
    const states = this.serviceStates(rows.map((row) => row.id));
    return rows.map((row) => inventorySummary(row, states.get(row.id) ?? { kind: 'NONE' }));
  }

  /**
   * The selection `search` pages through and `listForExport` (and a bulk action over it) reads
   * whole. A service state is derived from the journal, not stored, so it cannot be a SQL
   * condition: the remaining filters pick the candidate cards, the domain describes their states
   * in one batch, and the matching ids become the selection — counting, ordering and paging then
   * run over it exactly as without the filter.
   */
  private selectInventory(
    query: Pick<InventorySearch, 'query' | 'ids' | 'bookId' | 'categoryId' | 'sheet' | 'locationId' | 'personId' | 'documentId' | 'state' | 'serviceState'>,
  ): { readonly where: string; readonly parameters: unknown[] } {
    const filter = this.buildInventoryFilter(query);
    if (!query.serviceState) {
      return filter;
    }
    const candidateIds = this.sqlite
      .prepare(`SELECT inventory_items.id FROM inventory_items ${filter.where}`)
      .pluck()
      .all(...filter.parameters) as string[];
    return {
      where: 'WHERE inventory_items.id IN (SELECT value FROM json_each(?))',
      parameters: [JSON.stringify(this.idsInServiceState(candidateIds, query.serviceState))],
    };
  }

  private idsInServiceState(ids: readonly string[], serviceState: ServiceStateFilter): string[] {
    const states = this.serviceStates(ids);
    return ids.filter((id) => states.get(id)?.kind === serviceState);
  }

  private readInventoryRow(id: string): InventoryRow | undefined {
    return this.sqlite
      .prepare(
        `SELECT
           inventory_items.id,
           inventory_items.inventory_number AS inventoryNumber,
           inventory_items.name,
           inventory_items.unit,
           inventory_items.unit_price_minor AS unitPriceMinor,
           inventory_items.book_id AS bookId,
           accounting_books.name AS bookName,
           inventory_item_categories.category_id AS categoryId,
           inventory_categories.name AS categoryName,
           inventory_items.sheet,
           inventory_items.is_active AS isActive,
           inventory_items.created_at AS createdAt,
           inventory_items.updated_at AS updatedAt,
           catalog_safe_sum(balances.quantity_milli) AS totalQuantityMilli
         FROM inventory_items
         LEFT JOIN balances ON balances.inventory_item_id = inventory_items.id
         LEFT JOIN accounting_books ON accounting_books.id = inventory_items.book_id
         LEFT JOIN inventory_item_categories
           ON inventory_item_categories.inventory_item_id = inventory_items.id
         LEFT JOIN inventory_categories
           ON inventory_categories.id = inventory_item_categories.category_id
         WHERE inventory_items.id = ?
         GROUP BY inventory_items.id`,
      )
      .get(id) as InventoryRow | undefined;
  }

  /**
   * Builds the `WHERE` clause `search` (14a) and, later, `listForExport` (14b) both apply: single
   * owner of inventory filter semantics, so the list and any export built on it never diverge.
   */
  private buildInventoryFilter(
    query: Pick<InventorySearch, 'query' | 'ids' | 'bookId' | 'categoryId' | 'sheet' | 'locationId' | 'personId' | 'documentId' | 'state'>,
  ): { readonly where: string; readonly parameters: unknown[] } {
    const parameters: unknown[] = [];
    const clauses: string[] = [];
    const state = query.state ?? 'ACTIVE';
    if (state === 'ACTIVE') {
      clauses.push('inventory_items.is_active = 1');
    } else if (state === 'ARCHIVED') {
      clauses.push('inventory_items.is_active = 0');
    }
    if (query.query.length > 0) {
      clauses.push(`(
        catalog_casefold(inventory_items.inventory_number) LIKE catalog_casefold(?)
        OR catalog_casefold(inventory_items.name) LIKE catalog_casefold(?)
      )`);
      parameters.push(`%${query.query}%`, `%${query.query}%`);
    }
    if (query.ids !== undefined) {
      clauses.push(
        query.ids.length === 0
          ? '0 = 1'
          : `inventory_items.id IN (${query.ids.map(() => '?').join(', ')})`,
      );
      parameters.push(...query.ids);
    }
    if (query.bookId) {
      clauses.push('inventory_items.book_id = ?');
      parameters.push(query.bookId);
    }
    if (query.categoryId) {
      clauses.push(
        'inventory_items.id IN (SELECT inventory_item_id FROM inventory_item_categories WHERE category_id = ?)',
      );
      parameters.push(query.categoryId);
    }
    if (query.sheet) {
      clauses.push('catalog_casefold(inventory_items.sheet) = catalog_casefold(?)');
      parameters.push(query.sheet);
    }
    if (query.locationId || query.personId !== undefined) {
      const holderConditions: string[] = [
        'balances.inventory_item_id = inventory_items.id',
        'balances.quantity_milli > 0',
      ];
      const holderParameters: unknown[] = [];
      if (query.locationId) {
        holderConditions.push('balances.location_id = ?');
        holderParameters.push(query.locationId);
      }
      if (query.personId === null) {
        holderConditions.push('balances.responsible_person_id IS NULL');
      } else if (query.personId !== undefined) {
        holderConditions.push('balances.responsible_person_id = ?');
        holderParameters.push(query.personId);
      }
      clauses.push(`EXISTS (SELECT 1 FROM balances WHERE ${holderConditions.join(' AND ')})`);
      parameters.push(...holderParameters);
    }
    if (query.documentId) {
      clauses.push(
        `inventory_items.id IN (SELECT inventory_item_id FROM (${inventoryDocumentLinkPairs}) WHERE document_id = ?)`,
      );
      parameters.push(query.documentId);
    }
    return {
      where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
      parameters,
    };
  }

  /** Balance rows for one or many cards, grouped by card id. The single reader behind both the
   * card's `holderDistribution` and the list's per-page holder totals (14a design, "Читання"). */
  private readBalanceRowsByItem(
    inventoryIds: readonly string[],
  ): Map<string, InventoryHolderRow[]> {
    const byItem = new Map<string, InventoryHolderRow[]>();
    if (inventoryIds.length === 0) {
      return byItem;
    }
    const rows = this.sqlite
      .prepare(
        `SELECT
           balances.inventory_item_id AS inventoryItemId,
           balances.location_id AS locationId,
           locations.name AS locationName,
           balances.responsible_person_id AS personId,
           responsible_people.name AS personName,
           balances.service_operation_id AS serviceOperationId,
           launch.operation_date AS servedSince,
           balances.quantity_milli AS quantityMilli
         FROM balances
         JOIN locations ON locations.id = balances.location_id
         LEFT JOIN responsible_people
           ON responsible_people.id = balances.responsible_person_id
         LEFT JOIN operations AS launch ON launch.id = balances.service_operation_id
         WHERE balances.inventory_item_id IN (${inventoryIds.map(() => '?').join(', ')})
           AND balances.quantity_milli > 0
         ORDER BY locations.name, responsible_people.name, balances.location_id,
                  launch.operation_date, balances.service_operation_id`,
      )
      .all(...inventoryIds) as (InventoryHolderRow & { readonly inventoryItemId: string })[];
    for (const { inventoryItemId, ...holder } of rows) {
      const holders = byItem.get(inventoryItemId) ?? [];
      holders.push(holder);
      byItem.set(inventoryItemId, holders);
    }
    return byItem;
  }

  private allocateHolderValues(
    holders: readonly InventoryHolderRow[],
    unitPriceMinor: number,
  ): readonly InventoryHolderDto[] {
    const allocations = allocateLineValue({
      unitPriceMinor,
      holders: holders.map(({ locationId, personId, quantityMilli }) => ({
        locationId,
        personId,
        quantityMilli,
      })),
    });
    if (!allocations.ok) {
      throw new CatalogQueryError(
        'CATALOG_VALUE_OVERFLOW',
        'Облікове значення перевищує безпечний числовий діапазон',
      );
    }
    const today = this.system.today();
    return holders.map((holder, index) => ({
      ...holder,
      serviceText: formatShareService(holder.servedSince, today),
      servicePeriodText:
        holder.servedSince === null ? null : formatServicePeriod(holder.servedSince, today),
      valueMinor: allocations.value[index]?.valueMinor ?? 0,
    }));
  }

  private readHolders(inventoryId: string, unitPriceMinor: number): InventoryHolderDto[] {
    const holders = this.readBalanceRowsByItem([inventoryId]).get(inventoryId) ?? [];
    return [...this.allocateHolderValues(holders, unitPriceMinor)];
  }

  /** Fills `holderQuantityMilli`/`holderValueMinor` on each summary when a holder filter (location
   * and/or person) is applied — `null` on both otherwise. Splits each card's full value across
   * *all* its holders first (matching the card's own allocation), then sums the rows that satisfy
   * the filter as one condition per balance row (decision 35/126 — mirrors the `EXISTS` clause). */
  private applyHolderTotals(
    items: readonly InventorySummaryDto[],
    filter: HolderFilter,
  ): InventorySummaryDto[] {
    if (!filter.locationId && filter.personId === undefined) {
      return [...items];
    }
    const balanceRowsByItem = this.readBalanceRowsByItem(items.map((item) => item.id));
    return items.map((item) => {
      const holders = balanceRowsByItem.get(item.id) ?? [];
      const allocated = this.allocateHolderValues(holders, item.unitPriceMinor);
      let holderQuantityMilli = 0;
      let holderValueMinor = 0;
      for (const holder of allocated) {
        if (holderMatchesFilter(holder, filter)) {
          holderQuantityMilli += holder.quantityMilli;
          holderValueMinor += holder.valueMinor;
        }
      }
      return { ...item, holderQuantityMilli, holderValueMinor };
    });
  }

  private readOperationHistory(inventoryId: string): InventoryOperationDto[] {
    return this.sqlite
      .prepare(
        `SELECT
           operations.id,
           operations.operation_type_id AS operationTypeId,
           operation_types.name AS operationTypeName,
           operation_types.primitive,
           operations.state,
           operations.operation_date AS operationDate,
           operation_lines.quantity_milli AS quantityMilli,
           operations.document_id AS documentId,
           documents.number AS documentNumber,
           document_types.name AS documentTypeName,
           source_locations.name AS sourceLocationName,
           source_people.name AS sourcePersonName,
           destination_locations.name AS destinationLocationName,
           destination_people.name AS destinationPersonName,
           source_launch.operation_date AS sourceServedSince,
           CASE operation_types.primitive
             WHEN 'TRANSFER' THEN source_launch.operation_date
             WHEN 'COMMISSION' THEN operations.operation_date
           END AS destinationServedSince,
           operations.note,
           operations.edited_at AS editedAt
         FROM operation_lines
         JOIN operations ON operations.id = operation_lines.operation_id
         JOIN operation_types ON operation_types.id = operations.operation_type_id
         LEFT JOIN documents ON documents.id = operations.document_id
         LEFT JOIN document_types ON document_types.id = documents.document_type_id
         LEFT JOIN locations AS source_locations
           ON source_locations.id = operations.source_location_id
         LEFT JOIN responsible_people AS source_people
           ON source_people.id = operations.source_person_id
         LEFT JOIN locations AS destination_locations
           ON destination_locations.id = operations.destination_location_id
         LEFT JOIN responsible_people AS destination_people
           ON destination_people.id = operations.destination_person_id
         LEFT JOIN operations AS source_launch
           ON source_launch.id = operation_lines.service_operation_id
         WHERE operation_lines.inventory_item_id = ?
         ORDER BY operations.created_at DESC, operations.id DESC`,
      )
      .all(inventoryId) as InventoryOperationDto[];
  }

  private readDocuments(inventoryId: string): InventoryDocumentDto[] {
    const rows = this.sqlite.prepare(`
      WITH related_operations AS (
        SELECT operations.document_id AS documentId,
               COUNT(DISTINCT operations.id) AS operationCount,
               MAX(operations.created_at) AS latestOperationCreatedAt
        FROM operation_lines
        JOIN operations ON operations.id = operation_lines.operation_id
        WHERE operation_lines.inventory_item_id = ? AND operations.document_id IS NOT NULL
        GROUP BY operations.document_id
      ), linked_ids AS (
        SELECT documentId FROM related_operations
        UNION
        SELECT document_id FROM inventory_document_links WHERE inventory_item_id = ?
      )
      SELECT documents.id, documents.document_type_id AS documentTypeId,
             document_types.name AS documentTypeName, documents.number,
             documents.document_date AS documentDate, documents.status_id AS statusId,
             statuses.name AS statusName, documents.is_signed AS isSigned, documents.note,
             COALESCE(related_operations.operationCount, 0) AS operationCount,
             manual.document_id IS NOT NULL AS isManuallyLinked
      FROM linked_ids
      JOIN documents ON documents.id = linked_ids.documentId
      JOIN document_types ON document_types.id = documents.document_type_id
      JOIN statuses ON statuses.id = documents.status_id
      LEFT JOIN related_operations ON related_operations.documentId = documents.id
      LEFT JOIN inventory_document_links manual ON manual.document_id = documents.id AND manual.inventory_item_id = ?
      ORDER BY COALESCE(related_operations.latestOperationCreatedAt, manual.created_at) DESC, documents.id DESC
    `).all(inventoryId, inventoryId, inventoryId) as InventoryDocumentRow[];
    return rows.map((row) => ({
      ...row,
      isSigned: row.isSigned === 1,
      isManuallyLinked: row.isManuallyLinked === 1,
    }));
  }

}

export class SqliteReferenceRepository implements ReferenceRepository, ReferenceQuery {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
  ) {}

  public async list(
    kind: ReferenceKind,
    includeInactive: boolean,
  ): Promise<readonly ReferenceDto[]> {
    try {
      const activeClause = includeInactive ? '' : 'WHERE is_active = 1';
      const rows = this.sqlite
        .prepare(
          `SELECT
             id, name, is_active AS isActive,
             created_at AS createdAt, updated_at AS updatedAt
           FROM ${referenceTables[kind]}
           ${activeClause}
           ORDER BY name, id`,
        )
        .all() as ReferenceRow[];
      return rows.map((row) => ({ ...row, isActive: row.isActive === 1 }));
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати довідник',
      );
    }
  }

  public async create(
    kind: ReferenceKind,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    try {
      const id = this.system.createId();
      const timestamp = this.system.now();
      this.sqlite
        .prepare(
          `INSERT INTO ${referenceTables[kind]}
             (id, name, is_active, created_at, updated_at)
           VALUES (?, ?, 1, ?, ?)`,
        )
        .run(id, name, timestamp, timestamp);
      const created = await this.get(kind, id);
      return created ? ok(created) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }

  public async update(
    kind: ReferenceKind,
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    try {
      const update = this.sqlite
        .prepare(
          `UPDATE ${referenceTables[kind]}
           SET name = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(name, this.system.now(), id);
      if (update.changes === 0) {
        return err(this.notFound(kind, id));
      }
      const updated = await this.get(kind, id);
      return updated ? ok(updated) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }

  public async deactivate(
    kind: ReferenceKind,
    id: string,
  ): Promise<Result<void, ReferenceError>> {
    try {
      const update = this.sqlite
        .prepare(
          `UPDATE ${referenceTables[kind]}
           SET is_active = 0, updated_at = ?
           WHERE id = ?`,
        )
        .run(this.system.now(), id);
      return update.changes === 0
        ? err(this.notFound(kind, id))
        : ok(undefined);
    } catch {
      return err(storageFailure());
    }
  }

  public async get(kind: ReferenceKind, id: string): Promise<ReferenceDto | null> {
    const row = this.sqlite
      .prepare(
        `SELECT
           id, name, is_active AS isActive,
           created_at AS createdAt, updated_at AS updatedAt
         FROM ${referenceTables[kind]}
         WHERE id = ?`,
      )
      .get(id) as ReferenceRow | undefined;
    return row ? { ...row, isActive: row.isActive === 1 } : null;
  }

  private notFound(kind: ReferenceKind, id: string): ReferenceError {
    return {
      code: 'CATALOG_RECORD_NOT_FOUND',
      message: 'Довідниковий запис не знайдено',
      recordType: kind,
      recordId: id,
    };
  }
}

export class SqliteDocumentRepository implements DocumentRepository {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
  ) {
    this.sqlite.function(
      'catalog_casefold',
      { deterministic: true },
      (value: unknown) => (value === null ? null : String(value).toLocaleLowerCase('uk-UA')),
    );
  }

  public async list(query: DocumentSearch): Promise<Page<DocumentDto>> {
    try {
      const parameters: unknown[] = [];
      const clauses: string[] = [];
      if (query.query.length > 0) {
        clauses.push(`(
          catalog_casefold(documents.number) LIKE catalog_casefold(?)
          OR catalog_casefold(documents.register_entry_number) LIKE catalog_casefold(?)
        )`);
        const pattern = `%${query.query}%`;
        parameters.push(pattern, pattern);
      }
      if (query.ids !== undefined) {
        clauses.push(
          query.ids.length === 0
            ? '0 = 1'
            : `documents.id IN (${query.ids.map(() => '?').join(', ')})`,
        );
        parameters.push(...query.ids);
      }
      if (query.documentTypeIds !== undefined) {
        // An empty set excludes everything on purpose: it is how an operation type with no
        // allowed basis types is expressed, and degrading it into "no filter" would offer the
        // user documents the posting would then refuse.
        clauses.push(
          query.documentTypeIds.length === 0
            ? '0 = 1'
            : `documents.document_type_id IN (${query.documentTypeIds.map(() => '?').join(', ')})`,
        );
        parameters.push(...query.documentTypeIds);
      }
      if (query.statusId) {
        clauses.push('documents.status_id = ?');
        parameters.push(query.statusId);
      }
      if (query.registerId) {
        clauses.push('documents.register_id = ?');
        parameters.push(query.registerId);
      }
      if (query.linkedToInventory) {
        clauses.push(`documents.id IN (SELECT document_id FROM (${inventoryDocumentLinkPairs}))`);
      }
      if (query.dateFrom) {
        clauses.push('documents.document_date >= ?');
        parameters.push(query.dateFrom);
      }
      if (query.dateTo) {
        clauses.push('documents.document_date <= ?');
        parameters.push(query.dateTo);
      }
      if (query.completion) {
        clauses.push('document_type_statuses.is_final = ?');
        parameters.push(query.completion === 'FINAL' ? 1 : 0);
      }
      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const total = this.sqlite
        .prepare(
          `SELECT COUNT(*) AS count
           FROM documents
           JOIN document_types ON document_types.id = documents.document_type_id
           JOIN statuses ON statuses.id = documents.status_id
           JOIN document_type_statuses
             ON document_type_statuses.document_type_id = documents.document_type_id
            AND document_type_statuses.status_id = documents.status_id
           ${where}`,
        )
        .get(...parameters) as { count: number };
      const rows = this.sqlite
        .prepare(
          `${this.documentSelect()}
           ${where}
           ORDER BY documents.document_date DESC, documents.created_at DESC, documents.id
           LIMIT ? OFFSET ?`,
        )
        .all(...parameters, query.limit, query.offset) as DocumentRow[];
      const tagsByDocument = readTagsByRecord(
        this.sqlite,
        'DOCUMENT',
        rows.map((row) => row.id),
      );
      return {
        items: rows.map((row) =>
          this.toDocumentDto(row, tagsByDocument.get(row.id) ?? []),
        ),
        total: total.count,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати список документів',
      );
    }
  }

  public async countReferencingOperations(id: string): Promise<number> {
    try {
      const row = this.sqlite.prepare(
        'SELECT COUNT(*) AS count FROM operations WHERE document_id = ?',
      ).get(id) as { count: number };
      return row.count;
    } catch {
      throw new CatalogQueryError('STORAGE_FAILURE', 'Не вдалося прочитати операції документа');
    }
  }

  public async delete(id: string): Promise<Result<void, DocumentCatalogError>> {
    try {
      return this.sqlite.transaction(() => {
        if (!this.readDocument(id)) {
          return err(this.notFound('DOCUMENT', id));
        }
        this.sqlite.prepare(
          'DELETE FROM document_links WHERE source_document_id = ? OR target_document_id = ?',
        ).run(id, id);
        this.sqlite.prepare('DELETE FROM documents WHERE id = ?').run(id);
        return ok(undefined);
      }).immediate();
    } catch (error) {
      if (error instanceof Error && error.message.includes('FOREIGN KEY constraint failed')) {
        return err({
          code: 'DOCUMENT_HAS_OPERATIONS',
          message: 'Документ є підставою операцій — спершу видаліть їх або змініть підставу',
          operationCount: await this.countReferencingOperations(id),
        });
      }
      return err(storageFailure());
    }
  }

  private countLinkedInventory(documentId: string): number {
    return this.sqlite
      .prepare(
        `SELECT COUNT(DISTINCT inventory_item_id) FROM (${inventoryDocumentLinkPairs}) WHERE document_id = ?`,
      )
      .pluck()
      .get(documentId) as number;
  }

  public async getCard(id: string): Promise<DocumentCardDto | null> {
    try {
      const document = this.readDocument(id);
      if (!document) {
        return null;
      }
      return {
        ...document,
        linkedInventoryCount: this.countLinkedInventory(id),
        linkedDocuments: this.readLinkedDocuments(id),
        linkedOperations: this.readLinkedOperations(id),
      };
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати картку документа',
      );
    }
  }

  public async create(
    input: DocumentInput,
  ): Promise<Result<DocumentSaveResult, DocumentCatalogError>> {
    try {
      const save = this.sqlite.transaction(() => {
        const statusValidation = this.validateStatus(
          input.documentTypeId,
          input.statusId,
        );
        if (!statusValidation.ok) {
          return statusValidation;
        }
        const possibleDuplicate = this.hasDuplicate(input);
        const id = this.system.createId();
        const timestamp = this.system.now();
        this.sqlite
          .prepare(
            `INSERT INTO documents (
               id, document_type_id, number, document_date, status_id,
               register_id, register_entry_number, registered_on, is_signed,
               note, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            input.documentTypeId,
            input.number,
            input.documentDate,
            input.statusId,
            input.registerId,
            input.registerEntryNumber,
            input.registeredOn,
            input.isSigned ? 1 : 0,
            input.note,
            timestamp,
            timestamp,
          );
        const document = this.readDocument(id);
        return document
          ? ok({ document, possibleDuplicate })
          : err(storageFailure());
      });
      return save.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  public async update(
    id: string,
    input: DocumentDetails,
  ): Promise<Result<DocumentSaveResult, DocumentCatalogError>> {
    try {
      const save = this.sqlite.transaction(() => {
        const previous = this.readDocument(id);
        if (!previous) {
          return err(this.notFound('DOCUMENT', id));
        }
        // The document keeps the status it already has; only the type may change here, so the
        // pair still has to be admissible. A status deactivated after the fact is retained
        // rather than rejected — the user is editing requisites, not the status.
        const statusValidation = this.validateStatus(
          input.documentTypeId,
          previous.statusId,
          { documentTypeId: previous.documentTypeId, statusId: previous.statusId },
        );
        if (!statusValidation.ok) {
          return statusValidation;
        }
        const possibleDuplicate = this.hasDuplicate(input, id);
        this.sqlite
          .prepare(
            `UPDATE documents
             SET document_type_id = ?, number = ?, document_date = ?,
                 register_id = ?, register_entry_number = ?,
                 registered_on = ?, note = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            input.documentTypeId,
            input.number,
            input.documentDate,
            input.registerId,
            input.registerEntryNumber,
            input.registeredOn,
            input.note,
            this.system.now(),
            id,
          );
        const document = this.readDocument(id);
        return document
          ? ok({ document, possibleDuplicate })
          : err(storageFailure());
      });
      return save.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  public async setStatus(
    id: string,
    statusId: string,
  ): Promise<Result<DocumentDto, DocumentCatalogError>> {
    try {
      const document = this.readDocument(id);
      if (!document) {
        return err(this.notFound('DOCUMENT', id));
      }
      const validation = this.validateStatus(document.documentTypeId, statusId);
      if (!validation.ok) {
        return validation;
      }
      this.sqlite
        .prepare(
          `UPDATE documents SET status_id = ?, updated_at = ? WHERE id = ?`,
        )
        .run(statusId, this.system.now(), id);
      const updated = this.readDocument(id);
      return updated ? ok(updated) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }

  public async setSigned(
    id: string,
    isSigned: boolean,
  ): Promise<Result<DocumentDto, DocumentCatalogError>> {
    try {
      const changed = this.sqlite
        .prepare(
          `UPDATE documents SET is_signed = ?, updated_at = ? WHERE id = ?`,
        )
        .run(isSigned ? 1 : 0, this.system.now(), id);
      if (changed.changes === 0) {
        return err({
          code: 'DOCUMENT_NOT_FOUND',
          message: 'Документ не знайдено',
        });
      }
    } catch {
      return err(storageFailure());
    }
    const document = this.readDocument(id);
    return document
      ? ok(document)
      : err({ code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' });
  }

  public async linkDocuments(
    input: LinkDocumentsInput,
  ): Promise<Result<void, DocumentCatalogError>> {
    try {
      if (!this.readDocument(input.sourceDocumentId)) {
        return err(this.notFound('DOCUMENT', input.sourceDocumentId));
      }
      if (!this.readDocument(input.targetDocumentId)) {
        return err(this.notFound('DOCUMENT', input.targetDocumentId));
      }
      this.sqlite
        .prepare(
          `INSERT INTO document_links
            (source_document_id, target_document_id, created_at)
           VALUES (?, ?, ?)`,
        )
        .run(
          input.sourceDocumentId,
          input.targetDocumentId,
          this.system.now(),
        );
      return ok(undefined);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('UNIQUE constraint failed')
      ) {
        return err({
          code: 'DOCUMENT_ALREADY_LINKED',
          message: 'Документи вже пов’язані',
        });
      }
      return err(storageFailure());
    }
  }

  public async unlinkDocuments(
    input: LinkDocumentsInput,
  ): Promise<Result<void, DocumentCatalogError>> {
    try {
      if (!this.readDocument(input.sourceDocumentId)) {
        return err(this.notFound('DOCUMENT', input.sourceDocumentId));
      }
      if (!this.readDocument(input.targetDocumentId)) {
        return err(this.notFound('DOCUMENT', input.targetDocumentId));
      }
      this.sqlite.prepare(
        `DELETE FROM document_links
         WHERE (source_document_id = ? AND target_document_id = ?)
            OR (source_document_id = ? AND target_document_id = ?)`,
      ).run(
        input.sourceDocumentId, input.targetDocumentId,
        input.targetDocumentId, input.sourceDocumentId,
      );
      return ok(undefined);
    } catch {
      return err(storageFailure());
    }
  }

  private readDocument(id: string): DocumentDto | undefined {
    const row = this.sqlite
      .prepare(`${this.documentSelect()} WHERE documents.id = ?`)
      .get(id) as DocumentRow | undefined;
    if (!row) {
      return undefined;
    }
    return this.toDocumentDto(
      row,
      readTagsByRecord(this.sqlite, 'DOCUMENT', [id]).get(id) ?? [],
    );
  }

  private readLinkedDocuments(id: string): DocumentDto[] {
    const rows = this.sqlite
      .prepare(
        `${this.documentSelect()}
         JOIN (
           SELECT target_document_id AS linked_document_id
           FROM document_links WHERE source_document_id = ?
           UNION
           SELECT source_document_id AS linked_document_id
           FROM document_links WHERE target_document_id = ?
         ) links ON links.linked_document_id = documents.id
         ORDER BY documents.document_date DESC, documents.id`,
      )
      .all(id, id) as DocumentRow[];
    const tagsByDocument = readTagsByRecord(
      this.sqlite,
      'DOCUMENT',
      rows.map((row) => row.id),
    );
    return rows.map((row) =>
      this.toDocumentDto(row, tagsByDocument.get(row.id) ?? []),
    );
  }

  private readLinkedOperations(documentId: string): LinkedOperationDto[] {
    const operations = this.sqlite
      .prepare(
        `SELECT
           operations.id,
           operations.operation_type_id AS operationTypeId,
           operation_types.name AS operationTypeName,
           operations.state,
           operations.operation_date AS operationDate,
           operations.note
         FROM operations
         JOIN operation_types ON operation_types.id = operations.operation_type_id
         WHERE operations.document_id = ?
         ORDER BY operations.operation_date DESC, operations.created_at DESC, operations.id`,
      )
      .all(documentId) as Omit<LinkedOperationDto, 'lines'>[];
    return operations.map((operation) => ({
      ...operation,
      lines: this.readLinkedOperationLines(operation.id),
    }));
  }

  private readLinkedOperationLines(operationId: string): LinkedOperationLineDto[] {
    return this.sqlite.prepare(
      `SELECT operation_lines.inventory_item_id AS inventoryItemId,
              inventory_items.inventory_number AS inventoryNumber,
              inventory_items.name AS inventoryName,
              inventory_items.unit,
              operation_lines.quantity_milli AS quantityMilli,
              source_launch.operation_date AS sourceServedSince,
              CASE operation_types.primitive
                WHEN 'TRANSFER' THEN source_launch.operation_date
                WHEN 'COMMISSION' THEN operations.operation_date
              END AS destinationServedSince
       FROM operation_lines
       JOIN operations ON operations.id = operation_lines.operation_id
       JOIN operation_types ON operation_types.id = operations.operation_type_id
       JOIN inventory_items ON inventory_items.id = operation_lines.inventory_item_id
       LEFT JOIN operations AS source_launch
         ON source_launch.id = operation_lines.service_operation_id
       WHERE operation_lines.operation_id = ?
       ORDER BY operation_lines.created_at, operation_lines.id`,
    ).all(operationId) as LinkedOperationLineDto[];
  }

  private validateStatus(
    documentTypeId: string,
    statusId: string,
    retained?: { documentTypeId: string; statusId: string },
  ): Result<void, DocumentCatalogError> {
    const allowed = this.sqlite
      .prepare(
        `SELECT 1
         FROM document_type_statuses
         JOIN document_types
           ON document_types.id = document_type_statuses.document_type_id
         JOIN statuses ON statuses.id = document_type_statuses.status_id
         WHERE document_type_statuses.document_type_id = ?
           AND document_type_statuses.status_id = ?
           AND document_types.is_active = 1
           AND (
             statuses.is_active = 1
             OR (? = document_type_statuses.document_type_id
                 AND ? = document_type_statuses.status_id)
           )`,
      )
      .get(documentTypeId, statusId, retained?.documentTypeId ?? '', retained?.statusId ?? '');
    return allowed
      ? ok(undefined)
      : err({
          code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
          message: 'Статус не дозволений для цього типу документа',
        });
  }

  private hasDuplicate(input: DocumentDetails, excludedId?: string): boolean {
    const exclusion = excludedId === undefined ? '' : 'AND id <> ?';
    const parameters = [
      input.documentTypeId,
      input.number,
      input.documentDate,
      ...(excludedId === undefined ? [] : [excludedId]),
    ];
    return this.sqlite
      .prepare(
        `SELECT 1 FROM documents
         WHERE document_type_id = ? AND number = ? AND document_date = ?
         ${exclusion}
         LIMIT 1`,
      )
      .get(...parameters) !== undefined;
  }

  private documentSelect(): string {
    return `SELECT
      documents.id,
      documents.document_type_id AS documentTypeId,
      document_types.name AS documentTypeName,
      documents.number,
      documents.document_date AS documentDate,
      documents.status_id AS statusId,
      statuses.name AS statusName,
      documents.register_id AS registerId,
      document_registers.name AS registerName,
      documents.register_entry_number AS registerEntryNumber,
      documents.registered_on AS registeredOn,
      documents.is_signed AS isSigned,
      documents.note,
      documents.created_at AS createdAt,
      documents.updated_at AS updatedAt
    FROM documents
    JOIN document_types ON document_types.id = documents.document_type_id
    JOIN statuses ON statuses.id = documents.status_id
    JOIN document_type_statuses
      ON document_type_statuses.document_type_id = documents.document_type_id
     AND document_type_statuses.status_id = documents.status_id
    LEFT JOIN document_registers ON document_registers.id = documents.register_id`;
  }

  private toDocumentDto(row: DocumentRow, tags: readonly string[]): DocumentDto {
    return { ...row, isSigned: row.isSigned === 1, tags };
  }

  private notFound(
    recordType: 'DOCUMENT',
    recordId: string,
  ): DocumentCatalogError {
    return {
      code: 'CATALOG_RECORD_NOT_FOUND',
      message: 'Документ не знайдено',
      recordType,
      recordId,
    };
  }
}
