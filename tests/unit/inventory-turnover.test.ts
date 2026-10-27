import { describe, expect, it } from 'vitest';
import type { DocumentQueries } from '../../src/application/documents/document-queries';
import {
  InventoryTurnoverExport,
  InventoryTurnoverQueries,
} from '../../src/application/inventory/inventory-turnover';
import { buildTurnoverTable } from '../../src/application/inventory/inventory-turnover-table';
import type {
  InventoryTurnoverFilters,
  InventoryTurnoverPeriod,
  InventoryTurnoverReader,
} from '../../src/application/inventory/ports';
import type { SpreadsheetTable, SpreadsheetWriter } from '../../src/application/export/spreadsheet';
import type { ReferenceQuery } from '../../src/application/references/reference-query';
import { ok } from '../../src/domain/result';
import type {
  InventoryTurnoverDto,
  InventoryTurnoverFiguresDto,
  InventoryTurnoverHolderDto,
  InventoryTurnoverRequest,
} from '../../src/shared/inventory/contract';

type Call = { filters: InventoryTurnoverFilters; period: InventoryTurnoverPeriod };

const zeroFigures: InventoryTurnoverFiguresDto = {
  openingMilli: 0,
  receivedMilli: 0,
  issuedMilli: 0,
  closingMilli: 0,
  openingValueMinor: 0,
  receivedValueMinor: 0,
  issuedValueMinor: 0,
  closingValueMinor: 0,
};

function holder(overrides: Partial<InventoryTurnoverHolderDto> = {}): InventoryTurnoverHolderDto {
  return {
    ...zeroFigures,
    locationId: 'loc-1',
    locationName: 'Склад',
    personId: null,
    personName: null,
    hasContradiction: false,
    ...overrides,
  };
}

const warehouseHolder = holder({
  openingMilli: 5000,
  issuedMilli: 2000,
  closingMilli: 3000,
  openingValueMinor: 500,
  issuedValueMinor: 200,
  closingValueMinor: 300,
});
const unitHolder = holder({
  locationId: 'loc-2',
  locationName: 'Підрозділ',
  personId: 'p-1',
  personName: 'Бачурний',
  receivedMilli: 2000,
  closingMilli: 2000,
  receivedValueMinor: 200,
  closingValueMinor: 200,
});

function item(holders: InventoryTurnoverHolderDto[]): InventoryTurnoverDto['items'][number] {
  const sum = (pick: (row: InventoryTurnoverFiguresDto) => number | null) =>
    holders.reduce((total, row) => total + (pick(row) ?? 0), 0);
  return {
    inventoryItemId: 'A',
    nomenclatureNumber: 'N-A',
    inventoryNumber: null,
    name: 'Майно А',
    unit: 'шт.',
    unitPriceMinor: 100,
    figures: {
      openingMilli: sum((row) => row.openingMilli),
      receivedMilli: sum((row) => row.receivedMilli),
      issuedMilli: sum((row) => row.issuedMilli),
      closingMilli: sum((row) => row.closingMilli),
      openingValueMinor: sum((row) => row.openingValueMinor),
      receivedValueMinor: sum((row) => row.receivedValueMinor),
      issuedValueMinor: sum((row) => row.issuedValueMinor),
      closingValueMinor: sum((row) => row.closingValueMinor),
    },
    hasContradiction: holders.some((row) => row.hasContradiction),
    holders,
  };
}

function statementOf(holders: InventoryTurnoverHolderDto[]): InventoryTurnoverDto {
  const card = item(holders);
  return {
    items: [card],
    totals: {
      positionCount: 1,
      openingValueMinor: card.figures.openingValueMinor ?? 0,
      receivedValueMinor: card.figures.receivedValueMinor,
      issuedValueMinor: card.figures.issuedValueMinor,
      closingValueMinor: card.figures.closingValueMinor ?? 0,
    },
    hasContradiction: card.hasContradiction,
  };
}

const emptyStatement: InventoryTurnoverDto = {
  items: [],
  totals: {
    positionCount: 0,
    openingValueMinor: 0,
    receivedValueMinor: 0,
    issuedValueMinor: 0,
    closingValueMinor: 0,
  },
  hasContradiction: false,
};

function fakeReader(statement: InventoryTurnoverDto = emptyStatement) {
  const calls: Call[] = [];
  const reader: InventoryTurnoverReader & { calls: Call[] } = {
    calls,
    statement: (input) => {
      calls.push(input);
      return ok(statement);
    },
    filterOptions: () => ok({ BOOK: [], CATEGORY: [], SOURCE: [], LOCATION: [], PERSON: [] }),
  };
  return reader;
}

