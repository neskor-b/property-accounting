import type { IpcMainInvokeEvent } from 'electron';
import { ok } from '../../src/domain/result';
import { InventoryExport } from '../../src/application/inventory/inventory-export';
import { createHandle } from '../../src/main/ipc/handle';
import type { IpcHandler } from '../../src/main/ipc/secure-handler';
import { inventoryChannels } from '../../src/shared/inventory/contract';
import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { SqliteReferenceStore } from '../../src/infrastructure/database/references/sqlite-reference-store';

describe('reference read failures', () => {
  const system = { createId: () => 'reference', now: () => '2026-10-09' };
  it('returns storage failure on a closed connection', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    const store = new SqliteReferenceStore(sqlite, system);
    sqlite.close();
    await expect(store.get('ACCOUNTING_BOOK', 'book')).resolves.toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });
  });
  it('lets programming defects propagate', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    try {
      vi.spyOn(sqlite, 'prepare').mockImplementation(() => {
        throw new TypeError('reference bug');
      });
      await expect(
        new SqliteReferenceStore(sqlite, system).get('ACCOUNTING_BOOK', 'book'),
      ).rejects.toThrow(TypeError);
    } finally {
      sqlite.close();
    }
  });
});

it('returns STORAGE_FAILURE through IPC when export storage closes in the destination dialog', async () => {
  const sqlite = new BetterSqlite3(':memory:');
  const references = new SqliteReferenceStore(sqlite, {
    createId: () => 'id',
    now: () => '2026-10-10',
  });
  const write = vi.fn(async () => ok(undefined));
  const exportList = new InventoryExport(
    {
      listForExport: () =>
        ok([
          {
            id: 'inventory',
            nomenclatureNumber: '1',
            inventoryNumber: null,
            name: 'Test',
            unit: 'шт.',
            unitPriceMinor: 100,
            bookId: 'book',
            bookName: 'Book',
            categoryId: null,
            categoryName: null,
            sourceId: null,
            sourceName: null,
            sheet: null,
            isActive: true,
            serviceState: { kind: 'NONE' },
            serviceStateText: '—',
            totalQuantityMilli: 0,
            totalValueMinor: 0,
            holderQuantityMilli: null,
            holderValueMinor: null,
            createdAt: '2026-10-10',
            updatedAt: '2026-10-10',
            holders: [],
          },
        ]),
    },
    references,
    { write },
    { list: async () => ok({ items: [], total: 0, limit: 1, offset: 0 }) },
  );
  const handlers = new Map<string, IpcHandler>();
  const diagnostics = { error: vi.fn() };
  const handle = createHandle({
    registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
    isTrustedSender: () => true,
    diagnostics,
  });
  handle(inventoryChannels.exportList, (request) =>
    exportList.execute({
      filters: request,
      holderScope: request.holderScope,
      chooseDestination: async () => {
        sqlite.close();
        return '/tmp/export.xlsx';
      },
    }),
  );
  const handler = handlers.get(inventoryChannels.exportList.name);
  if (!handler) throw new Error('export channel missing');
  const result = await handler({} as IpcMainInvokeEvent, {
    query: '',
    bookId: 'book',
    holderScope: 'HOLDER',
  });
  expect(result).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
  expect(write).not.toHaveBeenCalled();
  expect(diagnostics.error).toHaveBeenCalledTimes(1);
});
