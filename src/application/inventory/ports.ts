import type { InventoryDetailsInput } from '../../domain/inventory/inventory';
import type {
  BalanceQuantityRangeError,
  InconsistentJournalError,
} from '../../domain/operations/balance-stages';
import type { Result } from '../../domain/result';
import type { PageDto } from '../../shared/page';

import type {
  InventoryAsOfContradictionDto,
  InventoryAsOfPageDto,
  InventoryCardDto,
  InventoryShareDto,
  InventoryExportListRequest,
  InventoryFilterOptionsDto,
  InventoryHolderDto,
  InventorySearchRequest,
  InventoryTurnoverDto,
  InventorySummaryDto,
} from '../../shared/inventory/contract';
import type { InventoryReadFailure } from './failures';

/** A search whose page bounds and default state `InventoryQueries` has already fixed. */
export type InventoryListQuery = InventorySearchRequest & {
  readonly limit: number;
  readonly offset: number;
  readonly state: 'ACTIVE' | 'ARCHIVED' | 'ALL';
};

/**
 * The whole filtered selection: `InventorySearchRequest` without pagination or the point-lookup
 * `ids` filter. An export reads the selection, never a page or a specific set of cards.
 */
export type InventoryFilters = Omit<InventorySearchRequest, 'limit' | 'offset' | 'ids' | 'sort'>;

/** Which balance an export shows once a holder filter is applied: the holder's or the card's total. */
export type InventoryHolderScope = InventoryExportListRequest['holderScope'];

/**
 * A card's summary plus its full holder distribution: an export lists every holder under the
 * `TOTAL` scope, not only the ones a holder filter narrows to.
 */
export type InventoryExportRow = InventorySummaryDto & {
  readonly holders: readonly InventoryHolderDto[];
};

/** The reference books a card may name; each is checked when newly chosen. */
export type CardReferenceKind = 'ACCOUNTING_BOOK' | 'INVENTORY_CATEGORY' | 'INVENTORY_SOURCE';

/** A card's own data: requisites plus category and source. */
export type InventoryCardRecord = InventoryDetailsInput & {
  readonly categoryId: string | null;
  readonly sourceId: string | null;
};

/** What a command needs to know about a stored card before it changes it. */
export type StoredInventoryCard = {
  readonly bookId: string | null;
  readonly categoryId: string | null;
  readonly sourceId: string | null;
  readonly totalQuantityMilli: number;
};

/**
 * Every write of a card's own data — requisites, category, source and the archive flag — takes the
 * transaction its command opened, so one business operation is one commit. Its reads serve the
 * checks inside that transaction.
 */
export interface InventoryCardWriter<Transaction> {
  /** Active and archived cards alike: an inventory number is never reused. */
  inventoryNumberTaken(
    transaction: Transaction,
    input: { readonly inventoryNumber: string; readonly exceptId: string | null },
  ): boolean;
  /** `null` — there is no such card. */
  findCard(transaction: Transaction, input: { readonly id: string }): StoredInventoryCard | null;
  /** `null` — there is no such record. */
  findReference(
    transaction: Transaction,
    input: { readonly kind: CardReferenceKind; readonly id: string },
  ): { readonly isActive: boolean } | null;
  insert(
    transaction: Transaction,
    input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string },
  ): void;
  /** `false` — there is no such card, nothing was written. */
  update(
    transaction: Transaction,
    input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string },
  ): boolean;
  /** `false` — there is no such card, nothing was written. */
  archive(
    transaction: Transaction,
    input: { readonly id: string; readonly timestamp: string },
  ): boolean;
}

/** The pair a manual association names. */
export type InventoryDocumentLink = {
  readonly inventoryItemId: string;
  readonly documentId: string;
};

/** Writes the manual associations between cards and documents; they never move property. */
export interface InventoryDocumentWriter<Transaction> {
  inventoryExists(transaction: Transaction, input: { readonly id: string }): boolean;
  documentExists(transaction: Transaction, input: { readonly id: string }): boolean;
  /** Attaching an already attached pair changes nothing. */
  attach(transaction: Transaction, input: InventoryDocumentLink): void;
  detach(transaction: Transaction, input: InventoryDocumentLink): void;
}

/** Screen and export reads of the catalog. */
export interface InventoryReader {
  search(query: InventoryListQuery): Result<PageDto<InventorySummaryDto>, InventoryReadFailure>;
  /** `null` in the value — there is no such card. */
  getCard(id: string): Result<InventoryCardDto | null, InventoryReadFailure>;
  /**
   * The current shares (positive balances) of the given cards in one read, without any history.
   * A card that is unknown or holds nothing contributes no share.
   */
  getShares(
    inventoryItemIds: readonly string[],
  ): Result<readonly InventoryShareDto[], InventoryReadFailure>;
  /**
   * The whole filtered selection, unpaginated. It shares `search`'s filter and holder-total
   * semantics exactly, so the file and the list never disagree on what «under this filter» means.
   */
  listForExport(
    filters: InventoryFilters,
  ): Result<readonly InventoryExportRow[], InventoryReadFailure>;
  /**
   * How many cards each occurring value of each reference-backed field (book, category, source,
   * location, person) would leave in this same selection, that field's own filter excluded. The
   * filter panel narrows its own options to what the list would actually show.
   */
  filterOptions(filters: InventoryFilters): Result<InventoryFilterOptionsDto, InventoryReadFailure>;
}

