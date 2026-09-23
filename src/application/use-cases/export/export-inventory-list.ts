import { holderMatchesFilter } from '../../../domain/inventory';
import { err, ok, type Result } from '../../../domain/result';
import type {
  InventoryExportRow,
  InventoryFilters,
  InventoryHolderDto,
  InventoryHolderScope,
  InventoryRepository,
  ReferenceQuery,
} from '../../ports/catalog-repositories';
import type {
  SpreadsheetCell,
  SpreadsheetTable,
  SpreadsheetWriteError,
  SpreadsheetWriter,
} from '../../ports/spreadsheet-writer';

export type ExportInventoryListDescription = {
  readonly suggestedFileName: string;
  readonly rowCount: number;
};

export type ExportInventoryListError =
  | SpreadsheetWriteError
  | { readonly code: 'EXPORT_EMPTY_SELECTION'; readonly message: string };

const columns: SpreadsheetTable['columns'] = [
  { title: '№ п/п', width: 6 },
  { title: 'Найменування', width: 32 },
  { title: 'Інвентарний номер', width: 18 },
  { title: 'Книга / Аркуш', width: 16 },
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

/** One comma-joined cell per holder property, deduplicated (decision 128: a person holding the
 * same card in two locations gets one row, with both locations named in one cell). */
function joinHolderNames(holders: readonly InventoryHolderDto[], name: (holder: InventoryHolderDto) => string | null): string {
  const names = new Set<string>();
  for (const holder of holders) {
    const value = name(holder);
    if (value !== null) {
      names.add(value);
    }
  }
  return [...names].join(', ');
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
    const dataRows = rows.map((row, index) => this.buildRow(row, index + 1, filters, holderScope));
    const totalValueMinor = rows.reduce(
      (sum, row) => sum + this.displayedValueMinor(row, holderScope),
      0,
    );
    // Decision 132: only the position count and the value total — quantity never sums across
    // units outside one inventory number, and the file is the worst place for an exception.
    const summaryRow: readonly SpreadsheetCell[] = [
      text(''),
      text(`Разом: ${rows.length} поз.`),
      text(''),
      text(''),
      text(''),
      text(''),
      text(''),
      money(totalValueMinor),
      text(''),
      text(''),
    ];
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
    lines.push(`Стан: ${stateHeadingLabels[filters.state ?? 'ACTIVE']}`);
    lines.push(`Станом на ${formatHeadingTimestamp(this.now())}`);
    return lines;
  }

  private displayedQuantityMilli(row: InventoryExportRow, holderScope: InventoryHolderScope): number {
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

  private buildRow(
    row: InventoryExportRow,
    position: number,
    filters: InventoryFilters,
    holderScope: InventoryHolderScope,
  ): readonly SpreadsheetCell[] {
    const holders = this.scopedHolders(row, filters, holderScope);
    return [
      text(String(position)),
      text(row.name),
      text(row.inventoryNumber),
      text(`${row.bookName ?? '—'} / ${row.sheet ?? '—'}`),
      text(row.unit),
      quantity(this.displayedQuantityMilli(row, holderScope)),
      money(row.unitPriceMinor),
      money(this.displayedValueMinor(row, holderScope)),
      text(joinHolderNames(holders, (holder) => holder.locationName)),
      text(joinHolderNames(holders, (holder) => holder.personName)),
    ];
  }
}
