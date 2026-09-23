import { describe, expect, it } from 'vitest';
import { err, ok, type Result } from '../../src/domain/result';
import type {
  InventoryExportRow,
  ReferenceDto,
  ReferenceKind,
  ReferenceQuery,
} from '../../src/application/ports/catalog-repositories';
import type {
  SpreadsheetTable,
  SpreadsheetWriteError,
  SpreadsheetWriter,
} from '../../src/application/ports/spreadsheet-writer';
import { ExportInventoryList } from '../../src/application/use-cases/export/export-inventory-list';

// Built from local components, not an ISO/UTC string: the heading timestamp reads the machine's
// local wall clock (this is a local single-user app), so the fixture must match on any CI timezone.
const fixedNow = new Date(2026, 8, 22, 14, 32);

class FakeReferenceQuery implements ReferenceQuery {
  public constructor(private readonly entries: Partial<Record<string, ReferenceDto>> = {}) {}

  public async get(kind: ReferenceKind, id: string): Promise<ReferenceDto | null> {
    return this.entries[`${kind}:${id}`] ?? null;
  }
}

class FakeSpreadsheetWriter implements SpreadsheetWriter {
  public lastTable: SpreadsheetTable | null = null;
  public lastDestinationPath: string | null = null;

  public constructor(
    private readonly result: Result<void, SpreadsheetWriteError> = ok(undefined),
  ) {}

  public async write(input: {
    readonly destinationPath: string;
    readonly table: SpreadsheetTable;
  }): Promise<Result<void, SpreadsheetWriteError>> {
    this.lastTable = input.table;
    this.lastDestinationPath = input.destinationPath;
    return this.result;
  }
}

function reference(name: string): ReferenceDto {
  return { id: 'id', name, isActive: true, createdAt: '2026-01-01', updatedAt: '2026-01-01' };
}

function buildRow(overrides: Partial<InventoryExportRow> = {}): InventoryExportRow {
  return {
    id: 'inventory-1',
    inventoryNumber: '100001',
    name: 'Стілець',
    unit: 'шт.',
    unitPriceMinor: 1000,
    bookId: null,
    bookName: null,
    sheet: null,
    isActive: true,
    totalQuantityMilli: 5000,
    totalValueMinor: 5000,
    holderQuantityMilli: null,
    holderValueMinor: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    holders: [
      {
        locationId: 'location-a',
        locationName: 'Склад А',
        personId: null,
        personName: null,
        quantityMilli: 5000,
        valueMinor: 5000,
      },
    ],
    ...overrides,
  };
}

describe('ExportInventoryList.describe', () => {
  it('names the file with just the date when no holder filter is applied', async () => {
    const useCase = new ExportInventoryList(
      { listForExport: async () => [buildRow()] },
      new FakeReferenceQuery(),
      new FakeSpreadsheetWriter(),
      () => fixedNow,
    );

    const description = await useCase.describe({ filters: { query: '' } });

    expect(description).toEqual({
      suggestedFileName: 'Перелік майна — 2026-09-22.xlsx',
      rowCount: 1,
    });
  });

  it("adds the resolved person's name under a person filter", async () => {
    const useCase = new ExportInventoryList(
      { listForExport: async () => [buildRow()] },
      new FakeReferenceQuery({ 'RESPONSIBLE_PERSON:person-1': reference('Бачурний А.М.') }),
      new FakeSpreadsheetWriter(),
      () => fixedNow,
    );

    const description = await useCase.describe({
      filters: { query: '', personId: 'person-1' },
    });

    expect(description.suggestedFileName).toBe('Перелік майна — Бачурний А.М. — 2026-09-22.xlsx');
  });

  it('counts an empty selection as zero rows instead of refusing', async () => {
    const useCase = new ExportInventoryList(
      { listForExport: async () => [] },
      new FakeReferenceQuery(),
      new FakeSpreadsheetWriter(),
      () => fixedNow,
    );

    const description = await useCase.describe({ filters: { query: '' } });

    expect(description.rowCount).toBe(0);
  });
});

