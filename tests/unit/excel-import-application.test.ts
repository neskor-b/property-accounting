import { describe, expect, it } from 'vitest';
import { ExcelImportInspection } from '../../src/application/excel-import/excel-import-inspection';
import { ExcelImportPreview } from '../../src/application/excel-import/excel-import-preview';
import { ExcelReconcile } from '../../src/application/excel-import/excel-reconcile';
import type {
  ExcelImportReader,
  WorkbookReader,
  WorkbookSheet,
} from '../../src/application/excel-import/ports';
import type { ImportCell } from '../../src/domain/excel-import/import-cell';
import type {
  RegistryCard,
  StatementCatalog,
} from '../../src/domain/excel-import/statement-matching';
import { ok } from '../../src/domain/result';
import type { ExcelImportRequest } from '../../src/shared/excel-import/contract';

const sheet = (name: string, rows: ImportCell[][]): WorkbookSheet => ({ name, rows });
const reader = (sheets: WorkbookSheet[]): WorkbookReader => ({ read: async () => ok(sheets) });
const registry = (catalog: StatementCatalog): ExcelImportReader => ({
  readCatalog: () => ok(catalog),
});

const emptyCatalog: StatementCatalog = {
  cards: [],
  holders: [],
  references: {
    LOCATION: [{ id: 'loc-1', name: 'Склад', isActive: true }],
    PERSON: [],
    BOOK: [],
    CATEGORY: [],
    SOURCE: [],
  },
};
const existingCard: RegistryCard = {
  id: 'c1',
  nomenclatureNumber: 'INV-1',
  inventoryNumber: null,
  name: 'Шолом',
  unit: 'шт.',
  unitPriceMinor: 10000,
  isActive: true,
  origin: 'REGISTRY',
  firstRow: null,
  sheet: null,
  bookId: null,
  categoryId: null,
  sourceId: null,
};
const filledCatalog: StatementCatalog = {
  ...emptyCatalog,
  cards: [existingCard],
  holders: [
    {
      cardId: 'c1',
      locationId: 'loc-1',
      personId: null,
      quantityMilli: 4000,
      storageQuantityMilli: 4000,
    },
  ],
};

describe('ExcelImportInspection', () => {
  const rows: ImportCell[][] = [
    ['Відомість майна'],
    [],
    ['Інв. №', 'Найменування', '', 'Кількість'],
    ['INV-1', 'Шолом', 'x', 3],
    ['INV-2', 'Каска', null, 2],
  ];

  it('opens the first sheet with rows, guesses the heading row and names blank headings', async () => {
    const inspection = new ExcelImportInspection(
      reader([sheet('Порожній', []), sheet('Відомість', rows)]),
    );
    const result = await inspection.inspect({
      filePath: '/files/a.xlsx',
      sheet: null,
      headerRow: null,
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        status: 'OPENED',
        filePath: '/files/a.xlsx',
        fileName: 'a.xlsx',
        sheet: 'Відомість',
        headerRow: 3,
        headers: ['Інв. №', 'Найменування', 'Колонка 3', 'Кількість'],
        sampleRows: [
          ['INV-1', 'Шолом', 'x', '3'],
          ['INV-2', 'Каска', '', '2'],
        ],
        sheets: [
          { name: 'Порожній', rowCount: 0 },
          { name: 'Відомість', rowCount: 5 },
        ],
        suggestedMapping: {
          NOMENCLATURE_NUMBER: { kind: 'NONE' },
          INVENTORY_NUMBER: { kind: 'COLUMN', column: 0 },
          NAME: { kind: 'COLUMN', column: 1 },
          QUANTITY: { kind: 'COLUMN', column: 3 },
        },
      },
    });
  });

  it('honours the sheet and heading row the user named', async () => {
    const inspection = new ExcelImportInspection(reader([sheet('Відомість', rows)]));
    const result = await inspection.inspect({
      filePath: '/a.xlsx',
      sheet: 'Відомість',
      headerRow: 4,
    });
    expect(result).toMatchObject({
      ok: true,
      value: { headerRow: 4, headers: ['INV-1', 'Шолом', 'x', '3'] },
    });
  });

  it('refuses a sheet the file does not have', async () => {
    const inspection = new ExcelImportInspection(reader([sheet('Відомість', rows)]));
    expect(
      await inspection.inspect({ filePath: '/a.xlsx', sheet: 'Інший', headerRow: null }),
    ).toMatchObject({ ok: false, error: { code: 'IMPORT_SHEET_NOT_FOUND' } });
  });

  it('refuses a sheet with more data rows than the limit', async () => {
    const many: ImportCell[][] = Array.from({ length: 5003 }, () => ['a', 'b']);
    const inspection = new ExcelImportInspection(reader([sheet('Багато', many)]));
    expect(
      await inspection.inspect({ filePath: '/a.xlsx', sheet: null, headerRow: null }),
    ).toMatchObject({ ok: false, error: { code: 'IMPORT_TOO_MANY_ROWS' } });
  });
});

