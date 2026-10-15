import { err, ok, type Result } from '../../domain/result';
import type { SourceRow } from '../../domain/excel-import/statement-rows';
import { maxImportRows } from '../../shared/excel-import/contract';
import { importFailures, type ExcelImportFailure } from './failures';
import type { WorkbookReader } from './ports';

/**
 * The data rows of one sheet, numbered as Excel numbers them: the heading is row `headerRow`, the
 * first data row follows it. Refuses a missing sheet and a sheet beyond the row limit.
 */
export async function loadStatementRows(
  reader: WorkbookReader,
  source: { readonly filePath: string; readonly sheet: string; readonly headerRow: number },
): Promise<Result<readonly SourceRow[], ExcelImportFailure>> {
  const read = await reader.read(source.filePath);
  if (!read.ok) return read;
  const sheet = read.value.find((candidate) => candidate.name === source.sheet);
  if (sheet === undefined) return err(importFailures.sheetNotFound);
  const dataRows = sheet.rows.slice(source.headerRow);
  if (dataRows.length > maxImportRows) return err(importFailures.tooManyRows);
  return ok(dataRows.map((cells, position) => ({ row: source.headerRow + position + 1, cells })));
}