function buildExport(input: {
  today?: string;
  statement?: InventoryTurnoverDto;
  written?: SpreadsheetTable[];
}) {
  const writer: SpreadsheetWriter = {
    write: async ({ table }) => {
      input.written?.push(table);
      return ok(undefined);
    },
  };
  const references: ReferenceQuery = {
    get: async (_kind, id) =>
      ok({
        id,
        name: id === 'p-1' ? 'Бачурний' : 'Склад',
        isActive: true,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      }),
  };
  const documents: Pick<DocumentQueries, 'list'> = {
    list: async () => ok({ items: [], total: 0, limit: 1, offset: 0 }),
  };
  return new InventoryTurnoverExport(
    fakeReader(input.statement),
    references,
    writer,
    documents,
    () => input.today ?? '2026-10-05',
  );
}

const request = (overrides: Partial<InventoryTurnoverRequest> = {}): InventoryTurnoverRequest => ({
  query: '',
  from: '2026-03-01',
  to: '2026-03-31',
  ...overrides,
});

describe('InventoryTurnoverQueries', () => {
  it.each([
    ['2026-02-30', '2026-03-31', 'TURNOVER_PERIOD_INVALID'],
    ['2026-03-31', '2026-03-01', 'TURNOVER_PERIOD_REVERSED'],
    ['2026-03-01', '2026-10-06', 'TURNOVER_PERIOD_IN_FUTURE'],
  ])('refuses the period %s — %s with %s before any read', async (from, to, code) => {
    const reader = fakeReader();
    const queries = new InventoryTurnoverQueries(reader, () => '2026-10-05');

    const result = await queries.search(request({ from, to }));

    expect(result).toMatchObject({ ok: false, error: { code } });
    expect(reader.calls).toEqual([]);
  });

  it('accepts a one-day period ending today and passes the normalized card filters on', async () => {
    const reader = fakeReader();
    const queries = new InventoryTurnoverQueries(reader, () => '2026-10-05');

    await queries.search(
      request({ query: '  рукавиці ', from: '2026-10-05', to: '2026-10-05', personId: 'p-1' }),
    );

    expect(reader.calls).toEqual([
      {
        filters: expect.objectContaining({ query: 'рукавиці', personId: 'p-1', state: 'ACTIVE' }),
        period: { from: '2026-10-05', to: '2026-10-05' },
      },
    ]);
    expect(reader.calls[0]?.filters).not.toHaveProperty('serviceState');
  });
});

describe('InventoryTurnoverExport', () => {
  it('refuses a bad period before the destination dialog opens', async () => {
    let dialogOpened = false;
    const exported = await buildExport({}).execute({
      request: request({ from: '2026-03-31', to: '2026-03-01' }),
      chooseDestination: async () => {
        dialogOpened = true;
        return null;
      },
    });

    expect(exported).toMatchObject({ ok: false, error: { code: 'TURNOVER_PERIOD_REVERSED' } });
    expect(dialogOpened).toBe(false);
  });

  it('reports an empty statement before the dialog', async () => {
    let dialogOpened = false;
    const exported = await buildExport({ statement: emptyStatement }).execute({
      request: request(),
      chooseDestination: async () => {
        dialogOpened = true;
        return null;
      },
    });

    expect(exported).toMatchObject({ ok: false, error: { code: 'EXPORT_EMPTY_SELECTION' } });
    expect(dialogOpened).toBe(false);
  });

  it('names the file after the period and the holder filters and describes them in the heading', async () => {
    const written: SpreadsheetTable[] = [];
    const names: string[] = [];
    const exported = await buildExport({
      statement: statementOf([warehouseHolder, unitHolder]),
      written,
    }).execute({
      request: request({ personId: 'p-1' }),
      chooseDestination: async (name) => {
        names.push(name);
        return '/tmp/out.xlsx';
      },
    });

    expect(exported).toEqual({
      ok: true,
      value: { status: 'CREATED', filePath: '/tmp/out.xlsx', rowCount: 1 },
    });
    expect(names).toEqual(['Оборотна відомість 01.03.2026 — 31.03.2026 — Бачурний.xlsx']);
    expect(written[0]?.sheetName).toBe('Оборотна відомість');
    expect(written[0]?.heading).toEqual(
      expect.arrayContaining([
        'Оборотна відомість',
        'Період: 01.03.2026 — 31.03.2026',
        'Відповідальна особа: Бачурний',
        'Вартість — за поточною ціною картки',
      ]),
    );
  });

  it('reports a cancelled dialog as an outcome and writes nothing', async () => {
    const written: SpreadsheetTable[] = [];
    const exported = await buildExport({
      statement: statementOf([warehouseHolder]),
      written,
    }).execute({ request: request(), chooseDestination: async () => null });

    expect(exported).toEqual({ ok: true, value: { status: 'CANCELLED' } });
    expect(written).toEqual([]);
  });
});