const source = { filePath: '/a.xlsx', sheet: 'Аркуш', headerRow: 1 };
const column = (index: number) => ({ kind: 'COLUMN' as const, column: index });
const none = { kind: 'NONE' as const };
const importMapping = {
  NOMENCLATURE_NUMBER: column(0),
  INVENTORY_NUMBER: none,
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: column(5),
  PERSON: none,
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
  SOURCE: none,
};
const statement = sheet('Аркуш', [
  ['Інв. №', 'Назва', 'Од.', 'Ціна', 'Кількість', 'Місце'],
  ['INV-1', 'Шолом', 'шт.', 100, 10, 'Склад'],
]);
const request: ExcelImportRequest = {
  source,
  mapping: importMapping,
  parameters: {
    operationTypeId: 'opening',
    operationDate: '2026-10-15',
    basisDocumentId: null,
    existingCardPolicy: 'SKIP',
    writeOffOperationTypeId: null,
    writeOffBasisDocumentId: null,
  },
  decisions: { rows: [], references: [], enrichments: [] },
  overrides: [],
};

describe('ExcelReconcile', () => {
  it('refuses to reconcile with an empty registry', async () => {
    const reconcile = new ExcelReconcile(reader([statement]), registry(emptyCatalog));
    expect(await reconcile.reconcile({ source, mapping: importMapping })).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_REGISTRY_EMPTY' },
    });
  });

  it('compares the file with the registry', async () => {
    const reconcile = new ExcelReconcile(reader([statement]), registry(filledCatalog));
    const result = await reconcile.reconcile({ source, mapping: importMapping });
    expect(result).toMatchObject({
      ok: true,
      value: {
        lines: [{ status: 'FILE_MORE', fileQuantityMilli: 10000, systemQuantityMilli: 4000 }],
      },
    });
  });

  it('refuses a sheet that is not in the file', async () => {
    const reconcile = new ExcelReconcile(reader([statement]), registry(filledCatalog));
    const result = await reconcile.reconcile({
      source: { ...source, sheet: 'Інший' },
      mapping: importMapping,
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_SHEET_NOT_FOUND' } });
  });
});

describe('ExcelImportPreview', () => {
  it('returns the review without the write plan and lists the records it may point to', async () => {
    const preview = new ExcelImportPreview(reader([statement]), registry(filledCatalog));
    const result = await preview.preview(request);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).not.toHaveProperty('plan');
    expect(result.value.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      effective: { kind: 'SKIP' },
      setToFileDeltaMilli: 6000,
    });
    expect(result.value.references.LOCATION).toEqual([{ id: 'loc-1', name: 'Склад' }]);
    expect(result.value.totals.rowsSkipped).toBe(1);
  });

  it('numbers rows as Excel does, counting the rows above the heading', async () => {
    const shifted = sheet('Аркуш', [
      ['Відомість'],
      ['Інв. №', 'Назва', 'Од.', 'Ціна', 'Кількість', 'Місце'],
      ['INV-1', 'Шолом', 'шт.', 100, 10, 'Склад'],
    ]);
    const preview = new ExcelImportPreview(reader([shifted]), registry(filledCatalog));
    const result = await preview.preview({ ...request, source: { ...source, headerRow: 2 } });
    expect(result).toMatchObject({ ok: true, value: { problems: [{ row: 3 }] } });
  });
});