describe('ExportInventoryList.execute', () => {
  it('refuses an empty selection without calling the writer', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new ExportInventoryList(
      { listForExport: async () => [] },
      new FakeReferenceQuery(),
      writer,
      () => fixedNow,
    );

    const result = await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      destinationPath: '/tmp/list.xlsx',
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'EXPORT_EMPTY_SELECTION', message: expect.any(String) },
    });
    expect(writer.lastTable).toBeNull();
  });

  it('shows the holder share and only the matching holders under HOLDER scope', async () => {
    const row = buildRow({
      holderQuantityMilli: 2000,
      holderValueMinor: 2000,
      holders: [
        {
          locationId: 'location-a',
          locationName: 'Склад А',
          personId: null,
          personName: null,
          quantityMilli: 2000,
          valueMinor: 2000,
        },
        {
          locationId: 'location-b',
          locationName: 'Склад Б',
          personId: null,
          personName: null,
          quantityMilli: 3000,
          valueMinor: 3000,
        },
      ],
    });
    const writer = new FakeSpreadsheetWriter();
    const useCase = new ExportInventoryList(
      { listForExport: async () => [row] },
      new FakeReferenceQuery({ 'LOCATION:location-a': reference('Склад А') }),
      writer,
      () => fixedNow,
    );

    const result = await useCase.execute({
      filters: { query: '', locationId: 'location-a' },
      holderScope: 'HOLDER',
      destinationPath: '/tmp/list.xlsx',
    });

    expect(result).toEqual({ ok: true, value: { rowCount: 1 } });
    const dataRow = writer.lastTable?.rows[0];
    expect(dataRow?.[5]).toEqual({ kind: 'QUANTITY', milli: 2000 });
    expect(dataRow?.[7]).toEqual({ kind: 'MONEY', minor: 2000 });
    expect(dataRow?.[8]).toEqual({ kind: 'TEXT', value: 'Склад А' });
    const summaryRow = writer.lastTable?.rows[1];
    expect(summaryRow?.[7]).toEqual({ kind: 'MONEY', minor: 2000 });
    expect(writer.lastTable?.heading).toContain('Місце зберігання: Склад А');
  });

  it('shows the card total and every holder under TOTAL scope, even with a filter applied', async () => {
    const row = buildRow({
      holderQuantityMilli: 2000,
      holderValueMinor: 2000,
      holders: [
        {
          locationId: 'location-a',
          locationName: 'Склад А',
          personId: null,
          personName: null,
          quantityMilli: 2000,
          valueMinor: 2000,
        },
        {
          locationId: 'location-b',
          locationName: 'Склад Б',
          personId: null,
          personName: null,
          quantityMilli: 3000,
          valueMinor: 3000,
        },
      ],
    });
    const writer = new FakeSpreadsheetWriter();
    const useCase = new ExportInventoryList(
      { listForExport: async () => [row] },
      new FakeReferenceQuery(),
      writer,
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '', locationId: 'location-a' },
      holderScope: 'TOTAL',
      destinationPath: '/tmp/list.xlsx',
    });

    const dataRow = writer.lastTable?.rows[0];
    expect(dataRow?.[5]).toEqual({ kind: 'QUANTITY', milli: 5000 });
    expect(dataRow?.[8]).toEqual({ kind: 'TEXT', value: 'Склад А, Склад Б' });
  });

  it('never sums quantity across the file, only positions and value (decision 132)', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new ExportInventoryList(
      { listForExport: async () => [buildRow(), buildRow({ id: 'inventory-2', inventoryNumber: '100002' })] },
      new FakeReferenceQuery(),
      writer,
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      destinationPath: '/tmp/list.xlsx',
    });

    const summaryRow = writer.lastTable?.rows[2];
    expect(summaryRow?.[1]).toEqual({ kind: 'TEXT', value: 'Разом: 2 поз.' });
    expect(summaryRow?.[5]).toEqual({ kind: 'TEXT', value: '' });
    expect(summaryRow?.[7]).toEqual({ kind: 'MONEY', minor: 10000 });
  });

  it('always states which state subset the file represents, even the default', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new ExportInventoryList(
      { listForExport: async () => [buildRow()] },
      new FakeReferenceQuery(),
      writer,
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      destinationPath: '/tmp/list.xlsx',
    });

    expect(writer.lastTable?.heading).toEqual([
      'Перелік майна',
      'Стан: активні',
      'Станом на 22.09.2026 14:32',
    ]);
  });

  it('propagates a write failure from the port unchanged', async () => {
    const failure = err<SpreadsheetWriteError>({
      code: 'EXPORT_WRITE_FAILURE',
      message: 'тека недоступна',
    });
    const useCase = new ExportInventoryList(
      { listForExport: async () => [buildRow()] },
      new FakeReferenceQuery(),
      new FakeSpreadsheetWriter(failure),
      () => fixedNow,
    );

    const result = await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      destinationPath: '/tmp/list.xlsx',
    });

    expect(result).toEqual(failure);
  });
});
