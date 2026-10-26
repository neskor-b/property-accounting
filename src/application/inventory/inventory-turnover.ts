import { isValidCalendarDate } from '../../domain/calendar-date';
import { err, ok, type Result } from '../../domain/result';
import type {
  InventoryExportOutcomeDto,
  InventoryFilterOptionsDto,
  InventoryTurnoverDto,
  InventoryTurnoverRequest,
} from '../../shared/inventory/contract';
import type { DocumentQueries } from '../documents/document-queries';
import type { ReferenceQuery } from '../references/reference-query';
import type { InventoryFailure } from './failures';
import { sanitizeFileNameFragment } from './inventory-export';
import {
  describeInventoryFilters,
  formatDateLabel,
  holderFilterSuffix,
} from './inventory-export-heading';
import { normalizeInventoryFilters } from './inventory-filters';
import { buildTurnoverTable } from './inventory-turnover-table';
import type {
  InventoryTurnoverFilters,
  InventoryTurnoverPeriod,
  InventoryTurnoverReader,
} from './ports';
import type { SpreadsheetWriter } from '../export/spreadsheet';

/** Both dates real calendar dates, start not after end, end not after today. */
function checkPeriod(
  request: Pick<InventoryTurnoverRequest, 'from' | 'to'>,
  today: string,
): Result<InventoryTurnoverPeriod, InventoryFailure> {
  if (!isValidCalendarDate(request.from) || !isValidCalendarDate(request.to)) {
    return err({
      code: 'TURNOVER_PERIOD_INVALID',
      message: 'Початок і кінець періоду мають бути календарними датами',
    });
  }
  if (request.from > request.to) {
    return err({
      code: 'TURNOVER_PERIOD_REVERSED',
      message: 'Початок періоду не може бути пізнішим за його кінець',
    });
  }
  if (request.to > today) {
    return err({
      code: 'TURNOVER_PERIOD_IN_FUTURE',
      message: 'Період не може закінчуватися пізніше за сьогодні',
    });
  }
  return ok({ from: request.from, to: request.to });
}

/** The card and holder filters of a request, normalized exactly as the list normalizes them. */
function filtersOf(request: InventoryTurnoverRequest): InventoryTurnoverFilters {
  const normalized = normalizeInventoryFilters({
    query: request.query,
    bookId: request.bookId,
    categoryId: request.categoryId,
    sourceId: request.sourceId,
    sheet: request.sheet,
    locationId: request.locationId,
    personId: request.personId,
    documentId: request.documentId,
    state: request.state,
  });
  return {
    query: normalized.query,
    bookId: normalized.bookId,
    categoryId: normalized.categoryId,
    sourceId: normalized.sourceId,
    sheet: normalized.sheet,
    locationId: normalized.locationId,
    personId: normalized.personId,
    documentId: normalized.documentId,
    state: normalized.state,
  };
}

/** Screen reads of the turnover statement; never writes. */
export class InventoryTurnoverQueries {
  public constructor(
    private readonly reader: InventoryTurnoverReader,
    private readonly today: () => string,
  ) {}

  /** `TURNOVER_PERIOD_*` come before any read. */
  public async search(
    request: InventoryTurnoverRequest,
  ): Promise<Result<InventoryTurnoverDto, InventoryFailure>> {
    const period = checkPeriod(request, this.today());
    if (!period.ok) return period;
    return this.reader.statement({ filters: filtersOf(request), period: period.value });
  }

  /** `InventoryQueries.filterOptions` over one period's statement. `TURNOVER_PERIOD_*` come before any read. */
  public async filterOptions(
    request: InventoryTurnoverRequest,
  ): Promise<Result<InventoryFilterOptionsDto, InventoryFailure>> {
    const period = checkPeriod(request, this.today());
    if (!period.ok) return period;
    return this.reader.filterOptions({ filters: filtersOf(request), period: period.value });
  }
}

/**
 * Writes the statement of a period to a spreadsheet through the `SpreadsheetWriter` port. The
 * period is checked and the selection read before the caller is asked for a destination, so a bad
 * period or an empty statement never opens a dialog; a cancelled dialog is a `CANCELLED` outcome.
 */
export class InventoryTurnoverExport {
  public constructor(
    private readonly reader: InventoryTurnoverReader,
    private readonly references: ReferenceQuery,
    private readonly writer: SpreadsheetWriter,
    private readonly documents: Pick<DocumentQueries, 'list'>,
    private readonly today: () => string,
  ) {}

  public async execute(input: {
    readonly request: InventoryTurnoverRequest;
    readonly chooseDestination: (suggestedFileName: string) => Promise<string | null>;
  }): Promise<Result<InventoryExportOutcomeDto, InventoryFailure>> {
    const period = checkPeriod(input.request, this.today());
    if (!period.ok) return period;
    const filters = filtersOf(input.request);
    const statement = this.reader.statement({ filters, period: period.value });
    if (!statement.ok) return statement;
    if (statement.value.items.length === 0) {
      return err({
        code: 'EXPORT_EMPTY_SELECTION',
        message: 'Немає майна для експорту за застосованими фільтрами',
      });
    }
    const suffix = await holderFilterSuffix(filters, this.references);
    if (!suffix.ok) return suffix;
    const periodLabel = `${formatDateLabel(period.value.from)} — ${formatDateLabel(period.value.to)}`;
    const destinationPath = await input.chooseDestination(
      `${sanitizeFileNameFragment(`Оборотна відомість ${periodLabel}${suffix.value}`)}.xlsx`,
    );
    if (destinationPath === null) {
      return ok({ status: 'CANCELLED' });
    }
    const described = await describeInventoryFilters({
      filters,
      references: this.references,
      documents: this.documents,
    });
    if (!described.ok) return described;
    const table = buildTurnoverTable({
      statement: statement.value,
      heading: [
        'Оборотна відомість',
        `Період: ${periodLabel}`,
        ...described.value,
        'Вартість — за поточною ціною картки',
        'Залишки на початок і кінець розподілено між тримачами за правилом списку майна; «надійшло» і «вибуло» оцінено окремо, тому в гривнях рівність може розходитись на копійку-дві',
        ...(statement.value.hasContradiction
          ? [
              'Є тримачі з від’ємним залишком: суперечливі дати операцій, вартість для них не оцінюється',
            ]
          : []),
      ],
    });
    const written = await this.writer.write({ destinationPath, table });
    if (!written.ok) return written;
    return ok({
      status: 'CREATED',
      filePath: destinationPath,
      rowCount: statement.value.items.length,
    });
  }
}
