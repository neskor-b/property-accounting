import { cellText, type ImportCell } from '../../domain/excel-import/import-cell';
import { suggestMapping } from '../../domain/excel-import/import-fields';
import { err, ok, type Result } from '../../domain/result';
import {
  maxHeaderRow,
  maxImportRows,
  sampleRowCount,
  type ImportOpenedFileDto,
} from '../../shared/excel-import/contract';
import { importFailures, type ExcelImportFailure } from './failures';
import type { WorkbookReader } from './ports';

/** The first row, among the first `maxHeaderRow`, with at least two filled cells: a title row has one. */
function guessHeaderRow(rows: readonly (readonly ImportCell[])[]): number {
  const filled = (row: readonly ImportCell[]): number =>
    row.filter((cell) => cellText(cell) !== '').length;
  const candidates = rows.slice(0, maxHeaderRow);
  const likely = candidates.findIndex((row) => filled(row) >= 2);
  if (likely >= 0) return likely + 1;
  const any = candidates.findIndex((row) => filled(row) >= 1);
  return any >= 0 ? any + 1 : 1;
}

function fileNameOf(filePath: string): string {
  return filePath.split(/[\\/]/u).pop() ?? filePath;
}

/**
 * Describes an open file for the mapping screen: its sheets, the heading row (guessed unless the
 * user named one), the headings, a few sample rows as text and the mapping the headings suggest.
 * Reading only; the dialog and the allowlist of chosen files belong to `main`.
 */
export class ExcelImportInspection {
  public constructor(private readonly reader: WorkbookReader) {}

  public async inspect(input: {
    readonly filePath: string;
    readonly sheet: string | null;
    readonly headerRow: number | null;
  }): Promise<Result<ImportOpenedFileDto, ExcelImportFailure>> {
    const read = await this.reader.read(input.filePath);
    if (!read.ok) return read;
    const sheets = read.value;
    const chosen =
      input.sheet === null
        ? (sheets.find((sheet) => sheet.rows.length > 0) ?? sheets[0])
        : sheets.find((sheet) => sheet.name === input.sheet);
    if (chosen === undefined) {
      return err(
        input.sheet === null ? importFailures.fileUnreadable : importFailures.sheetNotFound,
      );
    }
    const headerRow = input.headerRow ?? guessHeaderRow(chosen.rows);
    if (chosen.rows.length - headerRow > maxImportRows) return err(importFailures.tooManyRows);

    const heading = chosen.rows[headerRow - 1] ?? [];
    const samples = chosen.rows.slice(headerRow, headerRow + sampleRowCount);
    const width = Math.max(heading.length, ...samples.map((row) => row.length));
    const columns = Array.from({ length: width }, (_, column) => column);
    const headers = columns.map((column) => cellText(heading[column]) || `Колонка ${column + 1}`);
    return ok({
      status: 'OPENED',
      filePath: input.filePath,
      fileName: fileNameOf(input.filePath),
      sheets: sheets.map((sheet) => ({ name: sheet.name, rowCount: sheet.rows.length })),
      sheet: chosen.name,
      headerRow,
      headers,
      sampleRows: samples.map((row) => columns.map((column) => cellText(row[column]))),
      suggestedMapping: suggestMapping(headers),
    });
  }
}
