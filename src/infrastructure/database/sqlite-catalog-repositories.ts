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
} from '../../application/ports/catalog-repositories';
import { CatalogQueryError } from '../../application/ports/catalog-repositories';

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
import { inventoryDocumentLinkPairs } from './inventory-document-link-pairs';

type CatalogSystem = {
  readonly createId: () => string;
  readonly now: () => string;
  /** Local calendar date `YYYY-MM-DD` the service term is counted up to. */
  readonly today: () => string;
};

type InventoryRow = Omit<
  InventorySummaryDto,
  | 'isActive'
  | 'totalValueMinor'
  | 'holderQuantityMilli'
  | 'holderValueMinor'
  | 'serviceState'
  | 'serviceStateText'
> & {
  readonly isActive: number;
};

type InventoryHolderRow = Omit<
  InventoryHolderDto,
  'valueMinor' | 'serviceText' | 'servicePeriodText'
>;

type InventoryDocumentRow = Omit<InventoryDocumentDto, 'isSigned' | 'isManuallyLinked'> & {
  readonly isSigned: number;
  readonly isManuallyLinked: number;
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
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(next) || !Number.isSafeInteger(sum)) {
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
  const totalValue =
    row.totalQuantityMilli === 0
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
    this.sqlite.function('catalog_casefold', { deterministic: true }, (value: unknown) =>
      value === null ? null : String(value).toLocaleLowerCase('uk-UA'),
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

  public async search(query: InventorySearch): Promise<Page<InventorySummaryDto>> {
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
        holders: this.allocateHolderValues(
          balanceRowsByItem.get(item.id) ?? [],
          item.unitPriceMinor,
        ),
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
      throw new CatalogQueryError('STORAGE_FAILURE', 'Не вдалося прочитати картку майна');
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
      return result.changes === 0 ? err(inventoryNotFound(id)) : ok(undefined);
    } catch {
      return err(storageFailure());
    }
  }

  /** Summarizes positive date shares for a batch of cards without storing derived service state. */
  private serviceStates(ids: readonly string[]): Map<string, InventoryServiceState> {
    const sharesByCard = new Map<string, ServiceShare[]>();
    if (ids.length > 0) {
      const rows = this.sqlite
        .prepare(
          `SELECT balances.inventory_item_id AS inventoryItemId,
                  balances.quantity_milli AS quantityMilli,
                  balances.served_since AS servedSince
           FROM balances
           WHERE balances.inventory_item_id IN (SELECT value FROM json_each(?))
             AND balances.quantity_milli > 0`,
        )
        .all(JSON.stringify(ids)) as (ServiceShare & { readonly inventoryItemId: string })[];
      for (const { inventoryItemId, ...share } of rows) {
        sharesByCard.set(inventoryItemId, [...(sharesByCard.get(inventoryItemId) ?? []), share]);
      }
    }
    const today = this.system.today();
    return new Map(
      ids.map((id) => [id, summarizeService({ shares: sharesByCard.get(id) ?? [], today })]),
    );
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
    query: Pick<
      InventorySearch,
      | 'query'
      | 'ids'
      | 'bookId'
      | 'categoryId'
      | 'sheet'
      | 'locationId'
      | 'personId'
      | 'documentId'
      | 'state'
      | 'serviceState'
    >,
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
    query: Pick<
      InventorySearch,
      | 'query'
      | 'ids'
      | 'bookId'
      | 'categoryId'
      | 'sheet'
      | 'locationId'
      | 'personId'
      | 'documentId'
      | 'state'
    >,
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
           balances.served_since AS servedSince,
           balances.quantity_milli AS quantityMilli
         FROM balances
         JOIN locations ON locations.id = balances.location_id
         LEFT JOIN responsible_people
           ON responsible_people.id = balances.responsible_person_id
         WHERE balances.inventory_item_id IN (${inventoryIds.map(() => '?').join(', ')})
           AND balances.quantity_milli > 0
         ORDER BY locations.name, responsible_people.name, balances.location_id,
                  balances.served_since`,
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
           operation_lines.served_since AS sourceServedSince,
           CASE operation_types.primitive
             WHEN 'TRANSFER' THEN operation_lines.served_since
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
         WHERE operation_lines.inventory_item_id = ?
         ORDER BY operations.created_at DESC, operations.id DESC`,
      )
      .all(inventoryId) as InventoryOperationDto[];
  }

  private readDocuments(inventoryId: string): InventoryDocumentDto[] {
    const rows = this.sqlite
      .prepare(
        `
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
    `,
      )
      .all(inventoryId, inventoryId, inventoryId) as InventoryDocumentRow[];
    return rows.map((row) => ({
      ...row,
      isSigned: row.isSigned === 1,
      isManuallyLinked: row.isManuallyLinked === 1,
    }));
  }
}
