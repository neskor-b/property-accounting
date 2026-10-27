import { readFile, stat } from 'node:fs/promises';
import readExcelFile from 'read-excel-file/node';
import type { ImportFileFailure } from '../../application/excel-import/failures';
import type { WorkbookReader, WorkbookSheet } from '../../application/excel-import/ports';
import type { ExactNumberCell, ImportCell } from '../../domain/excel-import/import-cell';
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
 * A number cell as the file stores it: a plain number when its shortest form is the stored text,
 * otherwise the value together with that text, so a card number is never rebuilt from a float.
 * Text that is not a number at all stays text.
 */
function numberCell(stored: string): number | ExactNumberCell | string {
  const value = Number(stored);
  if (Number.isNaN(value)) return stored;
  return String(value) === stored ? value : { value, text: stored };
}

/**
 * Reads every sheet of an `.xlsx` file with `read-excel-file`. Knows the file format only: it
 * refuses a wrong extension and an oversized file before reading, and any failure of the
 * library is the one `IMPORT_FILE_UNREADABLE`, never its message.
 */
export class XlsxWorkbookReader implements WorkbookReader {
  public async read(
    filePath: string,
  ): Promise<Result<readonly WorkbookSheet[], ImportFileFailure>> {
    if (!/\.xlsx$/iu.test(filePath)) return err(notXlsx);
    try {
      const info = await stat(filePath);
      if (info.size > maxImportFileBytes) return err(tooLarge);
      const sheets = await readExcelFile(await readFile(filePath), { parseNumber: numberCell });
      return ok(
        sheets.map((sheet) => ({
          name: sheet.sheet,
          rows: sheet.data as readonly (readonly ImportCell[])[],
        })),
      );
    } catch {
      return err(unreadable);
    }
  }
}
