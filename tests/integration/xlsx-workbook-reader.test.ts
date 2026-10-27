import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import writeXlsxFile from 'write-excel-file/node';
import { afterEach, describe, expect, it } from 'vitest';
import { XlsxWorkbookReader } from '../../src/infrastructure/excel-import/xlsx-workbook-reader';
import { maxImportFileBytes } from '../../src/shared/excel-import/contract';

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function tempPath(name: string): string {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-import-'));
  directories.push(directory);
  return join(directory, name);
}

const text = (value: string) => ({ value, type: String });
const number = (value: number) => ({ value, type: Number });

describe('XlsxWorkbookReader', () => {
  it('reads sheets with their rows, numbers as numbers and the rows above a heading in place', async () => {
    const path = tempPath('відомість.xlsx');
    await writeXlsxFile(
      [[text('Відомість')], [], [text('Інв. №'), text('Кількість')], [text('INV-1'), number(3)]],
      { sheet: 'Аркуш1' },
    ).toFile(path);

    const result = await new XlsxWorkbookReader().read(path);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((sheet) => sheet.name)).toEqual(['Аркуш1']);
    const rows = result.value[0]?.rows ?? [];
    expect(rows).toHaveLength(4);
    expect(rows[0]?.[0]).toBe('Відомість');
    expect(rows[2]).toEqual(['Інв. №', 'Кількість']);
    expect(rows[3]).toEqual(['INV-1', 3]);
  });

  it('keeps text identifiers as written and numbers as numbers', async () => {
    const path = tempPath('номери.xlsx');
    await writeXlsxFile(
      [
        [text('Інв. №'), text('Номенкл. №'), text('Кількість')],
        [text('000125'), text('12345678901234567890'), number(2.5)],
      ],
      { sheet: 'Аркуш1' },
    ).toFile(path);

    const result = await new XlsxWorkbookReader().read(path);

    expect(result.ok && result.value[0]?.rows[1]).toEqual(['000125', '12345678901234567890', 2.5]);
  });

  it('refuses a file that is not .xlsx', async () => {
    expect(await new XlsxWorkbookReader().read('/somewhere/a.csv')).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_FILE_NOT_XLSX' },
    });
  });

  it('refuses a file that is missing or not a workbook', async () => {
    const reader = new XlsxWorkbookReader();
    expect(await reader.read('/nonexistent-directory-property-accounting/a.xlsx')).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_FILE_UNREADABLE' },
    });
    const path = tempPath('зіпсований.xlsx');
    writeFileSync(path, 'це не книга Excel');
    expect(await reader.read(path)).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_FILE_UNREADABLE' },
    });
  });

  it('refuses a file over the size limit before reading it', async () => {
    const path = tempPath('завеликий.xlsx');
    writeFileSync(path, Buffer.alloc(maxImportFileBytes + 1));
    expect(await new XlsxWorkbookReader().read(path)).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_FILE_TOO_LARGE' },
    });
  });
});
