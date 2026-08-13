import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAccountingApi } from '../../src/preload/accounting-api';
import { ipcChannels } from '../../src/shared/ipc/channels';
import { createDiagnosticsLogger } from '../../src/infrastructure/logging';
import { openDatabase } from '../../src/infrastructure/database/connection';
import { createIpcServices } from '../../src/main/composition-root';
import { CatalogQueryError } from '../../src/application/ports/catalog-repositories';
import {
  registerHandlers,
  type IpcHandler,
  type IpcServices,
} from '../../src/main/register-ipc';
import {
  inventorySearchRequestSchema,
  operationPostRequestSchema,
} from '../../src/shared/schemas';

describe('typed IPC request schemas', () => {
  it('rejects a negative operation quantity at the transport boundary', () => {
    const result = operationPostRequestSchema.safeParse({
      kind: 'RECEIPT',
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantity: -1 }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects unknown keys consistently', () => {
    const result = inventorySearchRequestSchema.safeParse({
      query: '',
      includeArchived: false,
      unexpectedPrivilege: 'ipcRenderer',
    });

    expect(result.success).toBe(false);
  });
});

describe('preload accounting API', () => {
  it('exposes only frozen AccountingApi capabilities', () => {
    const api = createAccountingApi(async () => ({ ok: true, value: undefined }));

    expect(Object.keys(api)).toEqual([
      'inventory',
      'operations',
      'documents',
      'references',
      'data',
    ]);
    expect(Object.keys(api.inventory)).toEqual([
      'search',
      'getCard',
      'create',
      'update',
      'archive',
    ]);
    expect(Object.keys(api.operations)).toEqual([
      'post',
      'update',
      'deletePosted',
      'setBasisDocument',
    ]);
    expect(Object.keys(api.documents)).toEqual([
      'list',
      'getCard',
      'create',
      'update',
      'setStatus',
      'link',
    ]);
    expect(Object.keys(api.references)).toEqual([
      'list',
      'create',
      'update',
      'deactivate',
      'listDocumentTypeStatuses',
      'setDocumentTypeStatusOrder',
      'setDocumentTypeStatusFinality',
    ]);
    expect(Object.keys(api.data)).toEqual(['rebuildBalances']);
    expect('ipcRenderer' in api).toBe(false);
    expect('invoke' in api).toBe(false);
    expect(Object.isFrozen(api)).toBe(true);
    expect(Object.values(api).every(Object.isFrozen)).toBe(true);
  });

  it('routes each capability through its dedicated channel and serializable payload', async () => {
    const invocations: { channel: string; request: unknown }[] = [];
    const api = createAccountingApi(async (channel, request) => {
      invocations.push({ channel, request });
      return { ok: true, value: undefined };
    });

    await api.inventory.getCard('inventory-1');
    await api.operations.update('operation-1', {
      kind: 'OPENING',
      state: 'DRAFT',
      operationDate: '2026-08-13',
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantity: 1 }],
    });
    await api.documents.setStatus('document-1', 'status-1');
    await api.references.list({ kind: 'LOCATION' });
    await api.data.rebuildBalances();

    expect(invocations).toEqual([
      {
        channel: ipcChannels.inventoryGetCard,
        request: { id: 'inventory-1' },
      },
      {
        channel: ipcChannels.operationUpdate,
        request: {
          id: 'operation-1',
          request: {
            kind: 'OPENING',
            state: 'DRAFT',
            operationDate: '2026-08-13',
            note: null,
            documentId: null,
            source: null,
            destination: { locationId: 'location-1', personId: null },
            lines: [{ inventoryItemId: 'inventory-1', quantity: 1 }],
          },
        },
      },
      {
        channel: ipcChannels.documentSetStatus,
        request: { id: 'document-1', statusId: 'status-1' },
      },
      {
        channel: ipcChannels.referenceList,
        request: { kind: 'LOCATION' },
      },
      {
        channel: ipcChannels.dataRebuildBalances,
        request: undefined,
      },
    ]);
  });
});

