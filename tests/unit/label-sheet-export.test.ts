import { describe, expect, it, vi } from 'vitest';
import { err, ok, type Result } from '../../src/domain/result';
import type { InventoryReadFailure } from '../../src/application/inventory/failures';
import type { InventoryListQuery } from '../../src/application/inventory/ports';
import { LabelSheetExport } from '../../src/application/labels/label-sheet-export';
import type {
  LabelSheet,
  LabelSheetWriter,
  LabelWriteFailure,
} from '../../src/application/labels/ports';
import type { InventorySummaryDto } from '../../src/shared/inventory/contract';
import type { LabelsGenerateRequest } from '../../src/shared/labels/contract';
import type { PageDto } from '../../src/shared/page';

function card(id: string, overrides: Partial<InventorySummaryDto> = {}): InventorySummaryDto {
  return {
    id,
    inventoryNumber: `N-${id}`,
    name: `Назва ${id}`,
    unit: 'шт.',
    unitPriceMinor: 100,
    bookId: null,
    bookName: null,
    categoryId: null,
    categoryName: null,
    sheet: null,
    isActive: true,
    serviceState: { kind: 'NONE' },
    serviceStateText: '—',
    totalQuantityMilli: 0,
    totalValueMinor: 0,
    holderQuantityMilli: null,
    holderValueMinor: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function fakeReader(cards: readonly InventorySummaryDto[]) {
  const queries: InventoryListQuery[] = [];
  return {
    queries,
    search(query: InventoryListQuery): Result<PageDto<InventorySummaryDto>, InventoryReadFailure> {
      queries.push(query);
      const items = cards.filter((item) => query.ids?.includes(item.id));
      return ok({ items, total: items.length, limit: query.limit, offset: query.offset });
    },
  };
}

function fakeWriter(result: Result<void, LabelWriteFailure> = ok(undefined)) {
  const sheets: { destinationPath: string; sheet: LabelSheet }[] = [];
  const writer: LabelSheetWriter = {
    async write(input) {
      sheets.push(input);
      return result;
    },
  };
  return { sheets, writer };
}

function request(
  overrides: Partial<LabelsGenerateRequest> = {},
  cards: LabelsGenerateRequest['cards'] = [{ inventoryItemId: 'a', copies: 2 }],
): LabelsGenerateRequest {
  return {
    cards,
    code: { kind: 'QR', fields: ['INVENTORY_NUMBER', 'NAME'] },
    grid: '3x8',
    ...overrides,
  };
}

function build(
  cards: readonly InventorySummaryDto[],
  writerResult?: Result<void, LabelWriteFailure>,
) {
  const reader = fakeReader(cards);
  const { sheets, writer } = fakeWriter(writerResult);
  const useCase = new LabelSheetExport(reader, writer, () => '2026-10-15');
  return { reader, sheets, useCase };
}

describe('LabelSheetExport', () => {
  it('expands copies in request order and writes one sheet', async () => {
    const { sheets, useCase } = build([card('a'), card('b')]);
    const result = await useCase.execute({
      request: request({}, [
        { inventoryItemId: 'b', copies: 1 },
        { inventoryItemId: 'a', copies: 2 },
      ]),
      chooseDestination: async () => '/tmp/out.pdf',
    });
    expect(result).toEqual(ok({ status: 'CREATED', filePath: '/tmp/out.pdf', labelCount: 3 }));
    expect(sheets).toHaveLength(1);
    expect(sheets[0].destinationPath).toBe('/tmp/out.pdf');
    expect(sheets[0].sheet.grid).toBe('3x8');
    expect(sheets[0].sheet.codeKind).toBe('QR');
    expect(sheets[0].sheet.labels.map((label) => label.captionNumber)).toEqual([
      'N-b',
      'N-a',
      'N-a',
    ]);
  });

  it('suggests «Етикетки ДД.ММ.РРРР.pdf»', async () => {
    const { useCase } = build([card('a')]);
    const choose = vi.fn(async () => null);
    await useCase.execute({ request: request(), chooseDestination: choose });
    expect(choose).toHaveBeenCalledWith('Етикетки 15.10.2026.pdf');
  });

  it('treats a dismissed dialog as CANCELLED and writes nothing', async () => {
    const { sheets, useCase } = build([card('a')]);
    const result = await useCase.execute({
      request: request(),
      chooseDestination: async () => null,
    });
    expect(result).toEqual(ok({ status: 'CANCELLED' }));
    expect(sheets).toHaveLength(0);
  });

  it('refuses an empty selection', async () => {
    const { useCase } = build([]);
    const result = await useCase.execute({
      request: request({}, []),
      chooseDestination: async () => '/x.pdf',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('LABELS_NONE_SELECTED');
  });

  it('refuses more than 500 labels before touching the database', async () => {
    const { reader, useCase } = build([card('a'), card('b')]);
    const choose = vi.fn(async () => '/x.pdf');
    const result = await useCase.execute({
      request: request({}, [
        { inventoryItemId: 'a', copies: 100 },
        { inventoryItemId: 'b', copies: 100 },
        { inventoryItemId: 'c', copies: 100 },
        { inventoryItemId: 'd', copies: 100 },
        { inventoryItemId: 'e', copies: 100 },
        { inventoryItemId: 'f', copies: 1 },
      ]),
      chooseDestination: choose,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('LABELS_TOO_MANY');
    expect(reader.queries).toHaveLength(0);
    expect(choose).not.toHaveBeenCalled();
  });

  it('accepts exactly 500 labels', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const { useCase } = build(ids.map((id) => card(id)));
    const result = await useCase.execute({
      request: request(
        {},
        ids.map((id) => ({ inventoryItemId: id, copies: 100 })),
      ),
      chooseDestination: async () => '/x.pdf',
    });
    expect(result).toEqual(ok({ status: 'CREATED', filePath: '/x.pdf', labelCount: 500 }));
  });

  it('names a missing card and never opens the dialog', async () => {
    const { useCase } = build([card('a')]);
    const choose = vi.fn(async () => '/x.pdf');
    const result = await useCase.execute({
      request: request({}, [
        { inventoryItemId: 'a', copies: 1 },
        { inventoryItemId: 'gone', copies: 1 },
      ]),
      chooseDestination: choose,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('LABEL_CARD_NOT_FOUND');
    expect(choose).not.toHaveBeenCalled();
  });

  it('reads archived cards too, in chunks of 200 ids', async () => {
    const cards = Array.from({ length: 250 }, (_, index) => card(`c${index}`));
    const { reader, useCase } = build(cards);
    const result = await useCase.execute({
      request: request(
        {},
        cards.map((item) => ({ inventoryItemId: item.id, copies: 1 })),
      ),
      chooseDestination: async () => '/x.pdf',
    });
    expect(result.ok).toBe(true);
    expect(reader.queries.map((query) => query.ids?.length)).toEqual([200, 50]);
    expect(reader.queries.every((query) => query.state === 'ALL' && query.query === '')).toBe(true);
  });

  it('fails on a content error before the dialog, naming the card', async () => {
    const { useCase } = build([card('a', { inventoryNumber: 'ІНВ-1' })]);
    const choose = vi.fn(async () => '/x.pdf');
    const result = await useCase.execute({
      request: request({ code: { kind: 'BARCODE' } }),
      chooseDestination: choose,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('LABEL_BARCODE_NOT_ASCII');
    expect(choose).not.toHaveBeenCalled();
  });

  it('passes a writer failure through', async () => {
    const failure = err({ code: 'LABEL_WRITE_FAILURE' as const, message: 'диск повний' });
    const { useCase } = build([card('a')], failure);
    const result = await useCase.execute({
      request: request(),
      chooseDestination: async () => '/x.pdf',
    });
    expect(result).toEqual(failure);
  });
});
