import { readFile, stat } from 'node:fs/promises';
import readExcelFile from 'read-excel-file/node';
import type { ImportFileFailure } from '../../application/excel-import/failures';
import type { WorkbookReader, WorkbookSheet } from '../../application/excel-import/ports';
import type { ImportCell } from '../../domain/excel-import/import-cell';
import { err, ok, type Result } from '../../domain/result';
import { maxImportFileBytes } from '../../shared/excel-import/contract';

const notXlsx: ImportFileFailure = {
  code: 'IMPORT_FILE_NOT_XLSX',
  message: 'Підтримуються лише файли Excel у форматі .xlsx',
};
const tooLarge: ImportFileFailure = {
  code: 'IMPORT_FILE_TOO_LARGE',
  message: 'Файл завеликий: можна відкрити до 10 МБ',
};
const unreadable: ImportFileFailure = {
  code: 'IMPORT_FILE_UNREADABLE',
  message: 'Не вдалося прочитати файл: він пошкоджений, відсутній або недоступний',
};

/**
 * Reads every sheet of an `.xlsx` file with `read-excel-file`. Knows the file format only: it
 * refuses a wrong extension and an oversized file before reading, and any failure of the
 * library is the one `IMPORT_FILE_UNREADABLE`, never its message. Fractional number cells are
 * limited to Excel's 15 significant decimal digits to remove binary serialization tails;
 * integer identifiers and text cells are preserved. Domain precision checks still apply.
 */
export class XlsxWorkbookReader implements WorkbookReader {
  public async read(
    filePath: string,
  ): Promise<Result<readonly WorkbookSheet[], ImportFileFailure>> {
    if (!/\.xlsx$/iu.test(filePath)) return err(notXlsx);
    try {
      const info = await stat(filePath);
      if (info.size > maxImportFileBytes) return err(tooLarge);
      const sheets = await readExcelFile(await readFile(filePath));
      return ok(
        sheets.map((sheet) => ({
          name: sheet.sheet,
          rows: (sheet.data as readonly (readonly ImportCell[])[]).map((row) =>
            row.map((cell) =>
              typeof cell === 'number' && !Number.isInteger(cell)
                ? Number(cell.toPrecision(15))
                : cell,
            ),
          ),
        })),
      );
    } catch {
      return err(unreadable);
    }
  }
}
