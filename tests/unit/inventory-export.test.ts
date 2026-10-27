import { describe, expect, it, vi } from 'vitest';
import { err, ok, type Result } from '../../src/domain/result';
import type { DocumentQueries } from '../../src/application/documents/document-queries';
import type { StorageFailure } from '../../src/application/storage-failure';
import type { PageDto } from '../../src/shared/page';

import type { DocumentDto } from '../../src/shared/documents/contract';
import type { ReferenceQuery } from '../../src/application/references/reference-query';
import type { ReferenceDto, ReferenceKind } from '../../src/shared/references/contract';
import type { InventoryExportRow } from '../../src/application/inventory/ports';
import type {
  SpreadsheetTable,
  SpreadsheetWriter,
  SpreadsheetWriteError,
} from '../../src/application/export/spreadsheet';
import {
  InventoryExport,
  type InventoryExportEdition,
} from '../../src/application/inventory/inventory-export';

// Built from local components, not an ISO/UTC string: the heading timestamp reads the machine's
// local wall clock (this is a local single-user app), so the fixture must match on any CI timezone.
const fixedNow = new Date(2026, 8, 22, 14, 32);

class FakeReferenceQuery implements ReferenceQuery {
  public constructor(private readonly entries: Partial<Record<string, ReferenceDto>> = {}) {}

  public async get(
    kind: ReferenceKind,
    id: string,
  ): Promise<Result<ReferenceDto | null, StorageFailure>> {
    return ok(this.entries[`${kind}:${id}`] ?? null);
  }
}

class FakeDocumentQuery implements Pick<DocumentQueries, 'list'> {
  public constructor(private readonly documents: readonly Partial<DocumentDto>[] = []) {}

  public async list(): Promise<Result<PageDto<DocumentDto>, StorageFailure>> {
    const items = this.documents as readonly DocumentDto[];
    return ok({ items, total: items.length, limit: 1, offset: 0 });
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
    nomenclatureNumber: '100001',
    inventoryNumber: null,
    name: 'Стілець',
    unit: 'шт.',
    unitPriceMinor: 1000,
    bookId: null,
    bookName: null,
    categoryId: null,
    categoryName: null,
    sourceId: null,
    sourceName: null,
    sheet: null,
    isActive: true,
    serviceState: { kind: 'NONE' },
    serviceStateText: '—',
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
        servedSince: null,
        serviceText: 'на зберіганні',
        servicePeriodText: null,
        quantityMilli: 5000,
        valueMinor: 5000,
      },
    ],
    ...overrides,
  };
}

describe('InventoryExport — destination', () => {
  it.each(['filename', 'heading'])(
    'propagates reference storage failure during %s construction',
    async (phase) => {
      const failure = err({ code: 'STORAGE_FAILURE', message: 'Недоступне сховище' } as const);
      const writer = new FakeSpreadsheetWriter();
      const chooseDestination = vi.fn(async () => '/tmp/export.xlsx');
      const useCase = new InventoryExport(
        { listForExport: () => ok([buildRow()]) },
        { get: async () => failure },
        writer,
        new FakeDocumentQuery(),
      );
      expect(
        await useCase.execute({
          filters:
            phase === 'filename'
              ? { query: '', locationId: 'location' }
              : { query: '', bookId: 'book' },
          holderScope: 'HOLDER',
          chooseDestination,
        }),
      ).toEqual(failure);
      expect(writer.lastTable).toBeNull();
      expect(chooseDestination).toHaveBeenCalledTimes(phase === 'filename' ? 0 : 1);
    },
  );

  async function suggestedNameFor(
    filters: { query: string; personId?: string },
    references = new FakeReferenceQuery(),
  ) {
    let suggested: string | null = null;
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      references,
      new FakeSpreadsheetWriter(),
      new FakeDocumentQuery(),
      () => fixedNow,
    );
    const result = await useCase.execute({
      filters,
      holderScope: 'HOLDER',
      chooseDestination: async (name) => {
        suggested = name;
        return null;
      },
    });
    return { suggested, result };
  }

  it('names the file with just the date when no holder filter is applied', async () => {
    expect((await suggestedNameFor({ query: '' })).suggested).toBe(
      'Перелік майна — 2026-09-22.xlsx',
    );
  });

  it("adds the resolved person's name under a person filter", async () => {
    const { suggested } = await suggestedNameFor(
      { query: '', personId: 'person-1' },
      new FakeReferenceQuery({ 'RESPONSIBLE_PERSON:person-1': reference('Бачурний А.М.') }),
    );
    expect(suggested).toBe('Перелік майна — Бачурний А.М. — 2026-09-22.xlsx');
  });

  it('reports a cancelled dialog as an outcome and writes nothing', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );
    const result = await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => null,
    });
    expect(result).toEqual({ ok: true, value: { status: 'CANCELLED' } });
    expect(writer.lastTable).toBeNull();
  });

  it('refuses an empty selection before asking for a destination', async () => {
    const chooseDestination = vi.fn(async () => '/tmp/list.xlsx');
    const useCase = new InventoryExport(
      { listForExport: () => ok([]) },
      new FakeReferenceQuery(),
      new FakeSpreadsheetWriter(),
      new FakeDocumentQuery(),
      () => fixedNow,
    );
    const result = await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination,
    });
    expect(result).toEqual({
      ok: false,
      error: { code: 'EXPORT_EMPTY_SELECTION', message: expect.any(String) },
    });
    expect(chooseDestination).not.toHaveBeenCalled();
  });
});

