import { describe, expect, it } from 'vitest';
import type { DocumentQueries } from '../../src/application/documents/document-queries';
import {
  InventoryAsOfExport,
  InventoryAsOfQueries,
} from '../../src/application/inventory/inventory-as-of';
import type {
  InventoryAsOfReader,
  InventoryExportRow,
} from '../../src/application/inventory/ports';
import type { SpreadsheetTable, SpreadsheetWriter } from '../../src/application/export/spreadsheet';
import type { ReferenceQuery } from '../../src/application/references/reference-query';
import { ok } from '../../src/domain/result';
import type { InventoryAsOfContradictionDto } from '../../src/shared/inventory/contract';

type Call =
  | { method: 'search'; asOf: string; query: unknown }
  | { method: 'listForExport'; asOf: string }
  | { method: 'contradictions'; asOf: string };

function fakeReader(
  input: {
    rows?: readonly InventoryExportRow[];
    contradictions?: readonly InventoryAsOfContradictionDto[];
  } = {},
) {
  const calls: Call[] = [];
  const reader: InventoryAsOfReader & { calls: Call[] } = {
    calls,
    search: (query, asOf) => {
      calls.push({ method: 'search', asOf, query });
      return ok({
        items: [],
        total: 0,
        limit: 1,
        offset: 0,
        contradictions: input.contradictions ?? [],
      });
    },
    listForExport: (_filters, asOf) => {
      calls.push({ method: 'listForExport', asOf });
      return ok(input.rows ?? []);
    },
    contradictions: (_filters, asOf) => {
      calls.push({ method: 'contradictions', asOf });
      return ok(input.contradictions ?? []);
    },
    filterOptions: () => ok({ BOOK: [], CATEGORY: [], SOURCE: [], LOCATION: [], PERSON: [] }),
  };
  return reader;
}

function exportRow(): InventoryExportRow {
  return {
    id: 'inventory-1',
    nomenclatureNumber: 'N-A',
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
        locationName: 'Склад',
        personId: null,
        personName: null,
        servedSince: null,
        serviceText: 'на зберіганні',
        servicePeriodText: null,
        quantityMilli: 5000,
        valueMinor: 5000,
      },
    ],
  };
}

function contradiction(): InventoryAsOfContradictionDto {
  return {
    inventoryItemId: 'A',
    nomenclatureNumber: 'N-A',
    inventoryNumber: null,
    name: 'Майно А',
    locationName: 'Склад',
    personName: null,
    servedSince: null,
    quantityMilli: -2000,
  };
}

function buildExport(input: {
  today: string;
  rows?: readonly InventoryExportRow[];
  contradictions?: readonly InventoryAsOfContradictionDto[];
  written?: SpreadsheetTable[];
}) {
  const writer: SpreadsheetWriter = {
    write: async ({ table }) => {
      input.written?.push(table);
      return ok(undefined);
    },
  };
  const references: ReferenceQuery = { get: async () => ok(null) };
  const documents: Pick<DocumentQueries, 'list'> = {
    list: async () => ok({ items: [], total: 0, limit: 1, offset: 0 }),
  };
  return new InventoryAsOfExport(
    fakeReader(input),
    references,
    writer,
    documents,
    () => input.today,
    () => new Date(2026, 9, 5, 12, 0),
  );
}

describe('InventoryAsOfQueries', () => {
  it('refuses a date that is not on the calendar without reading', async () => {
    const reader = fakeReader();
    const queries = new InventoryAsOfQueries(reader, () => '2026-10-05');

    const result = await queries.search({ query: '', asOf: '2026-02-30' });

    expect(result).toMatchObject({ ok: false, error: { code: 'AS_OF_DATE_INVALID' } });
    expect(reader.calls).toEqual([]);
  });

  it('refuses a date after today without reading', async () => {
    const reader = fakeReader();
    const queries = new InventoryAsOfQueries(reader, () => '2026-10-05');

    const result = await queries.search({ query: '', asOf: '2026-10-06' });

    expect(result).toMatchObject({ ok: false, error: { code: 'AS_OF_DATE_IN_FUTURE' } });
    expect(reader.calls).toEqual([]);
  });

  it('accepts today and normalizes the page bounds like the live list', async () => {
    const reader = fakeReader();
    const queries = new InventoryAsOfQueries(reader, () => '2026-10-05');

    await queries.search({ query: '  рукавиці ', asOf: '2026-10-05', limit: 9999 });

    expect(reader.calls).toEqual([
      {
        method: 'search',
        asOf: '2026-10-05',
        query: expect.objectContaining({
          query: 'рукавиці',
          limit: 200,
          offset: 0,
          state: 'ACTIVE',
        }),
      },
    ]);
  });
});

describe('InventoryAsOfExport', () => {
  it('refuses a bad date before the destination dialog opens', async () => {
    let dialogOpened = false;
    const exported = await buildExport({ today: '2026-10-05' }).execute({
      asOf: '2026-10-06',
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => {
        dialogOpened = true;
        return null;
      },
    });

    expect(exported).toMatchObject({ ok: false, error: { code: 'AS_OF_DATE_IN_FUTURE' } });
    expect(dialogOpened).toBe(false);
  });

  it('reports an empty selection before the dialog', async () => {
    let dialogOpened = false;
    const exported = await buildExport({ today: '2026-10-05', rows: [] }).execute({
      asOf: '2026-10-05',
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => {
        dialogOpened = true;
        return null;
      },
    });

    expect(exported).toMatchObject({ ok: false, error: { code: 'EXPORT_EMPTY_SELECTION' } });
    expect(dialogOpened).toBe(false);
  });

  it('names the file after the date and puts the notes and warnings in the heading', async () => {
    const written: SpreadsheetTable[] = [];
    const names: string[] = [];
    const exported = await buildExport({
      today: '2026-10-05',
      rows: [exportRow()],
      contradictions: [contradiction()],
      written,
    }).execute({
      asOf: '2026-03-10',
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async (name) => {
        names.push(name);
        return '/tmp/out.xlsx';
      },
    });

    expect(exported).toEqual({
      ok: true,
      value: { status: 'CREATED', filePath: '/tmp/out.xlsx', rowCount: 1 },
    });
    expect(names).toEqual(['Залишки на 10.03.2026.xlsx']);
    expect(written[0]?.heading).toEqual(
      expect.arrayContaining([
        'Залишки на дату',
        'Станом на 10.03.2026',
        'Вартість — за поточною ціною картки',
        'Суперечливі дати операцій: N-A · Склад · −2',
      ]),
    );
  });
});
