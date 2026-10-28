import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type {
  InventoryExportRow,
  InventoryFilters,
  InventoryListQuery,
  InventoryReader,
  InventoryTurnoverCard,
} from '../../../application/inventory/ports';
import {
  allocateLineValue,
  calculateLineTotal,
  holderMatchesFilter,
  type HolderFilter,
} from '../../../domain/inventory/inventory';
import {
  formatServicePeriod,
  formatServiceState,
  formatShareService,
  summarizeService,
  type InventoryServiceState,
  type ServiceShare,
  type ServiceStateFilter,
} from '../../../domain/inventory/inventory-service-term';
import { formatQuantityMilli } from '../../../domain/quantity';
import type { PageDto } from '../../../shared/page';

import type {
  InventoryCardDto,
  InventoryDocumentDto,
  InventoryFilterDimension,
  InventoryFilterOptionDto,
  InventoryFilterOptionsDto,
  InventoryHolderDto,
  InventoryShareDto,
  InventoryOperationDto,
  InventorySearchRequest,
  InventorySortKey,
  InventorySummaryDto,
} from '../../../shared/inventory/contract';
import { localCalendarDate } from '../../local-calendar-date';
import { CatalogValueOverflowError, readCatalogOrFailure } from '../read-or-storage-failure';
import { inventoryDocumentLinkPairs } from './inventory-document-link-pairs';
import { selectBasisDocuments } from '../operations/select-basis-documents';

export type CatalogSystem = {
  readonly createId: () => string;
  readonly now: () => string;
  /** Local calendar date `YYYY-MM-DD` the service term is counted up to. */
  readonly today: () => string;
};

/** The table the reader's selection, totals and holder rows read: the live projection, or the
 * connection-scoped snapshot `SqliteInventoryAsOfReader` fills for one date. */
export type BalancesTable = 'balances' | 'balances_as_of';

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

/** `ORDER BY` terms per sort key. Text is case-folded by the same function the search uses; the
 * value is ordered by price × quantity, which is monotone with the rounded line total. */
const inventorySortTerms = {
  NAME: ['catalog_casefold(inventory_items.name)'],
  NUMBER: ['inventory_items.nomenclature_number'],
  BOOK: ['catalog_casefold(accounting_books.name)', 'catalog_casefold(inventory_items.sheet)'],
  QUANTITY: ['totalQuantityMilli'],
  UNIT_PRICE: ['inventory_items.unit_price_minor'],
  VALUE: ['inventory_items.unit_price_minor * totalQuantityMilli'],
} as const satisfies Record<InventorySortKey, readonly string[]>;

type ReferenceDimension = 'BOOK' | 'CATEGORY' | 'SOURCE';
type HolderDimension = 'LOCATION' | 'PERSON';

/** `LEFT JOIN` and grouping column for each card-level reference attribute: `BOOK` lives
 * directly on `inventory_items`, `CATEGORY` and `SOURCE` through their link table. Shared by
 * `filterOptions` (candidates from the selection's own `WHERE`) and `cardCountsByAttribute`
 * (candidates named by id), so the two counting paths never diverge. */
const attributeReferenceColumns: Record<
  ReferenceDimension,
  { readonly column: string; readonly join: string }
> = {
  BOOK: { column: 'inventory_items.book_id', join: '' },
  CATEGORY: {
    column: 'inventory_item_categories.category_id',
    join:
      'LEFT JOIN inventory_item_categories ON inventory_item_categories.inventory_item_id = inventory_items.id',
  },
  SOURCE: {
    column: 'inventory_item_sources.source_id',
    join:
      'LEFT JOIN inventory_item_sources ON inventory_item_sources.inventory_item_id = inventory_items.id',
  },
};

/** Which balance column `filterOptions` groups a holder dimension's shares by. */
const holderReferenceColumns: Record<HolderDimension, string> = {
  LOCATION: 'balances.location_id',
  PERSON: 'balances.responsible_person_id',
};