function createStubIpcServices(): IpcServices {
  const successfulVoid = async () => ({ ok: true as const, value: undefined });
  const emptyPage = async () => ({ items: [], total: 0, limit: 50, offset: 0 });
  const emptyList = async () => [];
  return {
    inventory: {
      search: emptyPage,
      getCard: async () => null,
      create: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      update: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      archive: successfulVoid,
    },
    operations: {
      execute: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      update: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      deletePosted: successfulVoid,
      setBasisDocument: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
    },
    documents: {
      list: emptyPage,
      getCard: async () => null,
      create: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      update: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      setStatus: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      linkDocuments: successfulVoid,
    },
    references: {
      listLocations: emptyList,
      listResponsiblePeople: emptyList,
      listDocumentTypes: emptyList,
      listStatuses: emptyList,
      createLocation: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      createResponsiblePerson: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      createDocumentType: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      createStatus: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      updateLocation: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      updateResponsiblePerson: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      updateDocumentType: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      updateStatus: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      deactivateLocation: successfulVoid,
      deactivateResponsiblePerson: successfulVoid,
      deactivateDocumentType: successfulVoid,
      deactivateStatus: successfulVoid,
      listDocumentTypeStatuses: emptyList,
      setDocumentTypeStatusOrder: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
      setDocumentTypeStatusFinality: async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'failure' } }),
    },
    data: {
      execute: async () => ({
        ok: true,
        value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
      }),
    },
  };
}

function registerForTest(services: IpcServices, trusted = true) {
  const handlers = new Map<string, IpcHandler>();
  const diagnostics = { error: vi.fn() };
  registerHandlers({
    registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
    services,
    isTrustedSender: () => trusted,
    diagnostics,
  });
  return { handlers, diagnostics };
}

describe('main-process IPC handlers', () => {
  it('registers exactly the typed channel allowlist', () => {
    const { handlers } = registerForTest(createStubIpcServices());

    expect([...handlers.keys()].sort()).toEqual(
      [...Object.values(ipcChannels)].sort(),
    );
  });

  it('rejects a negative quantity before calling the operation use case', async () => {
    const services = createStubIpcServices();
    services.operations.execute = vi.fn(services.operations.execute);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(ipcChannels.operationPost)?.(
      {} as never,
      {
        kind: 'RECEIPT',
        state: 'POSTED',
        operationDate: '2026-08-13',
        note: null,
        documentId: null,
        source: null,
        destination: { locationId: 'location-1', personId: null },
        lines: [{ inventoryItemId: 'inventory-1', quantity: -1 }],
      },
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'INVALID_REQUEST',
        message: 'Некоректні дані запиту',
      },
    });
    expect(services.operations.execute).not.toHaveBeenCalled();
  });

  it('rejects an untrusted sender before calling a query', async () => {
    const services = createStubIpcServices();
    services.inventory.search = vi.fn(services.inventory.search);
    const { handlers } = registerForTest(services, false);

    const result = await handlers.get(ipcChannels.inventorySearch)?.(
      {} as never,
      { query: '' },
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UNAUTHORIZED_IPC_SENDER',
        message: 'Запит надійшов із недозволеного контексту',
      },
    });
    expect(services.inventory.search).not.toHaveBeenCalled();
  });

  it('returns serializable query values and removes application error details', async () => {
    const services = createStubIpcServices();
    services.inventory.getCard = async () => null;
    services.operations.deletePosted = async () => ({
      ok: false,
      error: {
        code: 'OPERATION_NOT_FOUND',
        message: 'Операцію не знайдено',
        operationId: 'secret-operation-id',
      },
    });
    const { handlers } = registerForTest(services);

    const queryResult = await handlers.get(ipcChannels.inventoryGetCard)?.(
      {} as never,
      { id: 'inventory-1' },
    );
    const commandResult = await handlers.get(
      ipcChannels.operationDeletePosted,
    )?.({} as never, { id: 'secret-operation-id' });

    expect(queryResult).toEqual({ ok: true, value: null });
    expect(commandResult).toEqual({
      ok: false,
      error: { code: 'OPERATION_NOT_FOUND', message: 'Операцію не знайдено' },
    });
  });

  it('contains thrown exceptions and emits only diagnostic metadata', async () => {
    const services = createStubIpcServices();
    services.inventory.search = async () => {
      throw new Error('inventory 007 personal-name');
    };
    const { handlers, diagnostics } = registerForTest(services);

    const result = await handlers.get(ipcChannels.inventorySearch)?.(
      {} as never,
      { query: '' },
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Не вдалося виконати запит',
      },
    });
    expect(diagnostics.error).toHaveBeenCalledWith({
      code: 'INTERNAL_ERROR',
      module: ipcChannels.inventorySearch,
      error: expect.any(Error),
    });
  });

  it('translates typed query failures without exposing exception details', async () => {
    const services = createStubIpcServices();
    services.inventory.search = async () => {
      throw new CatalogQueryError(
        'CATALOG_VALUE_OVERFLOW',
        'Облікове значення перевищує безпечний діапазон',
      );
    };
    const { handlers, diagnostics } = registerForTest(services);

    const result = await handlers.get(ipcChannels.inventorySearch)?.(
      {} as never,
      { query: '' },
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'CATALOG_VALUE_OVERFLOW',
        message: 'Облікове значення перевищує безпечний діапазон',
      },
    });
    expect(result).not.toHaveProperty('error.stack');
    expect(diagnostics.error).not.toHaveBeenCalled();
  });
});