/** What a read as of a date can fail with: storage, an overflowing total, or a journal that
 * cannot be turned into balances. */
export type InventoryAsOfReadFailure =
  InventoryReadFailure | InconsistentJournalError | BalanceQuantityRangeError;

/**
 * The catalog as of a date: the same selection, filters and holder totals as `InventoryReader`,
 * over the balances the journal's posted operations dated up to `asOf` (inclusive) net to. Shares
 * that net to a negative quantity are not part of the selection; `contradictions` names them.
 */
export interface InventoryAsOfReader {
  search(
    query: InventoryListQuery,
    asOf: string,
  ): Result<InventoryAsOfPageDto, InventoryAsOfReadFailure>;
  listForExport(
    filters: InventoryFilters,
    asOf: string,
  ): Result<readonly InventoryExportRow[], InventoryAsOfReadFailure>;
  /** Narrowed only by the holder filters, never by the card filters. */
  contradictions(
    filters: Pick<InventoryFilters, 'locationId' | 'personId'>,
    asOf: string,
  ): Result<readonly InventoryAsOfContradictionDto[], InventoryAsOfReadFailure>;
  /** `InventoryReader.filterOptions` over the balances the date's journal nets to. */
  filterOptions(
    filters: InventoryFilters,
    asOf: string,
  ): Result<InventoryFilterOptionsDto, InventoryAsOfReadFailure>;
}

/** The card-level and holder filters of a turnover statement; there is no service-state filter. */
export type InventoryTurnoverFilters = Omit<InventoryFilters, 'serviceState'>;

/** Calendar dates `YYYY-MM-DD`, both inclusive. */
export type InventoryTurnoverPeriod = { readonly from: string; readonly to: string };

/** What a statement needs of a card besides its turnover. */
export type InventoryTurnoverCard = {
  readonly id: string;
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
};

/**
 * The turnover of a period from the journal. Cards are selected by the card-level filters
 * exactly as the list selects them; the place and person filters select holder rows, not cards.
 */
export interface InventoryTurnoverReader {
  statement(input: {
    readonly filters: InventoryTurnoverFilters;
    readonly period: InventoryTurnoverPeriod;
  }): Result<InventoryTurnoverDto, InventoryAsOfReadFailure>;
  /**
   * `InventoryReader.filterOptions` over one period's statement: how many cards each occurring
   * value of book, category, source, location or person would leave in that period's result, that
   * field's own filter excluded. A value with no card — `referenceId === null` included — is left
   * out; the turnover screen has no «Не зазначено» / «Не закріплено» option.
   */
  filterOptions(input: {
    readonly filters: InventoryTurnoverFilters;
    readonly period: InventoryTurnoverPeriod;
  }): Result<InventoryFilterOptionsDto, InventoryAsOfReadFailure>;
}

/**
 * A cell's business type, not its Excel type. Deciding *how many decimals* and *what unit* a
 * number carries is a business rule (money vs. quantity), so the use case states it; deciding how
 * that becomes a spreadsheet number format is the adapter's job (decision 130 of the 14b design —
 * kopiykas and quantity-milli become decimals once, in the adapter, never in `application`).
 */
export type SpreadsheetCell =
  | { readonly kind: 'TEXT'; readonly value: string }
  | { readonly kind: 'MONEY'; readonly minor: number }
  | { readonly kind: 'QUANTITY'; readonly milli: number };

/**
 * A row's structural role, not its styling: `GROUP` owns the rows written beneath it, `TOTAL`
 * closes the table. How a role reads in the file — weight, a rule, indentation — is the adapter's
 * call, the same division of labour decision 129 draws for everything else in this port.
 */
export type SpreadsheetRowRole = 'GROUP' | 'TOTAL';

export type SpreadsheetRow = {
  readonly cells: readonly SpreadsheetCell[];
  readonly role?: SpreadsheetRowRole;
};

export type SpreadsheetTable = {
  readonly sheetName: string;
  /** Free-text lines above the table — filters applied, timestamp. One string per printed line. */
  readonly heading: readonly string[];
  readonly columns: readonly { readonly title: string; readonly width: number }[];
  readonly rows: readonly SpreadsheetRow[];
};

export type SpreadsheetWriteError = {
  readonly code: 'EXPORT_WRITE_FAILURE';
  readonly message: string;
};

/**
 * Knows a table, never "майно" (decision 129): the next export in this application reuses this
 * port and its adapter without a new one, because nothing here names an inventory concept.
 */
export interface SpreadsheetWriter {
  write(input: {
    readonly destinationPath: string;
    readonly table: SpreadsheetTable;
  }): Promise<Result<void, SpreadsheetWriteError>>;
}