/** A field is never narrowed by its own filter: before counting one dimension's options, its own
 * filter is dropped — `BOOK` also drops `sheet` (decision 36), since a sheet means nothing
 * without a chosen book. One Record, so a new dimension never needs a new conditional. */
const dropOwnFilter: Record<
  InventoryFilterDimension,
  (filters: InventoryFilters) => InventoryFilters
> = {
  BOOK: (filters) => ({ ...filters, bookId: undefined, sheet: undefined }),
  CATEGORY: (filters) => ({ ...filters, categoryId: undefined }),
  SOURCE: (filters) => ({ ...filters, sourceId: undefined }),
  LOCATION: (filters) => ({ ...filters, locationId: undefined }),
  PERSON: (filters) => ({ ...filters, personId: undefined }),
};

function isReferenceDimension(dimension: InventoryFilterDimension): dimension is ReferenceDimension {
  return dimension === 'BOOK' || dimension === 'CATEGORY' || dimension === 'SOURCE';
}

function inventoryOrderBy(sort: InventorySearchRequest['sort']): string {
  const direction = sort?.direction === 'DESC' ? 'DESC' : 'ASC';
  const terms = sort ? inventorySortTerms[sort.key] : [];
  return [
    ...terms.map((term) => `${term} ${direction}`),
    'inventory_items.nomenclature_number',
    'inventory_items.id',
  ].join(', ');
}

export const defaultSystem: CatalogSystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
  today: localCalendarDate,
};

function addCatalogQuantity(total: number, next: number | null): number {
  if (next === null) {
    return total;
  }
  const sum = total + next;
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(next) || !Number.isSafeInteger(sum)) {
    throw new CatalogValueOverflowError();
  }
  return sum;
}