describe('redacted diagnostics', () => {
  it('logs required metadata and stack frames without business content', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'accounting-log-'));
    try {
      const logger = createDiagnosticsLogger({
        directory,
        now: () => new Date('2026-08-13T09:00:00.000Z'),
      });
      const inventoryNumber = 'INV-SECRET-007';
      const inventoryName = 'Sensitive Printer';
      const responsiblePerson = 'Secret Person';
      const documentNumber = 'DOC-SECRET-42';
      const note = 'confidential note';

      logger.error({
        code: 'INTERNAL_ERROR',
        module: ipcChannels.inventorySearch,
        error: new Error(
          `${inventoryNumber} ${inventoryName} ${responsiblePerson} ${documentNumber} quantity=87654321 price=987654321 ${note}`,
        ),
      });

      const record = readFileSync(
        path.join(directory, 'accounting.log'),
        'utf8',
      );
      expect(JSON.parse(record)).toMatchObject({
        timestamp: '2026-08-13T09:00:00.000Z',
        severity: 'ERROR',
        code: 'INTERNAL_ERROR',
        module: ipcChannels.inventorySearch,
      });
      expect(record).toContain('ipc-handlers.test.ts');
      expect(record).not.toContain(inventoryNumber);
      expect(record).not.toContain(inventoryName);
      expect(record).not.toContain(responsiblePerson);
      expect(record).not.toContain(documentNumber);
      expect(record).not.toContain('87654321');
      expect(record).not.toContain('987654321');
      expect(record).not.toContain(note);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('rotates at five megabytes and retains three log files total', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'accounting-log-'));
    try {
      writeFileSync(
        path.join(directory, 'accounting.log'),
        Buffer.alloc(5 * 1024 * 1024 - 1),
      );
      writeFileSync(path.join(directory, 'accounting.log.1'), 'previous-one');
      writeFileSync(path.join(directory, 'accounting.log.2'), 'previous-two');
      const logger = createDiagnosticsLogger({ directory });

      logger.error({
        code: 'INTERNAL_ERROR',
        module: ipcChannels.dataRebuildBalances,
        error: new Error('hidden'),
      });

      expect(readFileSync(path.join(directory, 'accounting.log.1')).byteLength).toBe(
        5 * 1024 * 1024 - 1,
      );
      expect(readFileSync(path.join(directory, 'accounting.log.2'), 'utf8')).toBe(
        'previous-one',
      );
      expect(() => readFileSync(path.join(directory, 'accounting.log.3'))).toThrow();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('IPC composition', () => {
  it('wires real SQLite adapters into application capabilities', async () => {
    const database = openDatabase(':memory:');
    try {
      const services = createIpcServices(database.sqlite);

      await expect(services.inventory.search({ query: '' })).resolves.toEqual({
        items: [],
        total: 0,
        limit: 50,
        offset: 0,
      });
      await expect(services.references.listLocations()).resolves.toEqual([]);
      await expect(services.data.execute()).resolves.toEqual({
        ok: true,
        value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
      });
    } finally {
      database.close();
    }
  });
});
