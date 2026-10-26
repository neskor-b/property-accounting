import writeXlsxFile from 'write-excel-file/node';
import type { Row, SheetData } from 'write-excel-file/node';
import { err, ok, type Result } from '../../domain/result';
import { quantityScale } from '../../domain/quantity';
import type {
  SpreadsheetCell,
  SpreadsheetRow,
  SpreadsheetTable,
  SpreadsheetWriteError,
  SpreadsheetWriter,
} from '../../application/export/spreadsheet';

const KOPIYKAS_PER_HRYVNIA = 100;
const MONEY_FORMAT = '#,##0.00';
const QUANTITY_FORMAT = '#,##0.###';
const SHARE_FORMAT = '0.00%';
const COUNT_FORMAT = '#,##0';
const EMPTY_SHARE_TEXT = '—';

/**
 * Turns one scaled-integer cell into the decimal number the file shows — the single division per
 * cell the UI-boundary rule requires (CLAUDE.md §1), isolated to this one function so no other
 * line in the adapter (or anywhere upstream, in `application`) does float arithmetic.
 */
export function toSheetCell(cell: SpreadsheetCell): Row[number] {
  switch (cell.kind) {
    case 'TEXT':
      return { value: cell.value, type: String };
    case 'MONEY':
      return { value: cell.minor / KOPIYKAS_PER_HRYVNIA, type: Number, format: MONEY_FORMAT };
    case 'QUANTITY':
      return { value: cell.milli / quantityScale, type: Number, format: QUANTITY_FORMAT };
    case 'SHARE':
      return cell.whole === 0
        ? { value: EMPTY_SHARE_TEXT, type: String }
        : { value: cell.part / cell.whole, type: Number, format: SHARE_FORMAT };
    case 'COUNT':
      return { value: cell.value, type: Number, format: COUNT_FORMAT };
  }
}

function headingRow(line: string): Row {
  return [{ value: line, type: String, fontWeight: 'bold' }];
}

/** A row carrying a role is set in bold — enough to separate a position from the balances listed
 * under it without indentation tricks that a spreadsheet would treat as part of the value. */
function toSheetRow(row: SpreadsheetRow): Row {
  return row.cells.map((cell) =>
    row.role === undefined
      ? toSheetCell(cell)
      : { ...toSheetCell(cell), fontWeight: 'bold' as const },
  );
}

function toSheetData(table: SpreadsheetTable): SheetData {
  const headerRow: Row = table.columns.map((column) => ({
    value: column.title,
    type: String,
    fontWeight: 'bold',
  }));
  return [...table.heading.map(headingRow), [], headerRow, ...table.rows.map(toSheetRow)];
}

/** Knows the `.xlsx` format only: row layout, column widths, number formats. Business meaning —
 * which columns exist, what the heading says, what the summary totals — stays in the use case
 * that builds the `SpreadsheetTable` (decision 129 of the 14b design). */
export class XlsxSpreadsheetWriter implements SpreadsheetWriter {
  public async write(input: {
    readonly destinationPath: string;
    readonly table: SpreadsheetTable;
  }): Promise<Result<void, SpreadsheetWriteError>> {
    try {
      await writeXlsxFile(toSheetData(input.table), {
        sheet: input.table.sheetName,
        columns: input.table.columns.map((column) => ({ width: column.width })),
      }).toFile(input.destinationPath);
      return ok(undefined);
    } catch {
      return err({
        code: 'EXPORT_WRITE_FAILURE',
        message: 'Не вдалося записати файл: тека недоступна, немає прав або бракує місця',
      });
    }
  }
}
