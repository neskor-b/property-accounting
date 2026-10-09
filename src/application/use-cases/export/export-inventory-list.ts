import { holderMatchesFilter } from '../../../domain/inventory';
import { err, ok, type Result } from '../../../domain/result';
import type {
  InventoryExportRow,
  InventoryFilters,
  InventoryHolderDto,
  InventoryHolderScope,
  InventoryRepository,
} from '../../ports/catalog-repositories';
import type { DocumentQueries } from '../../documents/document-queries';
import type { ReferenceQuery } from '../../references/reference-query';
import { CatalogQueryError } from '../../ports/catalog-repositories';
import type { DocumentDto } from '../../../shared/documents/contract';
import type {
  SpreadsheetCell,
  SpreadsheetRow,
  SpreadsheetTable,
  SpreadsheetWriteError,
  SpreadsheetWriter,
} from '../../ports/spreadsheet-writer';

export type ExportInventoryListDescription = {
  readonly suggestedFileName: string;
  readonly rowCount: number;
};

export type ExportInventoryListError =
  SpreadsheetWriteError | { readonly code: 'EXPORT_EMPTY_SELECTION'; readonly message: string };

const columns: SpreadsheetTable['columns'] = [
  { title: '№ п/п', width: 6 },
  { title: 'Найменування', width: 32 },
  { title: 'Інвентарний номер', width: 18 },
  { title: 'Книга / Аркуш', width: 16 },
  { title: 'Категорія', width: 20 },
  { title: 'Експлуатація', width: 24 },
  { title: 'Одиниця', width: 10 },
  { title: 'Кількість', width: 12 },
  { title: 'Ціна за одиницю', width: 14 },
  { title: 'Вартість', width: 14 },
  { title: 'Місце зберігання', width: 24 },
  { title: 'Відповідальна особа', width: 24 },
];

const stateHeadingLabels = {
  ACTIVE: 'активні',
  ARCHIVED: 'архівні',
  ALL: 'усі',
} as const;

const serviceStateHeadingLabels = {
  STORED: 'на зберіганні',
  PARTIAL: 'частково в експлуатації',
  IN_SERVICE: 'в експлуатації',
} as const;

function text(value: string): SpreadsheetCell {
  return { kind: 'TEXT', value };
}

function money(minor: number): SpreadsheetCell {
  return { kind: 'MONEY', minor };
}

function quantity(milli: number): SpreadsheetCell {
  return { kind: 'QUANTITY', milli };
}

function formatHeadingTimestamp(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return (
    `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ` +
    `${pad(now.getHours())}:${pad(now.getMinutes())}`
  );
}

/** §8.1 already names a balance with no responsible person this way; the file reuses the term
 * rather than inventing a second one for the same thing. */
const unassignedPersonLabel = 'Не закріплено';

/** A card with no balance at all: the row exists, but there is no holder to name. */
const unknownHolderLabel = '—';

/** One written row: a card's details plus the numbers of exactly one share (decision 137). */
type ExportLine = {
  readonly locationName: string;
  readonly personName: string;
  readonly serviceText: string;
  readonly quantityMilli: number;
  readonly valueMinor: number;
};

/** The same label the document field and the filter chip show (§8.2). */
function documentHeadingLabel(
  document: Pick<DocumentDto, 'documentTypeName' | 'number' | 'documentDate'>,
): string {
  const label = `${document.documentTypeName} · ${document.number ?? 'Без номера'}`;
  return document.documentDate ? `${label} · ${document.documentDate}` : label;
}

function sanitizeFileNameFragment(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, ' ').trim();
}

/**
 * Reads the inventory catalog through `InventoryRepository.listForExport` — the exact selection
 * `search` (14a) would page through, under the same `buildInventoryFilter` — and writes it to a
 * spreadsheet via the format-agnostic `SpreadsheetWriter` port (decision 129). Two entry points,
 * command and query kept apart (decision 136): `describe` names the file and counts rows before a
 * native save dialog opens in `main`; `execute` writes it after a destination is chosen.
 */
