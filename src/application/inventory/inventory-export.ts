import { holderMatchesFilter } from '../../domain/inventory/inventory';
import { err, ok, type Result } from '../../domain/result';
import type {
  InventoryExportOutcomeDto,
  InventoryHolderDto,
} from '../../shared/inventory/contract';
import type { DocumentDto } from '../../shared/documents/contract';
import type { DocumentQueries } from '../documents/document-queries';
import type { ReferenceQuery } from '../references/reference-query';
import type { InventoryFailure } from './failures';
import { normalizeInventoryFilters } from './inventory-filters';
import type {
  InventoryExportRow,
  InventoryAsOfReadFailure,
  InventoryFilters,
  InventoryHolderScope,
  SpreadsheetCell,
  SpreadsheetRow,
  SpreadsheetTable,
  SpreadsheetWriter,
} from './ports';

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

export function sanitizeFileNameFragment(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, ' ').trim();
}

/**
 * What distinguishes one export from another over the same table: the first heading line, the
 * sheet name, the suggested file name and the heading lines that close the filter lines.
 * `holderSuffix` is « — <holder names>» or empty.
 */
export type InventoryExportEdition = {
  readonly title: string;
  readonly sheetName: string;
  readonly fileName: (input: { readonly holderSuffix: string; readonly now: Date }) => string;
  readonly closingLines: (now: Date) => readonly string[];
};

/** The edition of the catalog list: today's date in the file name, a generated-at closing line. */
export const inventoryListEdition: InventoryExportEdition = {
  title: 'Перелік майна',
  sheetName: 'Перелік майна',
  fileName: ({ holderSuffix, now }) =>
    `${sanitizeFileNameFragment(`Перелік майна${holderSuffix}`)} — ${now.toISOString().slice(0, 10)}.xlsx`,
  closingLines: (now) => [`Станом на ${formatHeadingTimestamp(now)}`],
};

/**
 * Reads the inventory catalog through `InventoryReader.listForExport` — the exact selection
 * `search` would page through, under the same filter normalization — and writes it to a spreadsheet
 * via the format-agnostic `SpreadsheetWriter` port (decision 129). One entry point: the selection is
 * checked before the caller is asked for a destination, so an empty selection never opens a dialog.
 * The `edition` names the title, file name and closing heading lines; the table is the same.
 */
export class InventoryExport {
  public constructor(
    private readonly reader: {
      listForExport(
        filters: InventoryFilters,
      ): Result<readonly InventoryExportRow[], InventoryAsOfReadFailure>;
    },
    private readonly references: ReferenceQuery,
    private readonly writer: SpreadsheetWriter,
    private readonly documents: Pick<DocumentQueries, 'list'>,
    private readonly now: () => Date = () => new Date(),
    private readonly edition: InventoryExportEdition = inventoryListEdition,
  ) {}

  /**
   * `EXPORT_EMPTY_SELECTION` comes before `chooseDestination` is called (decision 133: the button
   * in the renderer only gives quick feedback). `chooseDestination` returns `null` when the clerk
   * cancels, which is a `CANCELLED` outcome, not a failure.
   */
  public async execute(input: {
    readonly filters: InventoryFilters;
    readonly holderScope: InventoryHolderScope;
    readonly chooseDestination: (suggestedFileName: string) => Promise<string | null>;
  }): Promise<Result<InventoryExportOutcomeDto, InventoryFailure>> {
    const filters = normalizeInventoryFilters(input.filters);
    const selection = this.reader.listForExport(filters);
    if (!selection.ok) return selection;
    const rows = selection.value;
    if (rows.length === 0) {
      return err({
        code: 'EXPORT_EMPTY_SELECTION',
        message: 'Немає майна для експорту за застосованими фільтрами',
      });
    }
    const suggested = await this.suggestFileName(filters);
    if (!suggested.ok) return suggested;
    const destinationPath = await input.chooseDestination(suggested.value);
    if (destinationPath === null) {
      return ok({ status: 'CANCELLED' });
    }
    const table = await this.buildTable(rows, filters, input.holderScope);
    if (!table.ok) return table;
    const written = await this.writer.write({ destinationPath, table: table.value });
    if (!written.ok) return written;
    return ok({ status: 'CREATED', filePath: destinationPath, rowCount: rows.length });
  }

  private async suggestFileName(
    filters: InventoryFilters,
  ): Promise<Result<string, InventoryFailure>> {
    const holderNames = await this.resolveHolderFilterNames(filters);
    if (!holderNames.ok) return holderNames;
    const suffix = holderNames.value.length > 0 ? ` — ${holderNames.value.join(', ')}` : '';
    return ok(this.edition.fileName({ holderSuffix: suffix, now: this.now() }));
  }

  private async resolveHolderFilterNames(
    filters: InventoryFilters,
  ): Promise<Result<readonly string[], InventoryFailure>> {
    const names: string[] = [];
    if (filters.locationId) {
      const location = await this.references.get('LOCATION', filters.locationId);
      if (!location.ok) return location;
      if (location.value) {
        names.push(location.value.name);
      }
    }
    if (filters.personId) {
      const person = await this.references.get('RESPONSIBLE_PERSON', filters.personId);
      if (!person.ok) return person;
      if (person.value) {
        names.push(person.value.name);
      }
    }
    return ok(names);
  }

  private async buildTable(
    rows: readonly InventoryExportRow[],
    filters: InventoryFilters,
    holderScope: InventoryHolderScope,
  ): Promise<Result<SpreadsheetTable, InventoryFailure>> {
    const heading = await this.buildHeading(filters);
    if (!heading.ok) return heading;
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
    return ok({
      sheetName: this.edition.sheetName,
      heading: heading.value,
      columns,
      rows: [...dataRows, summaryRow],
    });
  }

  private async buildHeading(
    filters: InventoryFilters,
  ): Promise<Result<readonly string[], InventoryFailure>> {
    const lines: string[] = [this.edition.title];
    if (filters.bookId) {
      const book = await this.references.get('ACCOUNTING_BOOK', filters.bookId);
      if (!book.ok) return book;
      if (book.value) {
        lines.push(`Книга обліку: ${book.value.name}`);
      }
    }
    if (filters.sheet) {
      lines.push(`Аркуш: ${filters.sheet}`);
    }
    if (filters.categoryId) {
      const category = await this.references.get('INVENTORY_CATEGORY', filters.categoryId);
      if (!category.ok) return category;
      if (category.value) {
        lines.push(`Категорія: ${category.value.name}`);
      }
    }
    if (filters.locationId) {
      const location = await this.references.get('LOCATION', filters.locationId);
      if (!location.ok) return location;
      if (location.value) {
        lines.push(`Місце зберігання: ${location.value.name}`);
      }
    }
    if (filters.personId) {
      const person = await this.references.get('RESPONSIBLE_PERSON', filters.personId);
      if (!person.ok) return person;
      if (person.value) {
        lines.push(`Відповідальна особа: ${person.value.name}`);
      }
    }
    if (filters.documentId) {
      const page = await this.documents.list({
        query: '',
        ids: [filters.documentId],
        limit: 1,
        offset: 0,
      });
      if (!page.ok) return page;
      const document = page.value.items[0];
      if (document) {
        lines.push(`Документ: ${documentHeadingLabel(document)}`);
      }
    }
    lines.push(`Стан: ${stateHeadingLabels[filters.state ?? 'ACTIVE']}`);
    if (filters.serviceState) {
      lines.push(`Експлуатація: ${serviceStateHeadingLabels[filters.serviceState]}`);
    }
    lines.push(...this.edition.closingLines(this.now()));
    return ok(lines);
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
