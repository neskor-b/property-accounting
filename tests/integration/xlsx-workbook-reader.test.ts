import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import writeXlsxFile from 'write-excel-file/node';
import { afterEach, describe, expect, it } from 'vitest';
import { XlsxWorkbookReader } from '../../src/infrastructure/excel-import/xlsx-workbook-reader';
import { maxImportFileBytes } from '../../src/shared/excel-import/contract';
import { emptyMapping } from '../../src/domain/excel-import/import-fields';
import { readStatementRows } from '../../src/domain/excel-import/statement-rows';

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
  it('removes numeric price serialization tails without rounding real extra decimals', async () => {
    const path = tempPath('ціни.xlsx');
    await writeXlsxFile(
      [[number(4191.1000000000004)], [number(14822.880000000001)], [number(12.345)]],
      { sheet: 'Аркуш1' },
    ).toFile(path);
    const result = await new XlsxWorkbookReader().read(path);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rows = readStatementRows({
      rows: (result.value[0]?.rows ?? []).map((cells, index) => ({ row: index + 1, cells })),
      mapping: { ...emptyMapping, PRICE: { kind: 'COLUMN', column: 0 } },
      overrides: [],
    });
    expect(rows.map((row) => row.priceMinor)).toEqual([419110, 1482288, null]);
    expect(rows[2]?.issues).toEqual([{ field: 'PRICE', text: '12.345', reason: 'DECIMALS' }]);
  });

  it('reads fractional quantities from numeric and text Excel cells as exact thousandths', async () => {
    const path = tempPath('дробові-кількості.xlsx');
    await writeXlsxFile(
      [
        [text('Мастило'), number(0.7)],
        [text('Мастило'), text('0,7')],
        [text('Мастило'), text('0.7')],
        [text('Мастило'), number(0.001)],
        [text('Мастило'), number(0.70000000000000007)],
        [text('Мастило'), number(0.23300000000000001)],
        [text('Мастило'), number(1.7770000000000001)],
        [text('Мастило'), number(0.35000000000000003)],
        [text('Мастило'), number(0.0001)],
        [text('Мастило'), text('0.70000000000000007')],
      ],
      { sheet: 'Аркуш1' },
    ).toFile(path);

    const result = await new XlsxWorkbookReader().read(path);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rows = readStatementRows({
      rows: (result.value[0]?.rows ?? []).map((cells, index) => ({ row: index + 1, cells })),
      mapping: {
        ...emptyMapping,
        NAME: { kind: 'COLUMN', column: 0 },
        QUANTITY: { kind: 'COLUMN', column: 1 },
      },
      overrides: [],
    });

    expect(rows.map((row) => row.quantityMilli)).toEqual([
      700, 700, 700, 1, 700, 233, 1777, 350, null, null,
    ]);
    expect(rows.filter((row) => row.issues.length > 0).map((row) => row.row)).toEqual([9, 10]);
  });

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
        [text('000125'), text('12345678901234567890'), number(2.5), number(1234567890123456)],
      ],
      { sheet: 'Аркуш1' },
    ).toFile(path);

    const result = await new XlsxWorkbookReader().read(path);

    expect(result.ok && result.value[0]?.rows[1]).toEqual([
      '000125', '12345678901234567890', 2.5, 1234567890123456,
    ]);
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