describe('buildTurnoverTable', () => {
  it('writes a single-holder card on one row and a split card as a position row with holders below', () => {
    const single = buildTurnoverTable({
      statement: statementOf([warehouseHolder]),
      heading: ['h'],
    });
    const split = buildTurnoverTable({
      statement: statementOf([warehouseHolder, unitHolder]),
      heading: ['h'],
    });

    expect(single.columns).toHaveLength(17);
    expect(single.rows.map((row) => row.role)).toEqual([undefined, 'TOTAL']);
    expect(split.rows.map((row) => row.role)).toEqual(['GROUP', undefined, undefined, 'TOTAL']);
    expect(split.rows[1]?.cells[6]).toEqual({ kind: 'TEXT', value: 'Склад' });
    expect(split.rows[1]?.cells[7]).toEqual({ kind: 'TEXT', value: 'Не закріплено' });
    expect(split.rows[2]?.cells[7]).toEqual({ kind: 'TEXT', value: 'Бачурний' });
    expect(split.rows[0]?.cells[8]).toEqual({ kind: 'QUANTITY', milli: 5000 });
  });

  it('writes the inventory number as its own text column and leaves it empty without one', () => {
    const numbered = statementOf([warehouseHolder]);
    const withNumber = {
      ...numbered,
      items: numbered.items.map((card) => ({ ...card, inventoryNumber: '00123' })),
    };

    const filled = buildTurnoverTable({ statement: withNumber, heading: ['h'] });
    const empty = buildTurnoverTable({ statement: numbered, heading: ['h'] });

    expect(filled.columns[3]?.title).toBe('Інвентарний номер');
    expect(filled.rows[0]?.cells[3]).toEqual({ kind: 'TEXT', value: '00123' });
    expect(empty.rows[0]?.cells[3]).toEqual({ kind: 'TEXT', value: '' });
  });

  it('shows «—» and the note for a negative balance and counts it as zero in the totals', () => {
    const negative = holder({
      openingMilli: -2000,
      closingMilli: -2000,
      openingValueMinor: null,
      closingValueMinor: null,
      hasContradiction: true,
    });

    const table = buildTurnoverTable({ statement: statementOf([negative]), heading: ['h'] });

    expect(table.rows[0]?.cells[9]).toEqual({ kind: 'TEXT', value: '—' });
    expect(table.rows[0]?.cells[15]).toEqual({ kind: 'TEXT', value: '—' });
    expect(table.rows[0]?.cells[16]).toEqual({ kind: 'TEXT', value: 'Суперечливі дати операцій' });
    expect(table.rows[1]?.cells[9]).toEqual({ kind: 'MONEY', minor: 0 });
  });

  it('closes the table with the position count and the four money totals and sums no quantity', () => {
    const table = buildTurnoverTable({
      statement: statementOf([warehouseHolder, unitHolder]),
      heading: ['h'],
    });
    const total = table.rows[table.rows.length - 1];

    expect(total?.role).toBe('TOTAL');
    expect(total?.cells[1]).toEqual({ kind: 'TEXT', value: 'Разом: 1 поз.' });
    expect(total?.cells.map((cell) => cell.kind)).toEqual([
      'TEXT',
      'TEXT',
      'TEXT',
      'TEXT',
      'TEXT',
      'TEXT',
      'TEXT',
      'TEXT',
      'TEXT',
      'MONEY',
      'TEXT',
      'MONEY',
      'TEXT',
      'MONEY',
      'TEXT',
      'MONEY',
      'TEXT',
    ]);
    expect(total?.cells[9]).toEqual({ kind: 'MONEY', minor: 500 });
    expect(total?.cells[11]).toEqual({ kind: 'MONEY', minor: 200 });
    expect(total?.cells[13]).toEqual({ kind: 'MONEY', minor: 200 });
    expect(total?.cells[15]).toEqual({ kind: 'MONEY', minor: 500 });
  });
});
