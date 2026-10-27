import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, ok } from '../../src/domain/result';
import type { Handle } from '../../src/main/ipc/handle';
import {
  registerExcelImportIpc,
  type ExcelImportModule,
} from '../../src/main/modules/excel-import';
import { excelImportChannels } from '../../src/shared/excel-import/contract';

type Handler = (request: unknown) => Promise<{ ok: boolean; error?: { code: string } }>;
const handlers = new Map<string, Handler>();
const handle = ((channel: { name: string }, handler: Handler) => {
  handlers.set(channel.name, handler);
}) as unknown as Handle;

const column = (index: number) => ({ kind: 'COLUMN' as const, column: index });
const none = { kind: 'NONE' as const };
const mapping = {
  NOMENCLATURE_NUMBER: column(0),
  INVENTORY_NUMBER: none,
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: { kind: 'FIXED' as const, value: 'Склад' },
  PERSON: none,
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
  SOURCE: none,
};
const sourceOf = (filePath: string) => ({ filePath, sheet: 'Аркуш', headerRow: 1 });
const importRequestOf = (filePath: string) => ({
  source: sourceOf(filePath),
  mapping,
  parameters: {
    operationTypeId: 'type-1',
    operationDate: '2026-10-15',
    basisDocumentId: null,
    existingCardPolicy: 'SKIP' as const,
    writeOffOperationTypeId: null,
    writeOffBasisDocumentId: null,
  },
  decisions: { rows: [], references: [], enrichments: [] },
  overrides: [],
});

const inspect = vi.fn(async () => ok({ status: 'OPENED' as const }));
const reconcile = vi.fn(async () => ok({}));
const preview = vi.fn(async () => ok({}));
const commit = vi.fn(async () => ok({}));
const chooseSource = vi.fn<() => Promise<string | null>>();

function register() {
  const chosen = new Set<string>();
  const module = {
    inspection: { inspect },
    reconciliation: { reconcile },
    preview: { preview },
    commands: { commit },
    files: {
      chooseSource,
      isChosen: (path: string) => chosen.has(path),
      remember: (path: string) => chosen.add(path),
    },
  } as unknown as ExcelImportModule;
  registerExcelImportIpc(handle, module);
}

const call = (channel: { name: string }, request: unknown) => {
  const handler = handlers.get(channel.name);
  if (handler === undefined) throw new Error(`No handler for ${channel.name}`);
  return handler(request);
};

beforeEach(() => {
  handlers.clear();
  vi.clearAllMocks();
  register();
});

describe('excelImport IPC', () => {
  it('opens the dialog, remembers the file and passes its path on', async () => {
    chooseSource.mockResolvedValue('/picked.xlsx');
    const result = await call(excelImportChannels.inspect, {
      filePath: null,
      sheet: null,
      headerRow: null,
    });
    expect(result.ok).toBe(true);
    expect(inspect).toHaveBeenCalledWith({
      filePath: '/picked.xlsx',
      sheet: null,
      headerRow: null,
    });
    const again = await call(excelImportChannels.preview, importRequestOf('/picked.xlsx'));
    expect(again.ok).toBe(true);
    expect(preview).toHaveBeenCalledOnce();
  });

  it('reports a dismissed dialog without reading anything', async () => {
    chooseSource.mockResolvedValue(null);
    const result = await call(excelImportChannels.inspect, {
      filePath: null,
      sheet: null,
      headerRow: null,
    });
    expect(result).toEqual({ ok: true, value: { status: 'CANCELLED' } });
    expect(inspect).not.toHaveBeenCalled();
  });

  it('refuses a path main never handed out, on every channel', async () => {
    const requests: [{ name: string }, unknown][] = [
      [excelImportChannels.inspect, { filePath: '/etc/passwd.xlsx', sheet: null, headerRow: null }],
      [excelImportChannels.reconcile, { source: sourceOf('/other.xlsx'), mapping }],
      [excelImportChannels.preview, importRequestOf('/other.xlsx')],
      [excelImportChannels.commit, importRequestOf('/other.xlsx')],
    ];
    for (const [channel, request] of requests) {
      const result = await call(channel, request);
      expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_FILE_NOT_CHOSEN' } });
    }
    expect(inspect).not.toHaveBeenCalled();
    expect(reconcile).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('serves a chosen file on reconcile and commit', async () => {
    chooseSource.mockResolvedValue('/picked.xlsx');
    await call(excelImportChannels.inspect, { filePath: null, sheet: null, headerRow: null });
    expect(
      (await call(excelImportChannels.reconcile, { source: sourceOf('/picked.xlsx'), mapping })).ok,
    ).toBe(true);
    expect((await call(excelImportChannels.commit, importRequestOf('/picked.xlsx'))).ok).toBe(true);
    expect(reconcile).toHaveBeenCalledOnce();
    expect(commit).toHaveBeenCalledOnce();
  });

  it('keeps a use-case refusal as it is', async () => {
    chooseSource.mockResolvedValue('/picked.xlsx');
    await call(excelImportChannels.inspect, { filePath: null, sheet: null, headerRow: null });
    commit.mockResolvedValueOnce(err({ code: 'IMPORT_DECISION_STALE', message: 'x' }) as never);
    const result = await call(excelImportChannels.commit, importRequestOf('/picked.xlsx'));
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_DECISION_STALE' } });
  });
});
