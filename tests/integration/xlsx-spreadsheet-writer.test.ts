import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { SpreadsheetTable } from '../../src/application/export/spreadsheet';
import {
  XlsxSpreadsheetWriter,
  toSheetCell,
} from '../../src/infrastructure/export/xlsx-spreadsheet-writer';

describe('toSheetCell', () => {
  it('divides kopiykas by 100 exactly once for a MONEY cell', () => {
    expect(toSheetCell({ kind: 'MONEY', minor: 123456 })).toMatchObject({ value: 1234.56 });
  });

  it('divides quantity-milli by 1000 exactly once for a QUANTITY cell', () => {
    expect(toSheetCell({ kind: 'QUANTITY', milli: 2500 })).toMatchObject({ value: 2.5 });
  });

  it('carries a TEXT cell through unchanged', () => {
    expect(toSheetCell({ kind: 'TEXT', value: 'Стілець' })).toMatchObject({ value: 'Стілець' });
  });

  it('divides part by whole once for a SHARE cell, formatted as a percentage', () => {
    expect(toSheetCell({ kind: 'SHARE', part: 1, whole: 4 })).toMatchObject({
      value: 0.25,
      format: '0.00%',
    });
  });

  it('writes «—» text for a SHARE cell whose whole is zero', () => {
    expect(toSheetCell({ kind: 'SHARE', part: 0, whole: 0 })).toMatchObject({
      value: '—',
      type: String,
    });
  });

  it('writes a COUNT cell as an integer number', () => {
    expect(toSheetCell({ kind: 'COUNT', value: 12 })).toMatchObject({
      value: 12,
      format: '#,##0',
    });
  });
});

describe('XlsxSpreadsheetWriter', () => {
  const directories: string[] = [];

  afterEach(() => {
    for (const directory of directories.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  function tempDestination(): string {
    const directory = mkdtempSync(join(tmpdir(), 'property-accounting-export-'));
    directories.push(directory);
    return join(directory, 'перелік майна.xlsx');
  }

  const table: SpreadsheetTable = {
    sheetName: 'Перелік майна',
    heading: ['Перелік майна', 'Стан: активні'],
    columns: [
      { title: 'Найменування', width: 20 },
      { title: 'Кількість', width: 10 },
    ],
    rows: [
      {
        cells: [
          { kind: 'TEXT', value: 'Стілець' },
          { kind: 'QUANTITY', milli: 2000 },
        ],
        role: 'GROUP',
      },
      {
        cells: [
          { kind: 'TEXT', value: 'Склад А' },
          { kind: 'QUANTITY', milli: 2000 },
        ],
      },
    ],
  };

  it('writes a readable .xlsx file at the destination path', async () => {
    const destinationPath = tempDestination();
    const writer = new XlsxSpreadsheetWriter();

    const result = await writer.write({ destinationPath, table });

    expect(result).toEqual({ ok: true, value: undefined });
    expect(existsSync(destinationPath)).toBe(true);
    expect(statSync(destinationPath).size).toBeGreaterThan(0);
  });

  it('writes SHARE and COUNT cells and a note row shorter than the header', async () => {
    const destinationPath = tempDestination();
    const writer = new XlsxSpreadsheetWriter();

    const result = await writer.write({
      destinationPath,
      table: {
        sheetName: 'Розподіл',
        heading: ['Аналітика залишків — Розподіл'],
        columns: [
          { title: 'Місце зберігання', width: 32 },
          { title: 'Позиції', width: 12 },
          { title: 'Частка вартості', width: 16 },
        ],
        rows: [
          {
            cells: [
              { kind: 'TEXT', value: 'Склад' },
              { kind: 'COUNT', value: 3 },
              { kind: 'SHARE', part: 1, whole: 4 },
            ],
          },
          { cells: [{ kind: 'TEXT', value: 'Одна позиція може входити до кількох груп' }] },
        ],
      },
    });

    expect(result).toEqual({ ok: true, value: undefined });
    expect(statSync(destinationPath).size).toBeGreaterThan(0);
  });

  it('reports a typed failure when the destination directory does not exist', async () => {
    const writer = new XlsxSpreadsheetWriter();

    const result = await writer.write({
      destinationPath: '/nonexistent-directory-property-accounting/list.xlsx',
      table,
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'EXPORT_WRITE_FAILURE', message: expect.any(String) },
    });
  });
});
