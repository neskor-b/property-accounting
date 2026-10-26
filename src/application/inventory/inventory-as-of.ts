import { isValidCalendarDate } from '../../domain/calendar-date';
import { formatQuantityMilli } from '../../domain/quantity';
import { err, ok, type Result } from '../../domain/result';
import type {
  InventoryAsOfContradictionDto,
  InventoryAsOfPageDto,
  InventoryAsOfSearchRequest,
  InventoryExportOutcomeDto,
  InventoryFilterOptionsAsOfRequest,
  InventoryFilterOptionsDto,
} from '../../shared/inventory/contract';
import type { DocumentQueries } from '../documents/document-queries';
import type { ReferenceQuery } from '../references/reference-query';
import type { InventoryFailure } from './failures';
import {
  InventoryExport,
  sanitizeFileNameFragment,
  type InventoryExportEdition,
} from './inventory-export';
import { formatDateLabel } from './inventory-export-heading';
import { normalizeInventoryFilters, normalizeInventorySearch } from './inventory-filters';
import type { InventoryAsOfReader, InventoryFilters, InventoryHolderScope } from './ports';
import type { SpreadsheetWriter } from '../export/spreadsheet';

/** The date must be a real calendar date, not later than today. */
function checkAsOfDate(asOf: string, today: string): Result<string, InventoryFailure> {
  if (!isValidCalendarDate(asOf)) {
    return err({
      code: 'AS_OF_DATE_INVALID',
      message: 'Дата має бути календарною датою у форматі ДД.ММ.РРРР',
    });
  }
  if (asOf > today) {
    return err({
      code: 'AS_OF_DATE_IN_FUTURE',
      message: 'Залишки можна переглянути лише станом на сьогодні або раніше',
    });
  }
  return ok(asOf);
}

/** Screen reads of the catalog as of a date; never writes. */
export class InventoryAsOfQueries {
  public constructor(
    private readonly reader: InventoryAsOfReader,
    private readonly today: () => string,
  ) {}

  /**
   * Same page bounds, filters and defaults as `InventoryQueries.search`. `AS_OF_DATE_INVALID` and
   * `AS_OF_DATE_IN_FUTURE` come before any read.
   */
  public async search(
    request: InventoryAsOfSearchRequest,
  ): Promise<Result<InventoryAsOfPageDto, InventoryFailure>> {
    const date = checkAsOfDate(request.asOf, this.today());
    if (!date.ok) return date;
    const { asOf, ...search } = request;
    return this.reader.search(normalizeInventorySearch(search), asOf);
  }

  /** `InventoryQueries.filterOptions` over the balances the date's journal nets to. `AS_OF_DATE_INVALID` and `AS_OF_DATE_IN_FUTURE` come before any read. */
  public async filterOptions(
    request: InventoryFilterOptionsAsOfRequest,
  ): Promise<Result<InventoryFilterOptionsDto, InventoryFailure>> {
    const date = checkAsOfDate(request.asOf, this.today());
    if (!date.ok) return date;
    const { asOf, ...filters } = request;
    return this.reader.filterOptions(normalizeInventoryFilters(filters), asOf);
  }
}

/**
 * Exports the catalog as of a date through `InventoryExport`: the same table, with the edition
 * that names the date, the price note and the shares the journal left negative. The date is
 * checked before the destination dialog opens; the contradictions are read once for the heading.
 */
export class InventoryAsOfExport {
  public constructor(
    private readonly reader: InventoryAsOfReader,
    private readonly references: ReferenceQuery,
    private readonly writer: SpreadsheetWriter,
    private readonly documents: Pick<DocumentQueries, 'list'>,
    private readonly today: () => string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async execute(input: {
    readonly asOf: string;
    readonly filters: InventoryFilters;
    readonly holderScope: InventoryHolderScope;
    readonly chooseDestination: (suggestedFileName: string) => Promise<string | null>;
  }): Promise<Result<InventoryExportOutcomeDto, InventoryFailure>> {
    const date = checkAsOfDate(input.asOf, this.today());
    if (!date.ok) return date;
    const filters = normalizeInventoryFilters(input.filters);
    const contradictions = this.reader.contradictions(filters, date.value);
    if (!contradictions.ok) return contradictions;
    const exporter = new InventoryExport(
      { listForExport: (selection) => this.reader.listForExport(selection, date.value) },
      this.references,
      this.writer,
      this.documents,
      this.now,
      asOfEdition(date.value, contradictions.value),
    );
    return exporter.execute({
      filters,
      holderScope: input.holderScope,
      chooseDestination: input.chooseDestination,
    });
  }
}

function asOfEdition(
  asOf: string,
  contradictions: readonly InventoryAsOfContradictionDto[],
): InventoryExportEdition {
  const label = formatDateLabel(asOf);
  return {
    title: 'Залишки на дату',
    sheetName: 'Залишки на дату',
    fileName: ({ holderSuffix }) =>
      `${sanitizeFileNameFragment(`Залишки на ${label}${holderSuffix}`)}.xlsx`,
    closingLines: () => [
      `Станом на ${label}`,
      'Вартість — за поточною ціною картки',
      ...contradictions.map(
        (share) =>
          `Суперечливі дати операцій: ${share.inventoryNumber} · ${share.locationName}${
            share.personName ? ` · ${share.personName}` : ''
          } · −${formatQuantityMilli(-share.quantityMilli)}`,
      ),
    ],
  };
}