function inventorySummary(
  row: InventoryRow,
  serviceState: InventorySummaryDto['serviceState'],
): InventorySummaryDto {
  if (!Number.isSafeInteger(row.totalQuantityMilli)) {
    throw new CatalogValueOverflowError();
  }
  const totalValue =
    row.totalQuantityMilli === 0
      ? 0
      : calculateLineTotal({
          unitPriceMinor: row.unitPriceMinor,
          quantityMilli: row.totalQuantityMilli,
        });
  if (totalValue !== 0 && !totalValue.ok) {
    throw new CatalogValueOverflowError();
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

/** SQLite `InventoryReader`; a storage error becomes `StorageFailure`, a total beyond the safe
 * integer range `CatalogValueOverflow`. */
export class SqliteInventoryReader implements InventoryReader {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
    private readonly balances: BalancesTable = 'balances',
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
  private get inventoryRowSelect(): string {
    return `
    SELECT
      inventory_items.id,
      inventory_items.nomenclature_number AS nomenclatureNumber,
      inventory_items.inventory_number AS inventoryNumber,
      inventory_items.name,
      inventory_items.unit,
      inventory_items.unit_price_minor AS unitPriceMinor,
      inventory_items.book_id AS bookId,
      accounting_books.name AS bookName,
      inventory_item_categories.category_id AS categoryId,
      inventory_categories.name AS categoryName,
      inventory_item_sources.source_id AS sourceId,
      inventory_sources.name AS sourceName,
      inventory_items.sheet,
      inventory_items.is_active AS isActive,
      inventory_items.created_at AS createdAt,
      inventory_items.updated_at AS updatedAt,
      catalog_safe_sum(balances.quantity_milli) AS totalQuantityMilli
    FROM inventory_items
    LEFT JOIN ${this.balances} AS balances
      ON balances.inventory_item_id = inventory_items.id
    LEFT JOIN accounting_books
      ON accounting_books.id = inventory_items.book_id
    LEFT JOIN inventory_item_categories
      ON inventory_item_categories.inventory_item_id = inventory_items.id
    LEFT JOIN inventory_categories
      ON inventory_categories.id = inventory_item_categories.category_id
    LEFT JOIN inventory_item_sources
      ON inventory_item_sources.inventory_item_id = inventory_items.id
    LEFT JOIN inventory_sources
      ON inventory_sources.id = inventory_item_sources.source_id
  `;
  }

  public search(query: InventoryListQuery) {
    return readCatalogOrFailure<PageDto<InventorySummaryDto>>({
      sqlite: this.sqlite,
      read: () => {
        const { where, parameters } = this.selectInventory(query);
        const total = this.sqlite
          .prepare(`SELECT COUNT(*) AS count FROM inventory_items ${where}`)
          .get(...parameters) as { count: number };
        const rows = this.sqlite
          .prepare(
            `${this.inventoryRowSelect}
             ${where}
             GROUP BY inventory_items.id
             ORDER BY ${inventoryOrderBy(query.sort)}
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
          limit: query.limit,
          offset: query.offset,
        };
      },
    });
  }

  public listForExport(filters: InventoryFilters) {
    return readCatalogOrFailure<readonly InventoryExportRow[]>({
      sqlite: this.sqlite,
      read: () => {
        const { where, parameters } = this.selectInventory(filters);
        const rows = this.sqlite
          .prepare(
            `${this.inventoryRowSelect}
             ${where}
             GROUP BY inventory_items.id
             ORDER BY inventory_items.nomenclature_number, inventory_items.id`,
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
      },
    });
  }

  /**
   * How many cards each occurring value of each reference-backed field (book, category, source,
   * location, person) would leave in this same selection, that field's own filter excluded (and,
   * for `BOOK`, `sheet` too — decision 36). A value with no card is left out. `serviceState`
   * routes through `selectInventory`'s two-step read, so the counts and the list it narrows never
   * disagree on what a service-state filter means.
   */
  public filterOptions(filters: InventoryFilters) {
    return readCatalogOrFailure<InventoryFilterOptionsDto>({
      sqlite: this.sqlite,
      read: () => ({
        BOOK: this.optionsFor('BOOK', filters),
        CATEGORY: this.optionsFor('CATEGORY', filters),
        SOURCE: this.optionsFor('SOURCE', filters),
        LOCATION: this.optionsFor('LOCATION', filters),
        PERSON: this.optionsFor('PERSON', filters),
      }),
    });
  }

  /**
   * Card counts of one card-level attribute (book, category or source) among exactly the given
   * cards — the same grouping `filterOptions` runs over its own selection, reused by the turnover
   * statement over `cardsMatching`'s selection. A storage error is thrown; the caller wraps the
   * read.
   */
  public cardCountsByAttribute(input: {
    readonly dimension: ReferenceDimension;
    readonly inventoryItemIds: readonly string[];
  }): InventoryFilterOptionDto[] {
    return this.attributeCounts(
      input.dimension,
      'WHERE inventory_items.id IN (SELECT value FROM json_each(?))',
      [JSON.stringify(input.inventoryItemIds)],
    );
  }

  /**
   * The cards the card-level filters select — search text, book and sheet, category, document and
   * state — in nomenclature-number order, with no balance condition: a card with nothing left may
   * still have turned over in a period. Holder and service filters are not read. A storage error
   * is thrown; the caller wraps the read.
   */
  public cardsMatching(
    filters: Pick<
      InventorySearchRequest,
      'query' | 'bookId' | 'categoryId' | 'sourceId' | 'sheet' | 'documentId' | 'state'
    >,
  ): InventoryTurnoverCard[] {
    // Only the card-level fields are passed on: a caller's holder filters must not reach the
    // balance condition `buildInventoryFilter` would add for them.
    const { where, parameters } = this.buildInventoryFilter({
      query: filters.query,
      bookId: filters.bookId,
      categoryId: filters.categoryId,
      sourceId: filters.sourceId,
      sheet: filters.sheet,
      documentId: filters.documentId,
      state: filters.state,
    });
    return this.sqlite
      .prepare(
        `SELECT inventory_items.id AS id,
                inventory_items.nomenclature_number AS nomenclatureNumber,
                inventory_items.inventory_number AS inventoryNumber,
                inventory_items.name AS name,
                inventory_items.unit AS unit,
                inventory_items.unit_price_minor AS unitPriceMinor
         FROM inventory_items
         ${where}
         ORDER BY inventory_items.nomenclature_number, inventory_items.id`,
      )
      .all(...parameters) as InventoryTurnoverCard[];
  }

  public getCard(id: string) {
    return readCatalogOrFailure<InventoryCardDto | null>({
      sqlite: this.sqlite,
      read: () => {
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
      },
    });
  }

  public getShares(inventoryItemIds: readonly string[]) {
    return readCatalogOrFailure<readonly InventoryShareDto[]>({
      sqlite: this.sqlite,
      read: () => {
        const holdersByItem = this.readBalanceRowsByItem(inventoryItemIds);
        const prices = new Map(
          (
            this.sqlite
              .prepare(
                `SELECT id, unit_price_minor AS unitPriceMinor FROM inventory_items
                 WHERE id IN (${[...holdersByItem.keys()].map(() => '?').join(', ')})`,
              )
              .all(...holdersByItem.keys()) as { id: string; unitPriceMinor: number }[]
          ).map((row) => [row.id, row.unitPriceMinor]),
        );
        return inventoryItemIds.flatMap((inventoryItemId) =>
          this.allocateHolderValues(
            holdersByItem.get(inventoryItemId) ?? [],
            prices.get(inventoryItemId) ?? 0,
          ).map((share) => ({ inventoryItemId, ...share })),
        );
      },
    });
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
           FROM ${this.balances} AS balances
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
      InventorySearchRequest,
      | 'query'
      | 'ids'
      | 'bookId'
      | 'categoryId'
      | 'sourceId'
      | 'sheet'
      | 'locationId'
      | 'personId'
      | 'documentId'
      | 'state'
      | 'serviceState'
      | 'positiveBalanceOnly'
      | 'balanceServiceState'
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
           inventory_items.nomenclature_number AS nomenclatureNumber,
           inventory_items.inventory_number AS inventoryNumber,
           inventory_items.name,
           inventory_items.unit,
           inventory_items.unit_price_minor AS unitPriceMinor,
           inventory_items.book_id AS bookId,
           accounting_books.name AS bookName,
           inventory_item_categories.category_id AS categoryId,
           inventory_categories.name AS categoryName,
           inventory_item_sources.source_id AS sourceId,
           inventory_sources.name AS sourceName,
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
         LEFT JOIN inventory_item_sources
           ON inventory_item_sources.inventory_item_id = inventory_items.id
         LEFT JOIN inventory_sources
           ON inventory_sources.id = inventory_item_sources.source_id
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
      InventorySearchRequest,
      | 'query'
      | 'ids'
      | 'bookId'
      | 'categoryId'
      | 'sourceId'
      | 'sheet'
      | 'locationId'
      | 'personId'
      | 'documentId'
      | 'state'
      | 'positiveBalanceOnly'
      | 'balanceServiceState'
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
    if (this.balances !== 'balances') {
      // A card with no share on the date is not part of that date's selection.
      clauses.push(`inventory_items.id IN (SELECT inventory_item_id FROM ${this.balances})`);
    }
    if (query.query.length > 0) {
      clauses.push(`(
        catalog_casefold(inventory_items.nomenclature_number) LIKE catalog_casefold(?)
        OR catalog_casefold(inventory_items.inventory_number) LIKE catalog_casefold(?)
        OR catalog_casefold(inventory_items.name) LIKE catalog_casefold(?)
      )`);
      parameters.push(`%${query.query}%`, `%${query.query}%`, `%${query.query}%`);
    }
    if (query.ids !== undefined) {
      clauses.push(
        query.ids.length === 0
          ? '0 = 1'
          : `inventory_items.id IN (${query.ids.map(() => '?').join(', ')})`,
      );
      parameters.push(...query.ids);
    }
    if (query.bookId === null) {
      clauses.push('inventory_items.book_id IS NULL');
    } else if (query.bookId !== undefined) {
      clauses.push('inventory_items.book_id = ?');
      parameters.push(query.bookId);
    }
    if (query.categoryId === null) {
      clauses.push(
        'NOT EXISTS (SELECT 1 FROM inventory_item_categories WHERE inventory_item_categories.inventory_item_id = inventory_items.id)',
      );
    } else if (query.categoryId !== undefined) {
      clauses.push(
        'inventory_items.id IN (SELECT inventory_item_id FROM inventory_item_categories WHERE category_id = ?)',
      );
      parameters.push(query.categoryId);
    }
    if (query.sourceId === null) {
      clauses.push(
        'NOT EXISTS (SELECT 1 FROM inventory_item_sources WHERE inventory_item_sources.inventory_item_id = inventory_items.id)',
      );
    } else if (query.sourceId !== undefined) {
      clauses.push(
        'inventory_items.id IN (SELECT inventory_item_id FROM inventory_item_sources WHERE source_id = ?)',
      );
      parameters.push(query.sourceId);
    }
    if (query.sheet) {
      clauses.push('catalog_casefold(inventory_items.sheet) = catalog_casefold(?)');
      parameters.push(query.sheet);
    }
    if (
      query.locationId ||
      query.personId !== undefined ||
      query.positiveBalanceOnly ||
      query.balanceServiceState
    ) {
      const holder = this.holderShareConditions(query);
      const holderConditions = [
        'balances.inventory_item_id = inventory_items.id',
        'balances.quantity_milli > 0',
        ...holder.conditions,
      ];
      clauses.push(
        `EXISTS (SELECT 1 FROM ${this.balances} AS balances WHERE ${holderConditions.join(' AND ')})`,
      );
      parameters.push(...holder.parameters);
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

  /** The place, holder and storage-state conditions over a `balances` row aliased `balances` —
   * everything a holder filter means except "belongs to this card" and "is positive", which the
   * two callers (the `EXISTS` check above and a `filterOptions` count) add themselves. */
  private holderShareConditions(
    query: Pick<InventorySearchRequest, 'locationId' | 'personId' | 'balanceServiceState'>,
  ): { readonly conditions: readonly string[]; readonly parameters: readonly unknown[] } {
    const conditions: string[] = [];
    const parameters: unknown[] = [];
    if (query.locationId) {
      conditions.push('balances.location_id = ?');
      parameters.push(query.locationId);
    }
    if (query.balanceServiceState) {
      conditions.push(
        query.balanceServiceState === 'STORED'
          ? 'balances.served_since IS NULL'
          : 'balances.served_since IS NOT NULL',
      );
    }
    if (query.personId === null) {
      conditions.push('balances.responsible_person_id IS NULL');
    } else if (query.personId !== undefined) {
      conditions.push('balances.responsible_person_id = ?');
      parameters.push(query.personId);
    }
    return { conditions, parameters };
  }

  /** One dimension's options: its own filter dropped, then counted over the selection that
   * leaves — `selectInventory`, not `buildInventoryFilter` directly, so a `serviceState` filter
   * (derived from the journal, never a SQL condition) narrows the candidates the same way it
   * narrows the list. */
  private optionsFor(
    dimension: InventoryFilterDimension,
    filters: InventoryFilters,
  ): readonly InventoryFilterOptionDto[] {
    const narrowed = dropOwnFilter[dimension](filters);
    const { where, parameters } = this.selectInventory(narrowed);
    if (isReferenceDimension(dimension)) {
      return this.attributeCounts(dimension, where, parameters);
    }
    return this.holderAttributeCounts(dimension, narrowed, where, parameters);
  }

  /** Card counts of a book, category or source among the cards `where`/`parameters` select —
   * zero-count values never reach the `GROUP BY`, since a group with no row cannot exist. */
  private attributeCounts(
    dimension: ReferenceDimension,
    where: string,
    parameters: readonly unknown[],
  ): InventoryFilterOptionDto[] {
    const { column, join } = attributeReferenceColumns[dimension];
    return this.sqlite
      .prepare(
        `SELECT ${column} AS referenceId, COUNT(DISTINCT inventory_items.id) AS cardCount
         FROM inventory_items
         ${join}
         ${where}
         GROUP BY ${column}`,
      )
      .all(...parameters) as InventoryFilterOptionDto[];
  }

  /** Card counts of a location or person: shares of the cards `where`/`parameters` select, kept
   * to the holder conditions that are not this dimension's own — a card with shares in two places
   * counts under both. Join parameters precede the selection's own. */
  private holderAttributeCounts(
    dimension: HolderDimension,
    narrowed: Pick<InventorySearchRequest, 'locationId' | 'personId' | 'balanceServiceState'>,
    where: string,
    parameters: readonly unknown[],
  ): InventoryFilterOptionDto[] {
    const holder = this.holderShareConditions(narrowed);
    const joinConditions = [
      'balances.inventory_item_id = inventory_items.id',
      'balances.quantity_milli > 0',
      ...holder.conditions,
    ].join(' AND ');
    return this.sqlite
      .prepare(
        `SELECT ${holderReferenceColumns[dimension]} AS referenceId,
                COUNT(DISTINCT inventory_items.id) AS cardCount
         FROM inventory_items
         JOIN ${this.balances} AS balances ON ${joinConditions}
         ${where}
         GROUP BY ${holderReferenceColumns[dimension]}`,
      )
      .all(...holder.parameters, ...parameters) as InventoryFilterOptionDto[];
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
         FROM ${this.balances} AS balances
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
      throw new CatalogValueOverflowError();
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

  // The card groups consecutive rows by the month of operation_date, so that date leads the order.
  private readOperationHistory(inventoryId: string): InventoryOperationDto[] {
    const rows = this.sqlite
      .prepare(
        `SELECT
           operations.id,
           operations.operation_type_id AS operationTypeId,
           operation_types.name AS operationTypeName,
           operation_types.primitive,
           operations.state,
           operations.operation_date AS operationDate,
           operation_lines.quantity_milli AS quantityMilli,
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
         LEFT JOIN locations AS source_locations
           ON source_locations.id = operations.source_location_id
         LEFT JOIN responsible_people AS source_people
           ON source_people.id = operations.source_person_id
         LEFT JOIN locations AS destination_locations
           ON destination_locations.id = operations.destination_location_id
         LEFT JOIN responsible_people AS destination_people
           ON destination_people.id = operations.destination_person_id
         WHERE operation_lines.inventory_item_id = ?
         ORDER BY operations.operation_date DESC, operations.created_at DESC, operations.id DESC`,
      )
      .all(inventoryId) as Omit<InventoryOperationDto, 'basisDocuments'>[];
    const basisByOperation = selectBasisDocuments(
      this.sqlite,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({ ...row, basisDocuments: basisByOperation.get(row.id) ?? [] }));
  }

  private readDocuments(inventoryId: string): InventoryDocumentDto[] {
    const rows = this.sqlite
      .prepare(
        `
      WITH related_operations AS (
        SELECT operation_basis_documents.document_id AS documentId,
               COUNT(DISTINCT operations.id) AS operationCount,
               MAX(operations.created_at) AS latestOperationCreatedAt
        FROM operation_lines
        JOIN operations ON operations.id = operation_lines.operation_id
        JOIN operation_basis_documents ON operation_basis_documents.operation_id = operations.id
        WHERE operation_lines.inventory_item_id = ?
        GROUP BY operation_basis_documents.document_id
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