describe('InventoryExport.execute', () => {
  const twoHolders = [
    {
      locationId: 'location-a',
      locationName: 'Склад А',
      personId: null,
      personName: null,
      servedSince: '2026-09-15',
      serviceText: 'в експлуатації з 15.09.2026 · 7 днів',
      servicePeriodText: '7 днів',
      quantityMilli: 2000,
      valueMinor: 2000,
    },
    {
      locationId: 'location-b',
      locationName: 'Склад Б',
      personId: null,
      personName: null,
      servedSince: null,
      serviceText: 'на зберіганні',
      servicePeriodText: null,
      quantityMilli: 3000,
      valueMinor: 3000,
    },
  ];

  it('refuses an empty selection without calling the writer', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    const result = await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'EXPORT_EMPTY_SELECTION', message: expect.any(String) },
    });
    expect(writer.lastTable).toBeNull();
  });

  it('keeps a card with one holder in scope on a single row, with no position row above it', async () => {
    const row = buildRow({
      holderQuantityMilli: 2000,
      holderValueMinor: 2000,
      holders: twoHolders,
    });
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([row]) },
      new FakeReferenceQuery({ 'LOCATION:location-a': reference('Склад А') }),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    const result = await useCase.execute({
      filters: { query: '', locationId: 'location-a' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(result).toEqual({
      ok: true,
      value: { status: 'CREATED', filePath: '/tmp/list.xlsx', rowCount: 1 },
    });
    // A breakdown of one is not a breakdown: one data row plus the summary, nothing else.
    expect(writer.lastTable?.rows).toHaveLength(2);
    const dataRow = writer.lastTable?.rows[0];
    expect(dataRow?.role).toBe(undefined);
    expect(dataRow?.cells[0]).toEqual({ kind: 'TEXT', value: '1' });
    expect(dataRow?.cells[9]).toEqual({ kind: 'QUANTITY', milli: 2000 });
    expect(dataRow?.cells[11]).toEqual({ kind: 'MONEY', minor: 2000 });
    expect(dataRow?.cells[12]).toEqual({ kind: 'TEXT', value: 'Склад А' });
    expect(dataRow?.cells[13]).toEqual({ kind: 'TEXT', value: 'Не закріплено' });
    expect(writer.lastTable?.heading).toContain('Місце зберігання: Склад А');
  });

  it('writes a position row with its own subtotal above one row per balance', async () => {
    const row = buildRow({ holders: twoHolders });
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([row]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'TOTAL',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(writer.lastTable?.rows).toHaveLength(4);
    const [position, first, second, summary] = writer.lastTable?.rows ?? [];

    // The position row carries the card and its subtotal across the balances below it.
    expect(position?.role).toBe('GROUP');
    expect(position?.cells[0]).toEqual({ kind: 'TEXT', value: '1' });
    expect(position?.cells[1]).toEqual({ kind: 'TEXT', value: 'Стілець' });
    expect(position?.cells[9]).toEqual({ kind: 'QUANTITY', milli: 5000 });
    expect(position?.cells[11]).toEqual({ kind: 'MONEY', minor: 5000 });
    // Holder columns stay empty on it — the breakdown is the rows beneath.
    expect(position?.cells[12]).toEqual({ kind: 'TEXT', value: '' });
    expect(position?.cells[13]).toEqual({ kind: 'TEXT', value: '' });

    // Each balance names only what differs between them.
    expect(first?.role).toBe(undefined);
    expect(first?.cells[1]).toEqual({ kind: 'TEXT', value: '' });
    expect(first?.cells[9]).toEqual({ kind: 'QUANTITY', milli: 2000 });
    expect(first?.cells[11]).toEqual({ kind: 'MONEY', minor: 2000 });
    expect(first?.cells[12]).toEqual({ kind: 'TEXT', value: 'Склад А' });
    expect(second?.cells[9]).toEqual({ kind: 'QUANTITY', milli: 3000 });
    expect(second?.cells[12]).toEqual({ kind: 'TEXT', value: 'Склад Б' });

    // The total sums the balances only; adding the position row would count the card twice.
    expect(summary?.role).toBe('TOTAL');
    expect(summary?.cells[1]).toEqual({ kind: 'TEXT', value: 'Разом: 1 поз.' });
    expect(summary?.cells[11]).toEqual({ kind: 'MONEY', minor: 5000 });
  });

  it('gives two people in one location a row each instead of one joined cell', async () => {
    const row = buildRow({
      holders: [
        {
          locationId: 'location-a',
          locationName: 'Склад А',
          personId: 'person-1',
          personName: 'Бачурний А.М.',
          servedSince: null,
          serviceText: 'на зберіганні',
          servicePeriodText: null,
          quantityMilli: 2000,
          valueMinor: 2000,
        },
        {
          locationId: 'location-a',
          locationName: 'Склад А',
          personId: 'person-2',
          personName: 'Мартинюк І.І.',
          servedSince: null,
          serviceText: 'на зберіганні',
          servicePeriodText: null,
          quantityMilli: 3000,
          valueMinor: 3000,
        },
      ],
    });
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([row]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'TOTAL',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    const [, first, second] = writer.lastTable?.rows ?? [];
    expect(first?.cells[12]).toEqual({ kind: 'TEXT', value: 'Склад А' });
    expect(first?.cells[13]).toEqual({ kind: 'TEXT', value: 'Бачурний А.М.' });
    expect(second?.cells[12]).toEqual({ kind: 'TEXT', value: 'Склад А' });
    expect(second?.cells[13]).toEqual({ kind: 'TEXT', value: 'Мартинюк І.І.' });
  });

  it('keeps a card without balances in the file as one zero row', async () => {
    const row = buildRow({
      isActive: false,
      totalQuantityMilli: 0,
      totalValueMinor: 0,
      holders: [],
    });
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([row]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '', state: 'ALL' },
      holderScope: 'TOTAL',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    // Dropping it would mean the "all cards" list stopped being a list of all cards.
    expect(writer.lastTable?.rows).toHaveLength(2);
    const dataRow = writer.lastTable?.rows[0];
    expect(dataRow?.cells[9]).toEqual({ kind: 'QUANTITY', milli: 0 });
    expect(dataRow?.cells[12]).toEqual({ kind: 'TEXT', value: '—' });
    expect(dataRow?.cells[13]).toEqual({ kind: 'TEXT', value: '—' });
  });

  it('never sums quantity across the file, only positions and value (decision 132)', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      {
        listForExport: () =>
          ok([buildRow(), buildRow({ id: 'inventory-2', nomenclatureNumber: '100002' })]),
      },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    const summaryRow = writer.lastTable?.rows[2];
    expect(summaryRow?.cells[1]).toEqual({ kind: 'TEXT', value: 'Разом: 2 поз.' });
    expect(summaryRow?.cells[9]).toEqual({ kind: 'TEXT', value: '' });
    expect(summaryRow?.cells[11]).toEqual({ kind: 'MONEY', minor: 10000 });
  });

  it('always states which state subset the file represents, even the default', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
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
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      new FakeReferenceQuery(),
      new FakeSpreadsheetWriter(failure),
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    const result = await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(result).toEqual(failure);
  });

  it('writes the nomenclature and inventory numbers as separate text columns', async () => {
    const writer = new FakeSpreadsheetWriter();
    const withNumber = buildRow({ nomenclatureNumber: '000100', inventoryNumber: '00123' });
    const withoutNumber = buildRow({ id: 'inventory-2', inventoryNumber: null });
    const useCase = new InventoryExport(
      { listForExport: () => ok([withNumber, withoutNumber]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(writer.lastTable?.columns[2]?.title).toBe('Номенклатурний номер');
    expect(writer.lastTable?.columns[3]?.title).toBe('Інвентарний номер');
    const [first, second] = writer.lastTable?.rows ?? [];
    expect(first?.cells[2]).toEqual({ kind: 'TEXT', value: '000100' });
    expect(first?.cells[3]).toEqual({ kind: 'TEXT', value: '00123' });
    expect(second?.cells[3]).toEqual({ kind: 'TEXT', value: '' });
  });

  it('adds category and term columns after the book column', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(writer.lastTable?.columns[4]?.title).toBe('Книга / Аркуш');
    expect(writer.lastTable?.columns[5]?.title).toBe('Категорія');
    expect(writer.lastTable?.columns[6]?.title).toBe('Джерело надходження');
    expect(writer.lastTable?.columns[7]?.title).toBe('Експлуатація');
  });

  it('writes the card state on the position row and each share text on its own row', async () => {
    const row = buildRow({
      categoryId: 'category-1',
      categoryName: 'Меблі',
      sourceId: null,
      sourceName: null,
      serviceStateText: 'в експлуатації: 20 з 25 · найдовше: 7 днів',
      holders: twoHolders,
    });
    const plain = buildRow({ id: 'inventory-2', nomenclatureNumber: '100002' });
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([row, plain]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'TOTAL',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    const [position, first, second, single, summary] = writer.lastTable?.rows ?? [];
    expect(position?.cells[5]).toEqual({ kind: 'TEXT', value: 'Меблі' });
    expect(position?.cells[7]).toEqual({
      kind: 'TEXT',
      value: 'в експлуатації: 20 з 25 · найдовше: 7 днів',
    });
    expect(first?.cells[7]).toEqual({
      kind: 'TEXT',
      value: 'в експлуатації з 15.09.2026 · 7 днів',
    });
    expect(second?.cells[7]).toEqual({ kind: 'TEXT', value: 'на зберіганні' });
    for (const holderRow of [first, second, summary]) {
      expect(holderRow?.cells[5]).toEqual({ kind: 'TEXT', value: '' });
    }
    expect(summary?.cells[7]).toEqual({ kind: 'TEXT', value: '' });
    expect(single?.cells[5]).toEqual({ kind: 'TEXT', value: '—' });
    expect(single?.cells[7]).toEqual({ kind: 'TEXT', value: '—' });
  });

  it('adds the source column after the category column', async () => {
    const row = buildRow({
      sourceId: 'source-1',
      sourceName: 'Гуманітарна допомога',
      holders: twoHolders,
    });
    const plain = buildRow({ id: 'inventory-2', nomenclatureNumber: '100002' });
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([row, plain]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'TOTAL',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    const [position, first, , single] = writer.lastTable?.rows ?? [];
    expect(writer.lastTable?.columns[6]?.title).toBe('Джерело надходження');
    expect(position?.cells[6]).toEqual({ kind: 'TEXT', value: 'Гуманітарна допомога' });
    expect(first?.cells[6]).toEqual({ kind: 'TEXT', value: '' });
    expect(single?.cells[6]).toEqual({ kind: 'TEXT', value: '—' });
  });

  it('names the source filter in the heading', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      new FakeReferenceQuery({ 'INVENTORY_SOURCE:source-1': reference('Гуманітарна допомога') }),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '', sourceId: 'source-1' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(writer.lastTable?.heading).toContain('Джерело: Гуманітарна допомога');
  });

  it('names the category filter in the heading', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      new FakeReferenceQuery({ 'INVENTORY_CATEGORY:category-1': reference('Меблі') }),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '', categoryId: 'category-1' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(writer.lastTable?.heading).toContain('Категорія: Меблі');
  });

  it('names the service state filter in the export heading', async () => {
    const writer = new FakeSpreadsheetWriter();
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
    );

    await useCase.execute({
      filters: { query: '', serviceState: 'PARTIAL' },
      holderScope: 'HOLDER',
      chooseDestination: async () => '/tmp/list.xlsx',
    });

    expect(writer.lastTable?.heading).toEqual([
      'Перелік майна',
      'Стан: активні',
      'Експлуатація: частково в експлуатації',
      'Станом на 22.09.2026 14:32',
    ]);
  });

  describe('document filter heading', () => {
    async function headingFor(documents: readonly Partial<DocumentDto>[]) {
      const writer = new FakeSpreadsheetWriter();
      const useCase = new InventoryExport(
        { listForExport: () => ok([buildRow()]) },
        new FakeReferenceQuery(),
        writer,
        new FakeDocumentQuery(documents),
        () => fixedNow,
      );
      await useCase.execute({
        filters: { query: '', documentId: 'document-1' },
        holderScope: 'HOLDER',
        chooseDestination: async () => '/tmp/list.xlsx',
      });
      return writer.lastTable?.heading;
    }

    it('names the filtered document in the heading', async () => {
      const heading = await headingFor([
        { documentTypeName: 'Накладна', number: '12', documentDate: '2026-10-01' },
      ]);

      expect(heading).toEqual([
        'Перелік майна',
        'Документ: Накладна · 12 · 2026-10-01',
        'Стан: активні',
        'Станом на 22.09.2026 14:32',
      ]);
    });

    it('names a document without number or date', async () => {
      const heading = await headingFor([
        { documentTypeName: 'Накладна', number: null, documentDate: null },
      ]);

      expect(heading).toContain('Документ: Накладна · Без номера');
    });

    it('omits the line for a missing document', async () => {
      const heading = await headingFor([]);

      expect(heading?.some((line) => line.startsWith('Документ:'))).toBe(false);
    });
  });
});

describe('InventoryExport — edition', () => {
  it('takes the title, sheet name, file name and closing heading lines from its edition', async () => {
    const edition: InventoryExportEdition = {
      title: 'Залишки на дату',
      sheetName: 'Залишки на дату',
      fileName: () => 'Залишки на 2026-10-05.xlsx',
      closingLines: () => ['Станом на 2026-10-05'],
    };
    const writer = new FakeSpreadsheetWriter();
    let suggested: string | null = null;
    const useCase = new InventoryExport(
      { listForExport: () => ok([buildRow()]) },
      new FakeReferenceQuery(),
      writer,
      new FakeDocumentQuery(),
      () => fixedNow,
      edition,
    );

    await useCase.execute({
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async (name) => {
        suggested = name;
        return '/tmp/out.xlsx';
      },
    });

    expect(suggested).toBe('Залишки на 2026-10-05.xlsx');
    expect(writer.lastTable?.sheetName).toBe('Залишки на дату');
    expect(writer.lastTable?.heading).toEqual([
      'Залишки на дату',
      'Стан: активні',
      'Станом на 2026-10-05',
    ]);
  });
});

it('names missing references and positive service shares in the export heading', async () => {
  const writer = new FakeSpreadsheetWriter();
  const useCase = new InventoryExport(
    { listForExport: () => ok([buildRow()]) },
    new FakeReferenceQuery(),
    writer,
    new FakeDocumentQuery(),
  );
  await useCase.execute({
    filters: {
      query: '',
      bookId: null,
      categoryId: null,
      sourceId: null,
      personId: null,
      positiveBalanceOnly: true,
      balanceServiceState: 'STORED',
    },
    holderScope: 'TOTAL',
    chooseDestination: async () => '/tmp/export.xlsx',
  });
  expect(writer.lastTable?.heading).toEqual(
    expect.arrayContaining([
      'Книга обліку: не зазначено',
      'Категорія: не зазначено',
      'Джерело: не зазначено',
      'Відповідальна особа: не закріплено',
      'Лише позитивний залишок',
      'Частка: на зберіганні',
    ]),
  );
});