export class ExportInventoryList {
  public constructor(
    private readonly repository: Pick<InventoryRepository, 'listForExport'>,
    private readonly references: ReferenceQuery,
    private readonly writer: SpreadsheetWriter,
    private readonly documents: Pick<DocumentQueries, 'list'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async describe(input: {
    readonly filters: InventoryFilters;
  }): Promise<ExportInventoryListDescription> {
    const rows = await this.repository.listForExport(input.filters);
    return {
      suggestedFileName: await this.suggestFileName(input.filters),
      rowCount: rows.length,
    };
  }

  public async execute(input: {
    readonly filters: InventoryFilters;
    readonly holderScope: InventoryHolderScope;
    readonly destinationPath: string;
  }): Promise<Result<{ readonly rowCount: number }, ExportInventoryListError>> {
    const rows = await this.repository.listForExport(input.filters);
    if (rows.length === 0) {
      return err({
        code: 'EXPORT_EMPTY_SELECTION',
        message: 'Немає майна для експорту за застосованими фільтрами',
      });
    }
    const table = await this.buildTable(rows, input.filters, input.holderScope);
    const written = await this.writer.write({ destinationPath: input.destinationPath, table });
    if (!written.ok) {
      return written;
    }
    return ok({ rowCount: rows.length });
  }

  private async suggestFileName(filters: InventoryFilters): Promise<string> {
    const holderNames = await this.resolveHolderFilterNames(filters);
    const suffix = holderNames.length > 0 ? ` — ${holderNames.join(', ')}` : '';
    const dateLabel = this.now().toISOString().slice(0, 10);
    return `${sanitizeFileNameFragment(`Перелік майна${suffix}`)} — ${dateLabel}.xlsx`;
  }

  private async resolveHolderFilterNames(filters: InventoryFilters): Promise<readonly string[]> {
    const names: string[] = [];
    if (filters.locationId) {
      const location = await this.references.get('LOCATION', filters.locationId);
      if (location) {
        names.push(location.name);
      }
    }
    if (filters.personId) {
      const person = await this.references.get('RESPONSIBLE_PERSON', filters.personId);
      if (person) {
        names.push(person.name);
      }
    }
    return names;
  }

  private async buildTable(
    rows: readonly InventoryExportRow[],
    filters: InventoryFilters,
    holderScope: InventoryHolderScope,
  ): Promise<SpreadsheetTable> {
    const heading = await this.buildHeading(filters);
    const dataRows: SpreadsheetRow[] = [];
    let totalValueMinor = 0;
    rows.forEach((row, index) => {
      const lines = this.exportLines(row, filters, holderScope);
      // A breakdown of one is not a breakdown: a card standing on a single balance in this
      // selection stays one row, so a list filtered by person — where that is nearly always the
      // case — does not double in length for nothing.
      if (lines.length === 1) {
        dataRows.push({ cells: this.buildCombinedRow(row, index + 1, lines[0]) });
      } else {
        dataRows.push({ cells: this.buildPositionRow(row, index + 1, lines), role: 'GROUP' });
        for (const line of lines) {
          dataRows.push({ cells: this.buildHolderRow(line) });
        }
      }
      // Only the leaves are summed. A position row carries the same money again, and adding it
      // would count every split card twice.
      for (const line of lines) {
        totalValueMinor += line.valueMinor;
      }
    });
    // Decision 132: only the position count and the value total — quantity never sums across
    // units outside one inventory number, and the file is the worst place for an exception.
    const summaryRow: SpreadsheetRow = {
      role: 'TOTAL',
      cells: [
        text(''),
        text(`Разом: ${rows.length} поз.`),
        text(''),
        text(''),
        text(''),
        text(''),
        text(''),
        text(''),
        text(''),
        money(totalValueMinor),
        text(''),
        text(''),
      ],
    };
    return {
      sheetName: 'Перелік майна',
      heading,
      columns,
      rows: [...dataRows, summaryRow],
    };
  }

  private async buildHeading(filters: InventoryFilters): Promise<readonly string[]> {
    const lines: string[] = ['Перелік майна'];
    if (filters.bookId) {
      const book = await this.references.get('ACCOUNTING_BOOK', filters.bookId);
      if (book) {
        lines.push(`Книга обліку: ${book.name}`);
      }
    }
    if (filters.sheet) {
      lines.push(`Аркуш: ${filters.sheet}`);
    }
    if (filters.categoryId) {
      const category = await this.references.get('INVENTORY_CATEGORY', filters.categoryId);
      if (category) {
        lines.push(`Категорія: ${category.name}`);
      }
    }
    if (filters.locationId) {
      const location = await this.references.get('LOCATION', filters.locationId);
      if (location) {
        lines.push(`Місце зберігання: ${location.name}`);
      }
    }
    if (filters.personId) {
      const person = await this.references.get('RESPONSIBLE_PERSON', filters.personId);
      if (person) {
        lines.push(`Відповідальна особа: ${person.name}`);
      }
    }
    if (filters.documentId) {
      const page = await this.documents.list({
        query: '',
        ids: [filters.documentId],
        limit: 1,
        offset: 0,
      });
      if (!page.ok) {
        throw new CatalogQueryError('STORAGE_FAILURE', page.error.message);
      }
      const document = page.value.items[0];
      if (document) {
        lines.push(`Документ: ${documentHeadingLabel(document)}`);
      }
    }
    lines.push(`Стан: ${stateHeadingLabels[filters.state ?? 'ACTIVE']}`);
    if (filters.serviceState) {
      lines.push(`Експлуатація: ${serviceStateHeadingLabels[filters.serviceState]}`);
    }
    lines.push(`Станом на ${formatHeadingTimestamp(this.now())}`);
    return lines;
  }

  private displayedQuantityMilli(
    row: InventoryExportRow,
    holderScope: InventoryHolderScope,
  ): number {
    return holderScope === 'HOLDER' && row.holderQuantityMilli !== null
      ? row.holderQuantityMilli
      : row.totalQuantityMilli;
  }

  private displayedValueMinor(row: InventoryExportRow, holderScope: InventoryHolderScope): number {
    return holderScope === 'HOLDER' && row.holderValueMinor !== null
      ? row.holderValueMinor
      : row.totalValueMinor;
  }

  /** Under `HOLDER` scope the location/person cells list only the holders the applied filter
   * matches; under `TOTAL` they list every holder of the card (14b plan note 1). */
  private scopedHolders(
    row: InventoryExportRow,
    filters: InventoryFilters,
    holderScope: InventoryHolderScope,
  ): readonly InventoryHolderDto[] {
    if (holderScope !== 'HOLDER' || row.holderQuantityMilli === null) {
      return row.holders;
    }
    return row.holders.filter((holder) => holderMatchesFilter(holder, filters));
  }

  /**
   * Decision 137, which supersedes 128: one written row per balance, not per card. Joining the
   * holders into one cell lost the pairing — a card standing on three holders printed three
   * locations in one cell and three people in another, and nothing in the file could say who held
   * what, or how much. A card with no balance at all still gets its single row: dropping it would
   * make the «усі картки» selection stop being a list of all cards.
   */
  private exportLines(
    row: InventoryExportRow,
    filters: InventoryFilters,
    holderScope: InventoryHolderScope,
  ): readonly ExportLine[] {
    const holders = this.scopedHolders(row, filters, holderScope);
    if (holders.length === 0) {
      return [
        {
          locationName: unknownHolderLabel,
          personName: unknownHolderLabel,
          serviceText: '',
          quantityMilli: this.displayedQuantityMilli(row, holderScope),
          valueMinor: this.displayedValueMinor(row, holderScope),
        },
      ];
    }
    return holders.map((holder) => ({
      locationName: holder.locationName,
      personName: holder.personName ?? unassignedPersonLabel,
      serviceText: holder.serviceText,
      quantityMilli: holder.quantityMilli,
      valueMinor: holder.valueMinor,
    }));
  }

  /**
   * Decision 138, which revises 137: a card split across several balances is written as a
   * position row carrying its own subtotal, followed by one row per balance. The flat version
   * repeated the card's details on every row and read as unrelated duplicates of the same
   * inventory number; the two levels say what the flat file could not — this is the position,
   * and this is how it is spread.
   */
  private buildPositionRow(
    row: InventoryExportRow,
    position: number,
    lines: readonly ExportLine[],
  ): readonly SpreadsheetCell[] {
    // Summing quantity inside one inventory number is the one place §8.1 allows it: one card,
    // one unit of measure.
    const quantityMilli = lines.reduce((sum, line) => sum + line.quantityMilli, 0);
    const valueMinor = lines.reduce((sum, line) => sum + line.valueMinor, 0);
    return [
      text(String(position)),
      text(row.name),
      text(row.inventoryNumber),
      text(`${row.bookName ?? '—'} / ${row.sheet ?? '—'}`),
      text(row.categoryName ?? '—'),
      text(row.serviceStateText),
      text(row.unit),
      quantity(quantityMilli),
      money(row.unitPriceMinor),
      money(valueMinor),
      text(''),
      text(''),
    ];
  }

  /** A share under its position row: only what differs between the shares is filled in. */
  private buildHolderRow(line: ExportLine): readonly SpreadsheetCell[] {
    return [
      text(''),
      text(''),
      text(''),
      text(''),
      text(''),
      text(line.serviceText),
      text(''),
      quantity(line.quantityMilli),
      text(''),
      money(line.valueMinor),
      text(line.locationName),
      text(line.personName),
    ];
  }

  /** A card whose selection holds a single balance: position and holder in one row. */
  private buildCombinedRow(
    row: InventoryExportRow,
    position: number,
    line: ExportLine,
  ): readonly SpreadsheetCell[] {
    return [
      text(String(position)),
      text(row.name),
      text(row.inventoryNumber),
      text(`${row.bookName ?? '—'} / ${row.sheet ?? '—'}`),
      text(row.categoryName ?? '—'),
      text(row.serviceStateText),
      text(row.unit),
      quantity(line.quantityMilli),
      money(row.unitPriceMinor),
      money(line.valueMinor),
      text(line.locationName),
      text(line.personName),
    ];
  }
}
