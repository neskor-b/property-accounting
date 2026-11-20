import { homeChannels } from '../../src/shared/home/contract';
import { dataQualityChannels } from '../../src/shared/data-quality/contract';
import { dataMergeChannels } from '../../src/shared/data-merge/contract';
import { labelsChannels } from '../../src/shared/labels/contract';
import { excelImportChannels } from '../../src/shared/excel-import/contract';
import {
  registerExcelImportIpc,
  type ExcelImportModule,
} from '../../src/main/modules/excel-import';
import { registerLabelsIpc, type LabelsModule } from '../../src/main/modules/labels';
import {
  registerDataQualityIpc,
  type DataQualityModule,
} from '../../src/main/modules/data-quality';
import { registerHomeIpc, createHomeModule, type HomeModule } from '../../src/main/modules/home';
import { dataChannels } from '../../src/shared/data/contract';
import { registerDataIpc, type DataModule } from '../../src/main/modules/data';
import {
  documentTemplatesChannels,
  generatedDocumentsChannels,
} from '../../src/shared/document-templates/contract';
import {
  createDocumentTemplatesModule,
  registerDocumentTemplatesIpc,
  type DocumentTemplatesModule,
} from '../../src/main/modules/document-templates';
import { operationsChannels } from '../../src/shared/operations/contract';
import type { RecordTagCommands } from '../../src/application/record-tags/record-tag-commands';
import { inventoryChannels } from '../../src/shared/inventory/contract';
import { registerInventoryIpc, type InventoryModule } from '../../src/main/modules/inventory';
import { documentsChannels } from '../../src/shared/documents/contract';
import { registerDocumentsIpc, type DocumentsModule } from '../../src/main/modules/documents';
import { documentTypesChannels } from '../../src/shared/document-types/contract';
import {
  createDocumentTypesModule,
  registerDocumentTypesIpc,
  type DocumentTypesModule,
} from '../../src/main/modules/document-types';
import { operationTypesChannels } from '../../src/shared/operation-types/contract';
import {
  createOperationTypesModule,
  registerOperationTypesIpc,
  type OperationTypesModule,
} from '../../src/main/modules/operation-types';
import {
  createOperationsModule,
  registerOperationsIpc,
  type OperationsModule,
} from '../../src/main/modules/operations';
import { describe, expect, it, vi } from 'vitest';
import type { IpcMainInvokeEvent } from 'electron';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAccountingApi } from '../../src/preload/accounting-api';
import { accountingChannelNames } from '../../src/shared/ipc/registry';
import { locationsChannels } from '../../src/shared/locations/contract';
import { referencesChannels } from '../../src/shared/references/contract';
import { responsiblePeopleChannels } from '../../src/shared/responsible-people/contract';
import { createHandle } from '../../src/main/ipc/handle';
import { registerLocationsIpc } from '../../src/main/modules/locations';
import { registerReferencesIpc } from '../../src/main/modules/references';
import { registerResponsiblePeopleIpc } from '../../src/main/modules/responsible-people';
import type { OpenExportedFileOutcome } from '../../src/main/exported-files';
import { createDiagnosticsLogger } from '../../src/infrastructure/logging';
import { openDatabase } from '../../src/infrastructure/database/connection';
import { createInventory, searchInventory } from '../support/create-inventory';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { seedConfiguration } from '../support/seed-configuration';
import PizZip from 'pizzip';
import { buildDocx, paragraph } from '../support/docx-fixture';
import { isTrustedIpcSender, removeRegisteredHandlers } from '../../src/main/composition-root';
import { applicationUrlFrom, configureWindowSecurity } from '../../src/main/create-main-window';

import { publicResult, type IpcHandler } from '../../src/main/ipc/secure-handler';

import {
  operationPostRequestSchema,
  type OperationPostRequest,
} from '../../src/shared/operations/contract';

describe('typed IPC request schemas', () => {
  it('rejects a negative operation quantity at the transport boundary', () => {
    const result = operationPostRequestSchema.safeParse({
      operationTypeId: 'receipt-external',
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: -1, servedSince: null }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects unknown keys consistently', () => {
    const result = inventoryChannels.search.request.safeParse({
      query: '',
      state: 'ACTIVE',
      unexpectedPrivilege: 'ipcRenderer',
    });

    expect(result.success).toBe(false);
  });

  it.each(['STORED', 'PARTIAL', 'IN_SERVICE'])(
    'accepts the service state filter %s',
    (serviceState) => {
      expect(
        inventoryChannels.search.request.safeParse({
          query: '',
          limit: 50,
          offset: 0,
          serviceState,
        }).success,
      ).toBe(true);
      expect(
        inventoryChannels.exportList.request.safeParse({
          query: '',
          holderScope: 'TOTAL',
          serviceState,
        }).success,
      ).toBe(true);
    },
  );

  it('accepts a dated search and export and rejects a malformed date or an unknown key', () => {
    expect(
      inventoryChannels.searchAsOf.request.safeParse({
        query: '',
        asOf: '2026-03-10',
        limit: 50,
        offset: 0,
      }).success,
    ).toBe(true);
    expect(
      inventoryChannels.exportAsOf.request.safeParse({
        query: '',
        asOf: '2026-03-10',
        holderScope: 'HOLDER',
      }).success,
    ).toBe(true);
    expect(
      inventoryChannels.searchAsOf.request.safeParse({ query: '', asOf: '10.03.2026' }).success,
    ).toBe(false);
    expect(inventoryChannels.searchAsOf.request.safeParse({ query: '' }).success).toBe(false);
    expect(
      inventoryChannels.exportAsOf.request.safeParse({
        query: '',
        asOf: '2026-03-10',
        holderScope: 'HOLDER',
        unexpectedPrivilege: 'ipcRenderer',
      }).success,
    ).toBe(false);
  });

  it('accepts a turnover search and export and rejects a malformed date, a service state or an unknown key', () => {
    const period = { from: '2026-03-01', to: '2026-03-31' };
    expect(
      inventoryChannels.searchTurnover.request.safeParse({ query: '', ...period }).success,
    ).toBe(true);
    expect(
      inventoryChannels.exportTurnover.request.safeParse({
        query: '',
        ...period,
        locationId: 'loc-1',
      }).success,
    ).toBe(true);
    expect(
      inventoryChannels.searchTurnover.request.safeParse({
        query: '',
        from: '01.03.2026',
        to: '2026-03-31',
      }).success,
    ).toBe(false);
    expect(
      inventoryChannels.searchTurnover.request.safeParse({ query: '', from: '2026-03-01' }).success,
    ).toBe(false);
    expect(
      inventoryChannels.searchTurnover.request.safeParse({
        query: '',
        ...period,
        serviceState: 'STORED',
      }).success,
    ).toBe(false);
    expect(
      inventoryChannels.exportTurnover.request.safeParse({
        query: '',
        ...period,
        unexpectedPrivilege: 'ipcRenderer',
      }).success,
    ).toBe(false);
  });

  it('accepts a list filter-options request and rejects a page bound or holder scope', () => {
    expect(
      inventoryChannels.filterOptions.request.safeParse({
        query: '',
        locationId: 'loc-1',
        personId: null,
      }).success,
    ).toBe(true);
    expect(
      inventoryChannels.filterOptions.request.safeParse({ query: '', limit: 20 }).success,
    ).toBe(false);
    expect(
      inventoryChannels.filterOptions.request.safeParse({ query: '', holderScope: 'HOLDER' })
        .success,
    ).toBe(false);
  });

  it('requires asOf on a dated filter-options request and rejects a malformed date', () => {
    expect(inventoryChannels.filterOptionsAsOf.request.safeParse({ query: '' }).success).toBe(
      false,
    );
    expect(
      inventoryChannels.filterOptionsAsOf.request.safeParse({ query: '', asOf: '01.10.2026' })
        .success,
    ).toBe(false);
    expect(
      inventoryChannels.filterOptionsAsOf.request.safeParse({ query: '', asOf: '2026-10-01' })
        .success,
    ).toBe(true);
  });

  it('rejects a turnover filter-options request carrying a service state', () => {
    expect(
      inventoryChannels.filterOptionsTurnover.request.safeParse({
        query: '',
        from: '2026-03-01',
        to: '2026-03-31',
        serviceState: 'STORED',
      }).success,
    ).toBe(false);
    expect(
      inventoryChannels.filterOptionsTurnover.request.safeParse({
        query: '',
        from: '2026-03-01',
        to: '2026-03-31',
      }).success,
    ).toBe(true);
  });

  it('rejects the withdrawn service state filter', () => {
    expect(
      inventoryChannels.search.request.safeParse({
        query: '',
        limit: 50,
        offset: 0,
        serviceState: 'WITHDRAWN',
      }).success,
    ).toBe(false);
    expect(
      inventoryChannels.exportList.request.safeParse({
        query: '',
        holderScope: 'TOTAL',
        serviceState: 'WITHDRAWN',
      }).success,
    ).toBe(false);
  });

  it('requires attachedDocumentId on card creation, accepting null', () => {
    const request = {
      nomenclatureNumber: 'INV-1',
      inventoryNumber: null,
      name: 'Printer',
      unit: 'шт.',
      unitPriceMinor: 100,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
    };

    expect(inventoryChannels.create.request.safeParse(request).success).toBe(false);
    expect(
      inventoryChannels.create.request.safeParse({ ...request, attachedDocumentId: null }).success,
    ).toBe(true);
  });

  it('rejects a service term on card creation', () => {
    const result = inventoryChannels.create.request.safeParse({
      nomenclatureNumber: 'INV-1',
      inventoryNumber: null,
      name: 'Printer',
      unit: 'шт.',
      unitPriceMinor: 100,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
      serviceTermChange: { kind: 'KEEP' },
    });

    expect(result.success).toBe(false);
  });

  it('accepts every editable inventory field as exact serializable values', () => {
    const request = {
      id: 'inventory-1',
      request: {
        nomenclatureNumber: '0000000000000000000000000000042',
        inventoryNumber: null,
        name: 'Printer',
        unit: 'шт.',
        unitPriceMinor: 100,
        bookId: null,
        sheet: '9',
        categoryId: 'category-1',
        sourceId: null,
      },
    };

    expect(inventoryChannels.update.request.parse(request)).toEqual(request);
  });

  it.each([{ kind: 'KEEP' }, { kind: 'SET', parts: { years: 1, months: 2, days: 3 } }])(
    'rejects the removed service term change %o',
    (serviceTermChange) => {
      const result = inventoryChannels.update.request.safeParse({
        id: 'inventory-1',
        request: {
          nomenclatureNumber: 'INV-1',
          inventoryNumber: null,
          name: 'Printer',
          unit: 'шт.',
          unitPriceMinor: 100,
          bookId: null,
          sheet: null,
          categoryId: null,
          sourceId: null,
          serviceTermChange,
        },
      });

      expect(result.success).toBe(false);
    },
  );

  it('rejects unknown inventory update fields', () => {
    const result = inventoryChannels.update.request.safeParse({
      id: 'inventory-1',
      request: {
        nomenclatureNumber: 'INV-1',
        inventoryNumber: null,
        name: 'Printer',
        unit: 'шт.',
        unitPriceMinor: 100,
        bookId: null,
        sheet: null,
        privilegedPath: '/tmp/database.sqlite',
      },
    });

    expect(result.success).toBe(false);
  });
});

describe('document template IPC boundary', () => {
  it('records a sanitized render failure and keeps the public result if diagnostics fail', () => {
    const failure = {
      ok: false as const,
      error: { code: 'TEMPLATE_RENDER_FAILED' as const, message: 'private template explanation' },
    };
    const diagnostics = { error: vi.fn() };
    expect(
      publicResult({
        result: failure,
        diagnostics,
        channel: generatedDocumentsChannels.generate.name,
      }),
    ).toEqual(failure);
    expect(diagnostics.error).toHaveBeenCalledWith({
      code: 'TEMPLATE_RENDER_FAILED',
      module: generatedDocumentsChannels.generate.name,
      error: expect.any(Error),
    });
    expect(diagnostics.error.mock.calls[0][0].error.message).toBe('TEMPLATE_RENDER_FAILED');
    expect(
      publicResult({
        result: failure,
        diagnostics: {
          error: () => {
            throw new Error('log unavailable');
          },
        },
        channel: generatedDocumentsChannels.generate.name,
      }),
    ).toEqual(failure);
  });
  it('publicResult carries links of CATALOG_RECORD_IN_USE and nothing else of the failure', () => {
    const links = [{ code: 'OPERATION' as const, count: 3, draftCount: 1 }];
    const failure = {
      ok: false as const,
      error: {
        code: 'CATALOG_RECORD_IN_USE' as const,
        message: 'Запис використовується',
        recordType: 'LOCATION',
        recordId: 'location-1',
        links,
      },
    };
    expect(
      publicResult({
        result: failure,
        diagnostics: { error: vi.fn() },
        channel: referencesChannels.delete.name,
      }),
    ).toEqual({
      ok: false,
      error: { code: 'CATALOG_RECORD_IN_USE', message: 'Запис використовується', links },
    });
  });
  it('publicResult preserves inventory usage and card id without exposing extra fields', () => {
    const links = [
      { code: 'OPERATION' as const, count: 3, draftCount: 1 },
      { code: 'DOCUMENT' as const, count: 2 },
      { code: 'BALANCE' as const, count: 1 },
    ];
    const failure = {
      ok: false as const,
      error: {
        code: 'INVENTORY_ITEM_IN_USE' as const,
        message: 'Картка майна використовується',
        inventoryItemId: 'card-1',
        links,
        storageDetail: 'private',
      },
    };
    expect(
      publicResult({
        result: failure,
        diagnostics: { error: vi.fn() },
        channel: inventoryChannels.archive.name,
      }),
    ).toEqual({
      ok: false,
      error: {
        code: 'INVENTORY_ITEM_IN_USE',
        message: 'Картка майна використовується',
        inventoryItemId: 'card-1',
        links,
      },
    });
  });
  it('records an inflection failure without exposing details', () => {
    const failure = {
      ok: false as const,
      error: { code: 'INFLECTION_FAILED' as const, message: 'Не вдалося відмінити значення' },
    };
    const diagnostics = { error: vi.fn() };
    expect(
      publicResult({
        result: failure,
        diagnostics,
        channel: documentTemplatesChannels.inflect.name,
      }),
    ).toEqual(failure);
    expect(diagnostics.error).toHaveBeenCalledWith({
      code: 'INFLECTION_FAILED',
      module: documentTemplatesChannels.inflect.name,
      error: expect.any(Error),
    });
  });
  it('registers all 23 document channels and rejects unknown input or untrusted senders', async () => {
    const expected = [
      'accounting:document-templates:list',
      'accounting:document-templates:get',
      'accounting:document-templates:import',
      'accounting:document-templates:rename',
      'accounting:document-templates:delete',
      'accounting:document-templates:open-original',
      'accounting:document-templates:set-field-kind',
      'accounting:document-templates:inflect',
      'accounting:document-templates:set-field-case',
      'accounting:document-templates:create-role',
      'accounting:document-templates:rename-role',
      'accounting:document-templates:delete-role',
      'accounting:document-templates:autofill',
      'accounting:document-templates:service-values',
      'accounting:generated-documents:generate',
      'accounting:generated-documents:list',
      'accounting:generated-documents:get-values',
      'accounting:generated-documents:rename',
      'accounting:generated-documents:link',
      'accounting:generated-documents:unlink',
      'accounting:generated-documents:delete',
      'accounting:generated-documents:open',
      'accounting:generated-documents:save-as',
    ];
    const trusted = registerForTest(createStubIpcServices());
    const untrusted = registerForTest(createStubIpcServices(), false);
    expect(trusted.handlers.has('accounting:document-templates:save-layout')).toBe(false);
    for (const channel of expected) {
      expect(trusted.handlers.has(channel), channel).toBe(true);
      expect(
        await trusted.handlers.get(channel)?.({} as never, { unexpectedPrivilege: true }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
      expect(await untrusted.handlers.get(channel)?.({} as never, undefined)).toMatchObject({
        ok: false,
        error: { code: 'UNAUTHORIZED_IPC_SENDER' },
      });
    }
  });

  it('rejects malformed set-field-kind requests', async () => {
    const services = createStubIpcServices();
    const setFieldKind = vi.spyOn(services.documentTemplates, 'setFieldKind');
    const { handlers } = registerForTest(services);
    const handler = handlers.get(documentTemplatesChannels.setFieldKind.name);
    const valid = {
      id: 't1',
      list: null,
      name: 'ПІБ',
      kind: 'DATE',
      attributeId: null,
      role: null,
    };

    for (const request of [
      { ...valid, kind: 'FOO' },
      { ...valid, name: '' },
      { ...valid, list: '' },
      { ...valid, extra: true },
      { id: 't1', list: null, name: 'ПІБ', kind: 'DATE', attributeId: null },
      { ...valid, role: { newRoleName: 'Здав' } },
      { ...valid, kind: 'RESPONSIBLE_PERSON' },
      { ...valid, kind: 'RESPONSIBLE_PERSON', role: { roleId: 'r1', extra: 1 } },
      { ...valid, kind: 'RESPONSIBLE_PERSON', role: { roleId: '' } },
      { ...valid, kind: 'PERSON_ATTRIBUTE', role: { roleId: 'r1' } },
      { ...valid, kind: 'INVENTORY_NAME', role: { roleId: 'r1' } },
      { ...valid, attributeId: 'a1' },
      { ...valid, kind: 'PERSON_ATTRIBUTE', attributeId: '' },
      { ...valid, kind: 'COMPUTED' },
      {
        ...valid,
        kind: 'COMPUTED',
        computation: { operation: 'COUNT', list: 'Майно', format: 'NUMBER', extra: true },
      },
      { ...valid, computation: { operation: 'COUNT', list: 'Майно', format: 'NUMBER' } },
      {
        ...valid,
        kind: 'COMPUTED',
        computation: { operation: 'SUM', list: 'Майно', format: 'NUMBER' },
      },
    ])
      expect(await handler?.({} as never, request), JSON.stringify(request)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_REQUEST' },
      });
    expect(setFieldKind).not.toHaveBeenCalled();
    expect(
      await handler?.({} as never, {
        ...valid,
        kind: 'PERSON_ATTRIBUTE',
        attributeId: 'a1',
        role: { roleId: 'r1' },
      }),
    ).toMatchObject({ ok: false, error: { code: 'TEMPLATE_NOT_FOUND' } });
    expect(setFieldKind).toHaveBeenCalledWith({
      templateId: 't1',
      list: null,
      name: 'ПІБ',
      kind: 'PERSON_ATTRIBUTE',
      attributeId: 'a1',
      role: { roleId: 'r1' },
    });
  });

  it('rejects malformed role requests', async () => {
    const services = createStubIpcServices();
    const create = vi.spyOn(services.templateRoles, 'create');
    const rename = vi.spyOn(services.templateRoles, 'rename');
    const remove = vi.spyOn(services.templateRoles, 'delete');
    const { handlers } = registerForTest(services);
    const createRole = handlers.get(documentTemplatesChannels.createRole.name);
    const validCreate = { id: 't1', list: null, name: 'Здав' };

    for (const request of [
      { ...validCreate, kind: 'PERSON' },
      { ...validCreate, list: '' },
      { ...validCreate, extra: true },
      { id: 't1', list: null },
    ])
      expect(await createRole?.({} as never, request), JSON.stringify(request)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_REQUEST' },
      });
    for (const request of [
      { id: 't1', roleId: '', name: 'Х' },
      { id: 't1', roleId: 'r1' },
      { id: 't1', roleId: 'r1', name: 'Х', extra: 1 },
    ]) {
      expect(
        await handlers.get(documentTemplatesChannels.renameRole.name)?.({} as never, request),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    }
    for (const request of [{ id: 't1' }, { id: 't1', roleId: 'r1', extra: 1 }]) {
      expect(
        await handlers.get(documentTemplatesChannels.deleteRole.name)?.({} as never, request),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    }
    expect([create, rename, remove].map((spy) => spy.mock.calls.length)).toEqual([0, 0, 0]);
  });

  it('rejects malformed set-field-case requests', async () => {
    const services = createStubIpcServices();
    const setFieldCase = vi.spyOn(services.documentTemplates, 'setFieldCase');
    const { handlers } = registerForTest(services);
    const handler = handlers.get(documentTemplatesChannels.setFieldCase.name);
    const valid = { id: 't1', list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' };

    for (const request of [
      { ...valid, grammaticalCase: 'FOO' },
      { ...valid, list: '' },
      { ...valid, name: '' },
      { ...valid, extra: true },
    ])
      expect(await handler?.({} as never, request), JSON.stringify(request)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_REQUEST' },
      });
    expect(setFieldCase).not.toHaveBeenCalled();
  });

  it('routes the responsible people channels to their use cases', async () => {
    const { handlers, module } = registerResponsiblePeopleForTest();
    const attributes = module.commands.attributes.create;
    const create = module.commands.people.create;
    const update = module.commands.people.update;
    const list = module.queries.list;

    await handlers.get(responsiblePeopleChannels.createAttribute.name)?.({} as never, {
      name: 'Звання',
    });
    await handlers.get(responsiblePeopleChannels.create.name)?.({} as never, {
      name: 'Іваненко',
      gender: 'FEMININE',
      attributeValues: { a1: 'солдат' },
      locationIds: ['l1'],
    });
    await handlers.get(responsiblePeopleChannels.update.name)?.({} as never, {
      id: 'p1',
      name: 'Іваненко',
      gender: null,
      attributeValues: {},
      locationIds: [],
    });
    await handlers.get(responsiblePeopleChannels.list.name)?.({} as never, {});
    const setShown = module.commands.attributes.setShownInTable;
    await handlers.get(responsiblePeopleChannels.setAttributeShownInTable.name)?.({} as never, {
      id: 'a1',
      shown: false,
    });
    expect(setShown).toHaveBeenCalledWith({ id: 'a1', shown: false });
    for (const request of [
      { id: 'a1' },
      { id: 'a1', shown: 'no' },
      { id: 'a1', shown: true, extra: 1 },
    ]) {
      expect(
        await handlers.get(responsiblePeopleChannels.setAttributeShownInTable.name)?.(
          {} as never,
          request,
        ),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    }
    const activate = module.commands.attributes.activate;
    await handlers.get(responsiblePeopleChannels.activateAttribute.name)?.({} as never, {
      id: 'a1',
    });
    expect(activate).toHaveBeenCalledWith('a1');
    expect(
      await handlers.get(responsiblePeopleChannels.activateAttribute.name)?.({} as never, {
        id: 'a1',
        extra: true,
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });

    expect(attributes).toHaveBeenCalledWith('Звання');
    expect(create).toHaveBeenCalledWith({
      name: 'Іваненко',
      gender: 'FEMININE',
      attributeValues: [{ attributeId: 'a1', value: 'солдат' }],
      locationIds: ['l1'],
    });
    expect(update).toHaveBeenCalledWith({
      id: 'p1',
      name: 'Іваненко',
      gender: null,
      attributeValues: [],
      locationIds: [],
    });
    expect(list).toHaveBeenCalledWith({ includeInactive: false });
  });

  it('location update validates its request and calls the use case', async () => {
    const { handlers, update: useCase } = registerLocationsForTest();
    const channel = locationsChannels.update.name;

    for (const request of [
      { id: 'l1', name: 'Склад', personIds: [], extra: true },
      { id: '', name: 'Склад', personIds: [] },
      { id: 'l1', personIds: [] },
      { id: 'l1', name: 'Склад' },
      { id: 'l1', name: 'Склад', personIds: [''] },
      { id: 'l1', name: 'Склад', personIds: 'p1' },
      {
        id: 'l1',
        name: 'Склад',
        personIds: Array.from({ length: 501 }, (_, index) => `p${index}`),
      },
    ]) {
      expect(
        await handlers.get(channel)?.({} as never, request),
        JSON.stringify(request).slice(0, 80),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    }
    expect(useCase).not.toHaveBeenCalled();

    await handlers.get(channel)?.({} as never, { id: 'l1', name: 'Склад', personIds: [] });
    expect(useCase).toHaveBeenCalledWith({ id: 'l1', name: 'Склад', personIds: [] });
  });

  it('location update rejects an untrusted sender', async () => {
    const { handlers } = registerLocationsForTest(false);
    expect(
      await handlers.get(locationsChannels.update.name)?.({} as never, {
        id: 'l1',
        name: 'Склад',
        personIds: [],
      }),
    ).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_IPC_SENDER' } });
  });

  it('rejects malformed responsible people requests', async () => {
    const { handlers, module } = registerResponsiblePeopleForTest();
    const create = module.commands.people.create;
    const person = { name: 'Іваненко', gender: null, attributeValues: {}, locationIds: [] };

    for (const [channel, request] of [
      [responsiblePeopleChannels.create.name, { ...person, extra: true }],
      [responsiblePeopleChannels.create.name, { ...person, gender: 'OTHER' }],
      [responsiblePeopleChannels.create.name, { name: 'Іваненко', attributeValues: {} }],
      [
        responsiblePeopleChannels.create.name,
        { name: 'Іваненко', gender: null, attributeValues: {} },
      ],
      [responsiblePeopleChannels.create.name, { ...person, locationIds: [''] }],
      [
        responsiblePeopleChannels.create.name,
        { ...person, locationIds: Array.from({ length: 501 }, (_, index) => `l${index}`) },
      ],
      [responsiblePeopleChannels.create.name, { ...person, attributeValues: { '': 'x' } }],
      [responsiblePeopleChannels.create.name, { ...person, attributeValues: { a1: 1 } }],
      [responsiblePeopleChannels.createAttribute.name, { name: 'Звання', extra: true }],
      [responsiblePeopleChannels.list.name, { includeInactive: 'yes' }],
    ] as const) {
      expect(
        await handlers.get(channel)?.({} as never, request),
        `${channel} ${JSON.stringify(request)}`,
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    }
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects malformed inflect requests', async () => {
    const services = createStubIpcServices();
    const inflect = vi.spyOn(services.inflectTemplateValues, 'inflect');
    const { handlers } = registerForTest(services);
    const handler = handlers.get(documentTemplatesChannels.inflect.name);
    const item = {
      text: 'Нескорожений',
      grammaticalCase: 'DATIVE',
      as: 'PERSON_NAME',
      gender: null,
    };

    for (const request of [
      { items: [] },
      { items: Array.from({ length: 201 }, () => item) },
      { items: [{ ...item, text: 'я'.repeat(501) }] },
      { items: [{ ...item, as: 'X' }] },
      { items: [{ ...item, grammaticalCase: 'FOO' }] },
      { items: [{ ...item, gender: 'OTHER' }] },
      { items: [{ text: item.text, grammaticalCase: item.grammaticalCase, as: item.as }] },
      { items: [{ ...item, extra: true }] },
      { items: [item], extra: true },
    ])
      expect(
        await handler?.({} as never, request),
        JSON.stringify(request).slice(0, 80),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(inflect).not.toHaveBeenCalled();
    expect(
      await handler?.({} as never, { items: [item, { ...item, text: 'я'.repeat(500) }] }),
    ).toMatchObject({ ok: true });
    expect(inflect).toHaveBeenCalledTimes(1);
  });

  it('maps each trusted channel to its exact application method', async () => {
    const services = createStubIpcServices();
    const targets = [
      [
        documentTemplatesChannels.list.name,
        {},
        services.documentTemplateQueries,
        'listTemplates',
        [],
      ],
      [
        documentTemplatesChannels.get.name,
        { id: 't1' },
        services.documentTemplateQueries,
        'getTemplate',
        ['t1'],
      ],
      [
        documentTemplatesChannels.import.name,
        {},
        services.documentTemplates,
        'import',
        [{ fileName: 'a.docx', bytes: new Uint8Array([1]) }],
      ],
      [
        documentTemplatesChannels.rename.name,
        { id: 't1', name: 'Нова' },
        services.documentTemplates,
        'rename',
        [{ id: 't1', name: 'Нова' }],
      ],
      [
        documentTemplatesChannels.delete.name,
        { id: 't1' },
        services.documentTemplates,
        'delete',
        ['t1'],
      ],
      [
        documentTemplatesChannels.openOriginal.name,
        { id: 't1' },
        services.documentTemplateQueries,
        'readOriginal',
        ['t1'],
      ],
      [
        documentTemplatesChannels.setFieldKind.name,
        { id: 't1', list: null, name: 'ПІБ', kind: 'DATE', attributeId: null, role: null },
        services.documentTemplates,
        'setFieldKind',
        [
          {
            templateId: 't1',
            list: null,
            name: 'ПІБ',
            kind: 'DATE',
            attributeId: null,
            role: null,
          },
        ],
      ],
      [
        documentTemplatesChannels.createRole.name,
        { id: 't1', list: null, name: 'Здав' },
        services.templateRoles,
        'create',
        [{ templateId: 't1', list: null, name: 'Здав' }],
      ],
      [
        documentTemplatesChannels.renameRole.name,
        { id: 't1', roleId: 'r1', name: 'Прийняв' },
        services.templateRoles,
        'rename',
        [{ templateId: 't1', roleId: 'r1', name: 'Прийняв' }],
      ],
      [
        documentTemplatesChannels.deleteRole.name,
        { id: 't1', roleId: 'r1' },
        services.templateRoles,
        'delete',
        [{ templateId: 't1', roleId: 'r1' }],
      ],
      [
        documentTemplatesChannels.setFieldCase.name,
        { id: 't1', list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' },
        services.documentTemplates,
        'setFieldCase',
        [{ templateId: 't1', list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' }],
      ],
      [
        documentTemplatesChannels.inflect.name,
        {
          items: [
            { text: 'Нескорожений', grammaticalCase: 'DATIVE', as: 'PERSON_NAME', gender: null },
          ],
        },
        services.inflectTemplateValues,
        'inflect',
        [[{ text: 'Нескорожений', grammaticalCase: 'DATIVE', as: 'PERSON_NAME', gender: null }]],
      ],
      [
        documentTemplatesChannels.autofill.name,
        { templateId: 't1', documentId: 'd1' },
        services.templateAutofill,
        'forDocument',
        [{ templateId: 't1', documentId: 'd1' }],
      ],
      [
        documentTemplatesChannels.serviceValues.name,
        { dates: ['2024-07-17', null] },
        services.templateServiceValues,
        'values',
        [{ dates: ['2024-07-17', null] }],
      ],
      [
        generatedDocumentsChannels.generate.name,
        {
          templateId: 't1',
          title: 'Нова',
          values: { fields: {}, lists: {} },
          documentId: 'd1',
          source: {
            operationId: 'o1',
            roleSides: [{ roleId: 'r1', side: 'SOURCE' }],
            fieldSources: [{ field: 'Склад', source: 'OPERATION_DATE' }],
          },
        },
        services.generateDocument,
        'generate',
        [
          {
            templateId: 't1',
            title: 'Нова',
            values: { fields: {}, lists: {} },
            documentId: 'd1',
            source: {
              operationId: 'o1',
              roleSides: [{ roleId: 'r1', side: 'SOURCE' }],
              fieldSources: [{ field: 'Склад', source: 'OPERATION_DATE' }],
            },
          },
        ],
      ],
      [
        generatedDocumentsChannels.list.name,
        { query: '', limit: 20, offset: 0 },
        services.documentTemplateQueries,
        'listGenerated',
        [{ query: '', limit: 20, offset: 0 }],
      ],
      [
        generatedDocumentsChannels.getValues.name,
        { id: 'g1' },
        services.documentTemplateQueries,
        'getValues',
        ['g1'],
      ],
      [
        generatedDocumentsChannels.rename.name,
        { id: 'g1', title: 'Нова' },
        services.generatedDocuments,
        'rename',
        [{ id: 'g1', title: 'Нова' }],
      ],
      [
        generatedDocumentsChannels.link.name,
        { id: 'g1', documentId: 'd1' },
        services.generatedDocuments,
        'link',
        [{ id: 'g1', documentId: 'd1' }],
      ],
      [
        generatedDocumentsChannels.unlink.name,
        { id: 'g1' },
        services.generatedDocuments,
        'unlink',
        ['g1'],
      ],
      [
        generatedDocumentsChannels.delete.name,
        { id: 'g1' },
        services.generatedDocuments,
        'delete',
        ['g1'],
      ],
      [
        generatedDocumentsChannels.open.name,
        { id: 'g1' },
        services.documentTemplateQueries,
        'readFile',
        ['g1'],
      ],
      [
        generatedDocumentsChannels.saveAs.name,
        { id: 'g1' },
        services.documentTemplateQueries,
        'readFile',
        ['g1'],
      ],
    ] as const;
    const spies = targets.map(([, , service, method], index) => {
      const first = targets.findIndex(
        ([, , candidate, candidateMethod]) => candidate === service && candidateMethod === method,
      );
      return first === index
        ? vi.spyOn(service as Record<string, (...args: never[]) => unknown>, method)
        : null;
    });
    const { handlers } = registerForTest(services, true, {
      chooseTemplateSource: async () => ({ fileName: 'a.docx', bytes: new Uint8Array([1]) }),
    });
    for (const [channel, request, service, method, args] of targets) {
      const first = targets.findIndex(
        ([, , candidate, candidateMethod]) => candidate === service && candidateMethod === method,
      );
      const spy = spies[first];
      if (!spy) throw new Error('Missing method spy');
      const callsBefore = spy.mock.calls.length;
      const result = await handlers.get(channel)?.({} as never, request);
      expect(result, channel).not.toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
      expect(spy.mock.calls.length, channel).toBe(callsBefore + 1);
      expect(spy.mock.calls.at(-1), channel).toEqual(args);
    }
  });

  it('cancels import without creating a template', async () => {
    const services = createStubIpcServices();
    const importTemplate = vi.spyOn(services.documentTemplates, 'import');
    const { handlers } = registerForTest(services, true, {
      chooseTemplateSource: async () => null,
    });
    expect(await handlers.get(documentTemplatesChannels.import.name)?.({} as never, {})).toEqual({
      ok: true,
      value: { status: 'CANCELLED' },
    });
    expect(importTemplate).not.toHaveBeenCalled();
  });

  it('returns a typed source error when the selected template cannot be read', async () => {
    const { handlers } = registerForTest(createStubIpcServices(), true, {
      chooseTemplateSource: async () => {
        throw new Error('private path');
      },
    });
    expect(await handlers.get(documentTemplatesChannels.import.name)?.({} as never, {})).toEqual({
      ok: false,
      error: { code: 'TEMPLATE_SOURCE_UNREADABLE', message: 'Не вдалося прочитати файл шаблону' },
    });
  });

  it('cancels save-as without writing bytes or exposing a path', async () => {
    const services = createStubIpcServices();
    services.documentTemplateQueries.readFile = async () => ({
      ok: true,
      value: { fileName: 'a.docx', bytes: new Uint8Array([1]) },
    });
    const writeFile = vi.fn();
    const { handlers } = registerForTest(services, true, {
      chooseGeneratedDestination: async () => null,
      writeFile,
    });
    expect(
      await handlers.get(generatedDocumentsChannels.saveAs.name)?.({} as never, { id: 'g1' }),
    ).toEqual({ ok: true, value: { status: 'CANCELLED' } });
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('saves the selected document and returns no path or bytes', async () => {
    const services = createStubIpcServices();
    services.documentTemplateQueries.readFile = async () => ({
      ok: true,
      value: { fileName: 'a.docx', bytes: new Uint8Array([1]) },
    });
    const writeFile = vi.fn();
    const { handlers } = registerForTest(services, true, {
      chooseGeneratedDestination: async () => '/private/a.docx',
      writeFile,
    });
    expect(
      await handlers.get(generatedDocumentsChannels.saveAs.name)?.({} as never, { id: 'g1' }),
    ).toEqual({ ok: true, value: { status: 'SAVED' } });
    expect(writeFile).toHaveBeenCalledWith('/private/a.docx', new Uint8Array([1]));
  });

  it('returns a typed failure when saving the selected document fails', async () => {
    const services = createStubIpcServices();
    services.documentTemplateQueries.readFile = async () => ({
      ok: true,
      value: { fileName: 'a.docx', bytes: new Uint8Array([1]) },
    });
    const { handlers } = registerForTest(services, true, {
      chooseGeneratedDestination: async () => '/private/a.docx',
      writeFile: () => {
        throw new Error('private path');
      },
    });
    expect(
      await handlers.get(generatedDocumentsChannels.saveAs.name)?.({} as never, { id: 'g1' }),
    ).toEqual({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'Не вдалося зберегти файл документа' },
    });
  });

  it('returns a typed save failure when the destination dialog rejects without writing', async () => {
    const services = createStubIpcServices();
    services.documentTemplateQueries.readFile = async () => ({
      ok: true,
      value: { fileName: 'a.docx', bytes: new Uint8Array([1]) },
    });
    const writeFile = vi.fn();
    const { handlers } = registerForTest(services, true, {
      chooseGeneratedDestination: async () => {
        throw new Error('native dialog unavailable');
      },
      writeFile,
    });

    expect(
      await handlers.get(generatedDocumentsChannels.saveAs.name)?.({} as never, { id: 'g1' }),
    ).toEqual({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'Не вдалося зберегти файл документа' },
    });
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('preserves markup issues in a public import failure', async () => {
    const services = createStubIpcServices();
    services.documentTemplates.import = async () => ({
      ok: false,
      error: {
        code: 'TEMPLATE_MARKUP_INVALID',
        message: 'Неправильна розмітка',
        issues: [{ tag: 'ПІБ', problem: 'SYNTAX', explanation: 'Мітку не закрито' }],
      },
    });
    const { handlers } = registerForTest(services, true, {
      chooseTemplateSource: async () => ({ fileName: 'a.docx', bytes: new Uint8Array([1]) }),
    });
    expect(await handlers.get(documentTemplatesChannels.import.name)?.({} as never, {})).toEqual({
      ok: false,
      error: {
        code: 'TEMPLATE_MARKUP_INVALID',
        message: 'Неправильна розмітка',
        issues: [{ tag: 'ПІБ', problem: 'SYNTAX', explanation: 'Мітку не закрито' }],
      },
    });
  });

  it('rejects extra properties inside generation values', async () => {
    const { handlers } = registerForTest(createStubIpcServices());
    expect(
      await handlers.get(generatedDocumentsChannels.generate.name)?.({} as never, {
        templateId: 't1',
        title: 'Назва',
        documentId: null,
        source: null,
        values: { fields: {}, lists: {}, path: '/private' },
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
  });

  it('preserves literal field, list, and cell names through generation, persistence, and getValues', async () => {
    const database = openDatabase(':memory:');
    try {
      const services = {
        home: createHomeModule({ sqlite: database.sqlite, ...unusedExportCapabilities }).queries,
      };
      const templateModule = createDocumentTemplatesModule({
        sqlite: database.sqlite,
        transactions: new SqliteTransactionRunner(database.sqlite),
        system: {
          createId: randomUUID,
          now: () => new Date().toISOString(),
          today: () => '2026-10-09',
        },
        dialogs: {
          chooseTemplateSource: async () => null,
          chooseGeneratedDestination: async () => null,
          chooseLabelsDestination: async () => null,
          chooseImportSource: async () => null,
          chooseBackupDestination: async () => null,
          chooseBackupSource: async () => null,
          chooseMergeSources: async () => null,
          chooseExportDestination: async () => null,
        },
        fileAccess: { writeFile: vi.fn(), openReadOnlyCopy: async () => ({ status: 'OPENED' }) },
      });
      const templateServices = {
        ...services,
        documentTemplates: templateModule.templates,
        documentTemplateQueries: templateModule.queries,
        generatedDocuments: templateModule.generated,
        generateDocument: templateModule.generation,
        templateRoles: templateModule.roles,
        inflectTemplateValues: templateModule.inflection,
      };
      let source = buildDocx(
        paragraph('{__proto__}|{constructor}|{prototype}|{a.b}|{a[b]}|{ПІБ командира}') +
          paragraph('{#Повтори}') +
          paragraph('L:{cell}') +
          paragraph('{/Повтори}') +
          paragraph('{#Рядки}') +
          paragraph('C:{__proto__}|{constructor}|{prototype}|{a.b}|{a[b]}|{Назва майна}') +
          paragraph('{/Рядки}'),
      );
      const { handlers } = registerForTest(templateServices, true, {
        chooseTemplateSource: async () => ({ fileName: 'literal.docx', bytes: source }),
      });
      const imported = await handlers.get(documentTemplatesChannels.import.name)?.({} as never, {});
      expect(imported).toMatchObject({ ok: true, value: { status: 'CREATED' } });
      const importedValue = imported?.ok
        ? (imported.value as { status: string; id: string })
        : null;
      if (importedValue?.status !== 'CREATED') return;
      const fields = Object.fromEntries([
        ['__proto__', 'FIELD'],
        ['constructor', 'CTOR'],
        ['prototype', 'PROTO'],
        ['a.b', 'DOT'],
        ['a[b]', 'BRACKET'],
        ['ПІБ командира', 'УКР'],
      ]);
      const lists = Object.fromEntries([
        ['Повтори', [{ cell: 'ROW' }]],
        [
          'Рядки',
          [
            Object.fromEntries([
              ['__proto__', 'OWN_CELL_VALUE'],
              ['constructor', 'CELL-CTOR'],
              ['prototype', 'CELL-PROTO'],
              ['a.b', 'CELL-DOT'],
              ['a[b]', 'CELL-BRACKET'],
              ['Назва майна', 'СТІЛ'],
            ]),
          ],
        ],
      ]);
      const generated = await handlers.get(generatedDocumentsChannels.generate.name)?.(
        {} as never,
        {
          templateId: importedValue.id,
          title: 'Літеральні назви',
          documentId: null,
          source: null,
          values: { fields, lists },
        },
      );
      expect(generated).toMatchObject({ ok: true });
      const generatedValue = generated?.ok ? (generated.value as { id: string }) : null;
      if (!generatedValue) return;
      const saved = await templateServices.documentTemplateQueries.readFile(generatedValue.id);
      expect(saved.ok).toBe(true);
      if (!saved.ok) return;
      const xml = new PizZip(saved.value.bytes).file('word/document.xml')?.asText() ?? '';
      for (const value of [
        'FIELD',
        'CTOR',
        'PROTO',
        'DOT',
        'BRACKET',
        'УКР',
        'ROW',
        'OWN_CELL_VALUE',
        'CELL-CTOR',
        'CELL-PROTO',
        'CELL-DOT',
        'CELL-BRACKET',
        'СТІЛ',
      ])
        expect(xml).toContain(value);
      const recalled = await handlers.get(generatedDocumentsChannels.getValues.name)?.(
        {} as never,
        {
          id: generatedValue.id,
        },
      );
      expect(recalled).toMatchObject({ ok: true, value: { discardedLabels: [] } });
      const recalledValue = recalled?.ok
        ? (recalled.value as {
            values: {
              fields: Record<string, string>;
              lists: Record<string, Record<string, string>[]>;
            };
          })
        : null;
      if (!recalledValue) return;
      expect(recalledValue.values).toEqual({ fields, lists });
      expect(Object.hasOwn(recalledValue.values.fields, '__proto__')).toBe(true);
      expect(Object.hasOwn(recalledValue.values.lists.Рядки[0], '__proto__')).toBe(true);

      source = buildDocx(
        paragraph('{#__proto__}') + paragraph('R:{Назва}') + paragraph('{/__proto__}'),
      );
      const secondImport = await handlers.get(documentTemplatesChannels.import.name)?.(
        {} as never,
        {},
      );
      expect(secondImport).toMatchObject({ ok: true, value: { status: 'CREATED' } });
      const secondImportValue = secondImport?.ok
        ? (secondImport.value as { status: string; id: string })
        : null;
      if (secondImportValue?.status !== 'CREATED') return;
      const secondLists = Object.fromEntries([['__proto__', [{ Назва: 'LIST ROW' }]]]);
      const secondGenerated = await handlers.get(generatedDocumentsChannels.generate.name)?.(
        {} as never,
        {
          templateId: secondImportValue.id,
          title: 'Список',
          documentId: null,
          source: null,
          values: { fields: {}, lists: secondLists },
        },
      );
      expect(secondGenerated).toMatchObject({ ok: true });
      const secondGeneratedValue = secondGenerated?.ok
        ? (secondGenerated.value as { id: string })
        : null;
      if (!secondGeneratedValue) return;
      const secondFile = await templateServices.documentTemplateQueries.readFile(
        secondGeneratedValue.id,
      );
      expect(secondFile).toMatchObject({ ok: true });
      if (!secondFile.ok) return;
      expect(new PizZip(secondFile.value.bytes).file('word/document.xml')?.asText()).toContain(
        'LIST ROW',
      );
      const secondRecall = await handlers.get(generatedDocumentsChannels.getValues.name)?.(
        {} as never,
        { id: secondGeneratedValue.id },
      );
      expect(secondRecall).toMatchObject({ ok: true });
      if (secondRecall?.ok) {
        const recalledLists = (secondRecall.value as { values: { lists: object } }).values.lists;
        expect(Object.hasOwn(recalledLists, '__proto__')).toBe(true);
        expect(recalledLists).toEqual(secondLists);
      }
    } finally {
      database.close();
    }
  });
});

const dataMergeApplyRequest = {
  sources: [{ path: '/copies/a.pabak', checksum: 'a'.repeat(64) }],
  decisions: [
    { kind: 'VERSION' as const, conflictId: 'VERSIONS:locations:L1', sourceId: 'WORKING' },
  ],
};

const labelsRequest = {
  cards: [{ inventoryItemId: 'card-1', copies: 2 }],
  fields: ['NOMENCLATURE_NUMBER' as const, 'NAME' as const],
  layout: 'STANDARD' as const,
};

const excelImportSource = { filePath: '/tmp/a.xlsx', sheet: 'Аркуш1', headerRow: 1 };
const excelImportMapping = {
  NOMENCLATURE_NUMBER: { kind: 'NONE' as const },
  INVENTORY_NUMBER: { kind: 'NONE' as const },
  NAME: { kind: 'COLUMN' as const, column: 0 },
  UNIT: { kind: 'COLUMN' as const, column: 1 },
  PRICE: { kind: 'COLUMN' as const, column: 2 },
  QUANTITY: { kind: 'COLUMN' as const, column: 3 },
  LOCATION: { kind: 'FIXED' as const, value: 'Склад' },
  PERSON: { kind: 'NONE' as const },
  BOOK: { kind: 'NONE' as const },
  SHEET: { kind: 'NONE' as const },
  CATEGORY: { kind: 'NONE' as const },
  SOURCE: { kind: 'NONE' as const },
};
const excelImportRequest = {
  source: excelImportSource,
  mapping: excelImportMapping,
  parameters: {
    operationTypeId: 'type-1',
    operationDate: '2026-10-15',
    basisDocumentIds: [],
    existingCardPolicy: 'SKIP' as const,
    writeOffOperationTypeId: null,
    writeOffBasisDocumentIds: [],
  },
  decisions: { rows: [], references: [], enrichments: [] },
  overrides: [],
};

describe('preload accounting API', () => {
  it('exposes only frozen AccountingApi capabilities', () => {
    const api = createAccountingApi(async () => ({ ok: true, value: undefined }));

    expect(Object.keys(api)).toEqual([
      'home',
      'data',
      'dataMerge',
      'documentTemplates',
      'documents',
      'generatedDocuments',
      'inventory',
      'documentTypes',
      'locations',
      'operations',
      'operationTypes',
      'responsiblePeople',
      'references',
      'dataQuality',
      'labels',
      'excelImport',
    ]);
    expect(Object.keys(api.inventory)).toEqual([
      'attachDocument',
      'detachDocument',
      'search',
      'getCard',
      'getShares',
      'create',
      'update',
      'usage',
      'delete',
      'archive',
      'exportList',
      'filterOptions',
      'searchAsOf',
      'exportAsOf',
      'filterOptionsAsOf',
      'searchTurnover',
      'exportTurnover',
      'filterOptionsTurnover',
      'openExport',
    ]);
    expect(Object.keys(api.operations)).toEqual([
      'post',
      'update',
      'deleteDraft',
      'deletePosted',
      'setTags',
      'list',
      'getCard',
      'availableBalances',
      'sourcePeople',
    ]);
    expect(Object.keys(api.operationTypes)).toEqual([
      'list',
      'create',
      'rename',
      'setBasisDocuments',
      'deactivate',
    ]);
    expect(Object.keys(api.documents)).toEqual([
      'list',
      'getCard',
      'create',
      'update',
      'setStatus',
      'setSigned',
      'delete',
      'setTags',
      'link',
      'unlink',
    ]);
    expect(Object.keys(api.documentTypes)).toEqual([
      'list',
      'create',
      'rename',
      'setRequiredFields',
      'setCausesMovement',
      'listStatuses',
      'setStatusRoute',
      'setStatusFinality',
      'update',
      'deactivate',
    ]);
    expect(Object.keys(api.references)).toEqual([
      'list',
      'create',
      'update',
      'deactivate',
      'usage',
      'delete',
    ]);
    expect(Object.keys(api.data)).toEqual([
      'rebuildBalances',
      'getLocation',
      'revealDatabase',
      'createBackup',
      'checkIntegrity',
      'getUserRecordPresence',
      'restoreBackup',
      'createDatabase',
      'relaunch',
    ]);
    expect(Object.keys(api.home)).toEqual([
      'getOverview',
      'getRelationships',
      'getReminders',
      'getRecentOperations',
      'getBalanceHealth',
      'exportAnalytics',
    ]);
    expect(Object.keys(api.dataMerge)).toEqual(['pickSources', 'apply']);
    expect(Object.keys(api.dataQuality)).toEqual(['report']);
    expect(Object.keys(api.labels)).toEqual(['generate']);
    expect(Object.keys(api.excelImport)).toEqual(['inspect', 'reconcile', 'preview', 'commit']);
    expect(Object.keys(api.documentTemplates)).toEqual([
      'list',
      'get',
      'import',
      'rename',
      'delete',
      'openOriginal',
      'setFieldKind',
      'previewComputations',
      'setFieldCase',
      'inflect',
      'createRole',
      'renameRole',
      'deleteRole',
      'autofill',
      'serviceValues',
    ]);
    expect(Object.keys(api.responsiblePeople)).toEqual([
      'listAttributes',
      'createAttribute',
      'renameAttribute',
      'setAttributeShownInTable',
      'activateAttribute',
      'deactivateAttribute',
      'deleteAttribute',
      'list',
      'create',
      'update',
    ]);
    expect(Object.keys(api.locations)).toEqual(['update']);
    expect(Object.keys(api.generatedDocuments)).toEqual([
      'generate',
      'list',
      'getValues',
      'rename',
      'link',
      'unlink',
      'delete',
      'open',
      'saveAs',
    ]);
    expect(Object.isFrozen(api.home)).toBe(true);
    expect('ipcRenderer' in api).toBe(false);
    expect('invoke' in api).toBe(false);
    expect(Object.isFrozen(api)).toBe(true);
    expect(Object.values(api).every(Object.isFrozen)).toBe(true);
  });

  it('routes every capability through its exact channel and serializable payload', async () => {
    const invocations: { channel: string; request: unknown }[] = [];
    const api = createAccountingApi(async (channel, request) => {
      invocations.push({ channel, request });
      return { ok: true, value: undefined };
    });
    const operationRequest: OperationPostRequest = {
      operationTypeId: 'opening',
      state: 'DRAFT',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 1000, servedSince: null }],
    };
    const inventoryCreateRequest = {
      nomenclatureNumber: 'INV-1',
      inventoryNumber: null,
      name: 'Printer',
      unit: 'piece',
      unitPriceMinor: 100,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    } as const;
    const inventoryUpdateRequest = {
      nomenclatureNumber: '0000000000000000000000000000042',
      inventoryNumber: null,
      name: 'Updated printer',
      unit: 'piece',
      unitPriceMinor: 200,
      bookId: 'B-1',
      sheet: 'S-1',
      categoryId: null,
      sourceId: null,
    } as const;
    const documentDetailsRequest = {
      documentTypeId: 'type-1',
      number: 'DOC-1',
      documentDate: '2026-08-13',
      registerId: null,
      registerEntryNumber: null,
      registeredOn: null,
      note: null,
    } as const;
    const documentRequest = {
      ...documentDetailsRequest,
      statusId: 'status-1',
      isSigned: false,
    } as const;
    const routes = [
      {
        invoke: () => api.inventory.search({ query: 'printer' }),
        channel: inventoryChannels.search.name,
        request: { query: 'printer' },
      },
      {
        invoke: () => api.inventory.getCard({ id: 'inventory-1' }),
        channel: inventoryChannels.getCard.name,
        request: { id: 'inventory-1' },
      },
      {
        invoke: () => api.inventory.getShares({ inventoryItemIds: ['inventory-1'] }),
        channel: inventoryChannels.getShares.name,
        request: { inventoryItemIds: ['inventory-1'] },
      },
      {
        invoke: () => api.inventory.create(inventoryCreateRequest),
        channel: inventoryChannels.create.name,
        request: inventoryCreateRequest,
      },
      {
        invoke: () => api.inventory.update({ id: 'inventory-1', request: inventoryUpdateRequest }),
        channel: inventoryChannels.update.name,
        request: { id: 'inventory-1', request: inventoryUpdateRequest },
      },
      {
        invoke: () =>
          api.inventory.attachDocument({
            inventoryItemId: 'inventory-1',
            documentId: 'document-1',
          }),
        channel: inventoryChannels.attachDocument.name,
        request: { inventoryItemId: 'inventory-1', documentId: 'document-1' },
      },
      {
        invoke: () =>
          api.inventory.detachDocument({
            inventoryItemId: 'inventory-1',
            documentId: 'document-1',
          }),
        channel: inventoryChannels.detachDocument.name,
        request: { inventoryItemId: 'inventory-1', documentId: 'document-1' },
      },
      {
        invoke: () => api.inventory.usage({ id: 'inventory-1' }),
        channel: inventoryChannels.usage.name,
        request: { id: 'inventory-1' },
      },
      {
        invoke: () => api.inventory.delete({ id: 'inventory-1' }),
        channel: inventoryChannels.delete.name,
        request: { id: 'inventory-1' },
      },
      {
        invoke: () => api.inventory.archive({ id: 'inventory-1' }),
        channel: inventoryChannels.archive.name,
        request: { id: 'inventory-1' },
      },
      {
        invoke: () => api.inventory.exportList({ query: '', holderScope: 'HOLDER' }),
        channel: inventoryChannels.exportList.name,
        request: { query: '', holderScope: 'HOLDER' },
      },
      {
        invoke: () => api.inventory.filterOptions({ query: '' }),
        channel: inventoryChannels.filterOptions.name,
        request: { query: '' },
      },
      {
        invoke: () => api.inventory.searchAsOf({ query: '', asOf: '2026-03-10' }),
        channel: inventoryChannels.searchAsOf.name,
        request: { query: '', asOf: '2026-03-10' },
      },
      {
        invoke: () =>
          api.inventory.exportAsOf({ query: '', asOf: '2026-03-10', holderScope: 'HOLDER' }),
        channel: inventoryChannels.exportAsOf.name,
        request: { query: '', asOf: '2026-03-10', holderScope: 'HOLDER' },
      },
      {
        invoke: () => api.inventory.filterOptionsAsOf({ query: '', asOf: '2026-03-10' }),
        channel: inventoryChannels.filterOptionsAsOf.name,
        request: { query: '', asOf: '2026-03-10' },
      },
      {
        invoke: () =>
          api.inventory.searchTurnover({ query: '', from: '2026-03-01', to: '2026-03-31' }),
        channel: inventoryChannels.searchTurnover.name,
        request: { query: '', from: '2026-03-01', to: '2026-03-31' },
      },
      {
        invoke: () =>
          api.inventory.exportTurnover({ query: '', from: '2026-03-01', to: '2026-03-31' }),
        channel: inventoryChannels.exportTurnover.name,
        request: { query: '', from: '2026-03-01', to: '2026-03-31' },
      },
      {
        invoke: () =>
          api.inventory.filterOptionsTurnover({ query: '', from: '2026-03-01', to: '2026-03-31' }),
        channel: inventoryChannels.filterOptionsTurnover.name,
        request: { query: '', from: '2026-03-01', to: '2026-03-31' },
      },
      {
        invoke: () => api.inventory.openExport({ filePath: '/tmp/export.xlsx' }),
        channel: inventoryChannels.openExport.name,
        request: { filePath: '/tmp/export.xlsx' },
      },
      {
        invoke: () => api.operations.post(operationRequest),
        channel: operationsChannels.post.name,
        request: operationRequest,
      },
      {
        invoke: () => api.operations.update({ id: 'operation-1', request: operationRequest }),
        channel: operationsChannels.update.name,
        request: { id: 'operation-1', request: operationRequest },
      },
      {
        invoke: () => api.operations.deleteDraft({ id: 'operation-1' }),
        channel: operationsChannels.deleteDraft.name,
        request: { id: 'operation-1' },
      },
      {
        invoke: () => api.operations.deletePosted({ id: 'operation-1' }),
        channel: operationsChannels.deletePosted.name,
        request: { id: 'operation-1' },
      },
      {
        invoke: () => api.operations.setTags({ id: 'operation-1', labels: ['звірити'] }),
        channel: operationsChannels.setTags.name,
        request: { id: 'operation-1', labels: ['звірити'] },
      },
      {
        invoke: () => api.operations.list({ state: 'ALL' }),
        channel: operationsChannels.list.name,
        request: { state: 'ALL' },
      },
      {
        invoke: () => api.operations.getCard({ id: 'operation-1' }),
        channel: operationsChannels.getCard.name,
        request: { id: 'operation-1' },
      },
      {
        invoke: () =>
          api.operations.availableBalances({
            inventoryItemIds: ['inventory-1'],
            locationId: 'location-1',
            personId: null,
          }),
        channel: operationsChannels.availableBalances.name,
        request: {
          inventoryItemIds: ['inventory-1'],
          locationId: 'location-1',
          personId: null,
        },
      },
      {
        invoke: () => api.operations.sourcePeople({ locationId: 'location-1' }),
        channel: operationsChannels.sourcePeople.name,
        request: { locationId: 'location-1' },
      },
      {
        invoke: () => api.operationTypes.list({ includeInactive: true }),
        channel: operationTypesChannels.list.name,
        request: { includeInactive: true },
      },
      {
        invoke: () =>
          api.operationTypes.create({
            name: 'Повернення',
            primitive: 'TRANSFER',
            basisDocuments: [{ documentTypeId: 'write-off-act', required: true }],
          }),
        channel: operationTypesChannels.create.name,
        request: {
          name: 'Повернення',
          primitive: 'TRANSFER',
          basisDocuments: [{ documentTypeId: 'write-off-act', required: true }],
        },
      },
      {
        invoke: () =>
          api.operationTypes.rename({ operationTypeId: 'write-off', name: 'Акт списання' }),
        channel: operationTypesChannels.rename.name,
        request: { operationTypeId: 'write-off', name: 'Акт списання' },
      },
      {
        invoke: () =>
          api.operationTypes.setBasisDocuments({
            operationTypeId: 'write-off',
            basisDocuments: [{ documentTypeId: 'write-off-act', required: false }],
          }),
        channel: operationTypesChannels.setBasisDocuments.name,
        request: {
          operationTypeId: 'write-off',
          basisDocuments: [{ documentTypeId: 'write-off-act', required: false }],
        },
      },
      {
        invoke: () => api.operationTypes.deactivate({ operationTypeId: 'issue-consumables' }),
        channel: operationTypesChannels.deactivate.name,
        request: { operationTypeId: 'issue-consumables' },
      },
      {
        invoke: () => api.documents.list({ query: 'DOC' }),
        channel: documentsChannels.list.name,
        request: { query: 'DOC' },
      },
      {
        invoke: () => api.documents.getCard({ id: 'document-1' }),
        channel: documentsChannels.getCard.name,
        request: { id: 'document-1' },
      },
      {
        invoke: () => api.documents.create(documentRequest),
        channel: documentsChannels.create.name,
        request: documentRequest,
      },
      {
        invoke: () => api.documents.update({ id: 'document-1', request: documentDetailsRequest }),
        channel: documentsChannels.update.name,
        request: { id: 'document-1', request: documentDetailsRequest },
      },
      {
        invoke: () => api.documents.setStatus({ id: 'document-1', statusId: 'status-1' }),
        channel: documentsChannels.setStatus.name,
        request: { id: 'document-1', statusId: 'status-1' },
      },
      {
        invoke: () => api.documents.setSigned({ id: 'document-1', isSigned: true }),
        channel: documentsChannels.setSigned.name,
        request: { id: 'document-1', isSigned: true },
      },
      {
        invoke: () => api.documents.delete({ id: 'document-1' }),
        channel: documentsChannels.delete.name,
        request: { id: 'document-1' },
      },
      {
        invoke: () => api.documents.setTags({ id: 'document-1', labels: ['звірити'] }),
        channel: documentsChannels.setTags.name,
        request: { id: 'document-1', labels: ['звірити'] },
      },
      {
        invoke: () =>
          api.documents.link({
            sourceDocumentId: 'document-1',
            targetDocumentId: 'document-2',
          }),
        channel: documentsChannels.link.name,
        request: {
          sourceDocumentId: 'document-1',
          targetDocumentId: 'document-2',
        },
      },
      {
        invoke: () =>
          api.documents.unlink({
            sourceDocumentId: 'document-1',
            targetDocumentId: 'document-2',
          }),
        channel: documentsChannels.unlink.name,
        request: {
          sourceDocumentId: 'document-1',
          targetDocumentId: 'document-2',
        },
      },
      {
        invoke: () => api.references.list({ kind: 'LOCATION' }),
        channel: referencesChannels.list.name,
        request: { kind: 'LOCATION' },
      },
      {
        invoke: () => api.references.create({ kind: 'RESPONSIBLE_PERSON', name: 'Person' }),
        channel: referencesChannels.create.name,
        request: { kind: 'RESPONSIBLE_PERSON', name: 'Person' },
      },
      {
        invoke: () =>
          api.references.update({
            kind: 'LOCATION',
            id: 'location-1',
            name: 'Updated location',
          }),
        channel: referencesChannels.update.name,
        request: {
          kind: 'LOCATION',
          id: 'location-1',
          name: 'Updated location',
        },
      },
      {
        invoke: () => api.references.deactivate({ kind: 'STATUS', id: 'status-1' }),
        channel: referencesChannels.deactivate.name,
        request: { kind: 'STATUS', id: 'status-1' },
      },
      {
        invoke: () => api.references.usage({ kind: 'LOCATION' }),
        channel: referencesChannels.usage.name,
        request: { kind: 'LOCATION' },
      },
      {
        invoke: () => api.references.delete({ kind: 'STATUS', id: 'status-1' }),
        channel: referencesChannels.delete.name,
        request: { kind: 'STATUS', id: 'status-1' },
      },
      {
        invoke: () => api.documentTypes.list({ includeInactive: true }),
        channel: documentTypesChannels.list.name,
        request: { includeInactive: true },
      },
      {
        invoke: () =>
          api.documentTypes.create({
            name: 'Довідка',
            causesMovement: false,
            requirements: {
              requiresNumber: true,
              requiresDocumentDate: true,
              requiresRegister: false,
              requiresRegisterEntryNumber: false,
            },
          }),
        channel: documentTypesChannels.create.name,
        request: {
          name: 'Довідка',
          causesMovement: false,
          requirements: {
            requiresNumber: true,
            requiresDocumentDate: true,
            requiresRegister: false,
            requiresRegisterEntryNumber: false,
          },
        },
      },
      {
        invoke: () => api.documentTypes.rename({ documentTypeId: 'request', name: 'Заява' }),
        channel: documentTypesChannels.rename.name,
        request: { documentTypeId: 'request', name: 'Заява' },
      },
      {
        invoke: () =>
          api.documentTypes.setRequiredFields({
            documentTypeId: 'request',
            requirements: {
              requiresNumber: true,
              requiresDocumentDate: true,
              requiresRegister: true,
              requiresRegisterEntryNumber: true,
            },
          }),
        channel: documentTypesChannels.setRequiredFields.name,
        request: {
          documentTypeId: 'request',
          requirements: {
            requiresNumber: true,
            requiresDocumentDate: true,
            requiresRegister: true,
            requiresRegisterEntryNumber: true,
          },
        },
      },
      {
        invoke: () =>
          api.documentTypes.setCausesMovement({
            documentTypeId: 'write-off-act',
            causesMovement: false,
          }),
        channel: documentTypesChannels.setCausesMovement.name,
        request: { documentTypeId: 'write-off-act', causesMovement: false },
      },
      {
        invoke: () =>
          api.documentTypes.listStatuses({
            documentTypeId: 'request',
            includeInactive: true,
          }),
        channel: documentTypesChannels.listStatuses.name,
        request: { documentTypeId: 'request', includeInactive: true },
      },
      {
        invoke: () =>
          api.documentTypes.setStatusRoute({
            documentTypeId: 'request',
            statusIds: ['drafted', 'closed'],
          }),
        channel: documentTypesChannels.setStatusRoute.name,
        request: { documentTypeId: 'request', statusIds: ['drafted', 'closed'] },
      },
      {
        invoke: () =>
          api.documentTypes.setStatusFinality({
            documentTypeId: 'request',
            statusId: 'closed',
            isFinal: true,
          }),
        channel: documentTypesChannels.setStatusFinality.name,
        request: { documentTypeId: 'request', statusId: 'closed', isFinal: true },
      },
      {
        invoke: () =>
          api.documentTypes.update({
            documentTypeId: 'request',
            name: 'Заява',
            causesMovement: false,
            requirements: {
              requiresNumber: true,
              requiresDocumentDate: true,
              requiresRegister: false,
              requiresRegisterEntryNumber: false,
            },
            statusIds: ['drafted', 'closed'],
            finalStatusIds: ['closed'],
          }),
        channel: documentTypesChannels.update.name,
        request: {
          documentTypeId: 'request',
          name: 'Заява',
          causesMovement: false,
          requirements: {
            requiresNumber: true,
            requiresDocumentDate: true,
            requiresRegister: false,
            requiresRegisterEntryNumber: false,
          },
          statusIds: ['drafted', 'closed'],
          finalStatusIds: ['closed'],
        },
      },
      {
        invoke: () => api.documentTypes.deactivate({ documentTypeId: 'request' }),
        channel: documentTypesChannels.deactivate.name,
        request: { documentTypeId: 'request' },
      },
      {
        invoke: () => api.data.rebuildBalances(),
        channel: dataChannels.rebuildBalances.name,
        request: undefined,
      },
      {
        invoke: () => api.data.getLocation(),
        channel: dataChannels.getLocation.name,
        request: undefined,
      },
      {
        invoke: () => api.data.revealDatabase(),
        channel: dataChannels.revealDatabase.name,
        request: undefined,
      },
      {
        invoke: () => api.data.createBackup({ suggestedDirectory: null }),
        channel: dataChannels.createBackup.name,
        request: { suggestedDirectory: null },
      },
      {
        invoke: () => api.data.checkIntegrity(),
        channel: dataChannels.checkIntegrity.name,
        request: undefined,
      },
      {
        invoke: () => api.data.getUserRecordPresence(),
        channel: dataChannels.getUserRecordPresence.name,
        request: undefined,
      },
      {
        invoke: () => api.data.restoreBackup({ createBackup: false, suggestedDirectory: null }),
        channel: dataChannels.restoreBackup.name,
        request: { createBackup: false, suggestedDirectory: null },
      },
      {
        invoke: () => api.data.createDatabase({ createBackup: false, suggestedDirectory: null }),
        channel: dataChannels.createDatabase.name,
        request: { createBackup: false, suggestedDirectory: null },
      },
      {
        invoke: () => api.data.relaunch(),
        channel: dataChannels.relaunch.name,
        request: undefined,
      },
      {
        invoke: () => api.home.getOverview({}),
        channel: homeChannels.getOverview.name,
        request: {},
      },
      {
        invoke: () =>
          api.home.getRelationships({
            primaryDimension: 'SOURCE',
            secondaryDimension: 'PERSON',
          }),
        channel: homeChannels.getRelationships.name,
        request: { primaryDimension: 'SOURCE', secondaryDimension: 'PERSON' },
      },
      {
        invoke: () => api.home.getReminders({}),
        channel: homeChannels.getReminders.name,
        request: {},
      },
      {
        invoke: () => api.home.getRecentOperations({}),
        channel: homeChannels.getRecentOperations.name,
        request: {},
      },
      {
        invoke: () => api.home.getBalanceHealth({}),
        channel: homeChannels.getBalanceHealth.name,
        request: {},
      },
      {
        invoke: () =>
          api.home.exportAnalytics({ mode: 'DISTRIBUTION', dimension: 'SOURCE', metric: 'VALUE' }),
        channel: homeChannels.exportAnalytics.name,
        request: { mode: 'DISTRIBUTION', dimension: 'SOURCE', metric: 'VALUE' },
      },
      {
        invoke: () => api.dataMerge.pickSources(),
        channel: dataMergeChannels.pickSources.name,
        request: undefined,
      },
      {
        invoke: () => api.dataMerge.apply(dataMergeApplyRequest),
        channel: dataMergeChannels.apply.name,
        request: dataMergeApplyRequest,
      },
      {
        invoke: () => api.dataQuality.report(),
        channel: dataQualityChannels.report.name,
        request: undefined,
      },
      {
        invoke: () => api.labels.generate(labelsRequest),
        channel: labelsChannels.generate.name,
        request: labelsRequest,
      },
      {
        invoke: () => api.excelImport.inspect({ filePath: null, sheet: null, headerRow: null }),
        channel: excelImportChannels.inspect.name,
        request: { filePath: null, sheet: null, headerRow: null },
      },
      {
        invoke: () =>
          api.excelImport.reconcile({ source: excelImportSource, mapping: excelImportMapping }),
        channel: excelImportChannels.reconcile.name,
        request: { source: excelImportSource, mapping: excelImportMapping },
      },
      {
        invoke: () => api.excelImport.preview(excelImportRequest),
        channel: excelImportChannels.preview.name,
        request: excelImportRequest,
      },
      {
        invoke: () => api.excelImport.commit(excelImportRequest),
        channel: excelImportChannels.commit.name,
        request: excelImportRequest,
      },
      {
        invoke: () => api.documentTemplates.list({}),
        channel: documentTemplatesChannels.list.name,
        request: {},
      },
      {
        invoke: () => api.documentTemplates.get({ id: 'template-1' }),
        channel: documentTemplatesChannels.get.name,
        request: { id: 'template-1' },
      },
      {
        invoke: () => api.documentTemplates.import({}),
        channel: documentTemplatesChannels.import.name,
        request: {},
      },
      {
        invoke: () => api.documentTemplates.rename({ id: 'template-1', name: 'Нова назва' }),
        channel: documentTemplatesChannels.rename.name,
        request: { id: 'template-1', name: 'Нова назва' },
      },
      {
        invoke: () => api.documentTemplates.delete({ id: 'template-1' }),
        channel: documentTemplatesChannels.delete.name,
        request: { id: 'template-1' },
      },
      {
        invoke: () => api.documentTemplates.openOriginal({ id: 'template-1' }),
        channel: documentTemplatesChannels.openOriginal.name,
        request: { id: 'template-1' },
      },
      {
        invoke: () =>
          api.documentTemplates.setFieldKind({
            id: 'template-1',
            list: null,
            name: 'ПІБ',
            kind: 'DATE',
            attributeId: null,
            role: null,
          }),
        channel: documentTemplatesChannels.setFieldKind.name,
        request: {
          id: 'template-1',
          list: null,
          name: 'ПІБ',
          kind: 'DATE',
          attributeId: null,
          role: null,
        },
      },
      {
        invoke: () =>
          api.documentTemplates.createRole({ id: 'template-1', list: null, name: 'Здав' }),
        channel: documentTemplatesChannels.createRole.name,
        request: { id: 'template-1', list: null, name: 'Здав' },
      },
      {
        invoke: () =>
          api.documentTemplates.renameRole({ id: 'template-1', roleId: 'r1', name: 'Прийняв' }),
        channel: documentTemplatesChannels.renameRole.name,
        request: { id: 'template-1', roleId: 'r1', name: 'Прийняв' },
      },
      {
        invoke: () => api.documentTemplates.deleteRole({ id: 'template-1', roleId: 'r1' }),
        channel: documentTemplatesChannels.deleteRole.name,
        request: { id: 'template-1', roleId: 'r1' },
      },
      {
        invoke: () =>
          api.documentTemplates.autofill({ templateId: 'template-1', documentId: 'document-1' }),
        channel: documentTemplatesChannels.autofill.name,
        request: { templateId: 'template-1', documentId: 'document-1' },
      },
      {
        invoke: () =>
          api.documentTemplates.previewComputations({
            templateId: 'template-1',
            values: { fields: {}, lists: {} },
          }),
        channel: documentTemplatesChannels.previewComputations.name,
        request: { templateId: 'template-1', values: { fields: {}, lists: {} } },
      },
      {
        invoke: () => api.documentTemplates.serviceValues({ dates: ['2024-07-17', null] }),
        channel: documentTemplatesChannels.serviceValues.name,
        request: { dates: ['2024-07-17', null] },
      },
      {
        invoke: () => api.responsiblePeople.listAttributes({}),
        channel: responsiblePeopleChannels.listAttributes.name,
        request: {},
      },
      {
        invoke: () => api.responsiblePeople.createAttribute({ name: 'Звання' }),
        channel: responsiblePeopleChannels.createAttribute.name,
        request: { name: 'Звання' },
      },
      {
        invoke: () => api.responsiblePeople.renameAttribute({ id: 'a1', name: 'Посада' }),
        channel: responsiblePeopleChannels.renameAttribute.name,
        request: { id: 'a1', name: 'Посада' },
      },
      {
        invoke: () => api.responsiblePeople.setAttributeShownInTable({ id: 'a1', shown: false }),
        channel: responsiblePeopleChannels.setAttributeShownInTable.name,
        request: { id: 'a1', shown: false },
      },
      {
        invoke: () => api.responsiblePeople.activateAttribute({ id: 'a1' }),
        channel: responsiblePeopleChannels.activateAttribute.name,
        request: { id: 'a1' },
      },
      {
        invoke: () => api.responsiblePeople.deactivateAttribute({ id: 'a1' }),
        channel: responsiblePeopleChannels.deactivateAttribute.name,
        request: { id: 'a1' },
      },
      {
        invoke: () => api.responsiblePeople.deleteAttribute({ id: 'a1' }),
        channel: responsiblePeopleChannels.deleteAttribute.name,
        request: { id: 'a1' },
      },
      {
        invoke: () => api.responsiblePeople.list({ includeInactive: true }),
        channel: responsiblePeopleChannels.list.name,
        request: { includeInactive: true },
      },
      {
        invoke: () =>
          api.responsiblePeople.create({
            name: 'Іваненко',
            gender: null,
            attributeValues: { a1: 'солдат' },
            locationIds: ['l1'],
          }),
        channel: responsiblePeopleChannels.create.name,
        request: {
          name: 'Іваненко',
          gender: null,
          attributeValues: { a1: 'солдат' },
          locationIds: ['l1'],
        },
      },
      {
        invoke: () =>
          api.responsiblePeople.update({
            id: 'p1',
            name: 'Іваненко',
            gender: 'FEMININE',
            attributeValues: {},
            locationIds: [],
          }),
        channel: responsiblePeopleChannels.update.name,
        request: {
          id: 'p1',
          name: 'Іваненко',
          gender: 'FEMININE',
          attributeValues: {},
          locationIds: [],
        },
      },
      {
        invoke: () => api.locations.update({ id: 'l1', name: 'Склад', personIds: ['p1', 'p2'] }),
        channel: locationsChannels.update.name,
        request: { id: 'l1', name: 'Склад', personIds: ['p1', 'p2'] },
      },
      {
        invoke: () =>
          api.documentTemplates.setFieldCase({
            id: 'template-1',
            list: null,
            name: 'ПІБ',
            grammaticalCase: 'DATIVE',
          }),
        channel: documentTemplatesChannels.setFieldCase.name,
        request: { id: 'template-1', list: null, name: 'ПІБ', grammaticalCase: 'DATIVE' },
      },
      {
        invoke: () =>
          api.documentTemplates.inflect({
            items: [
              { text: 'Нескорожений', grammaticalCase: 'DATIVE', as: 'PERSON_NAME', gender: null },
            ],
          }),
        channel: documentTemplatesChannels.inflect.name,
        request: {
          items: [
            { text: 'Нескорожений', grammaticalCase: 'DATIVE', as: 'PERSON_NAME', gender: null },
          ],
        },
      },
      {
        invoke: () =>
          api.generatedDocuments.generate({
            templateId: 'template-1',
            values: { fields: {}, lists: {} },
            title: 'Документ',
            documentId: null,
            source: null,
          }),
        channel: generatedDocumentsChannels.generate.name,
        request: {
          templateId: 'template-1',
          values: { fields: {}, lists: {} },
          title: 'Документ',
          documentId: null,
          source: null,
        },
      },
      {
        invoke: () => api.generatedDocuments.list({ query: '', limit: 20, offset: 0 }),
        channel: generatedDocumentsChannels.list.name,
        request: { query: '', limit: 20, offset: 0 },
      },
      {
        invoke: () => api.generatedDocuments.getValues({ id: 'generated-1' }),
        channel: generatedDocumentsChannels.getValues.name,
        request: { id: 'generated-1' },
      },
      {
        invoke: () => api.generatedDocuments.rename({ id: 'generated-1', title: 'Назва' }),
        channel: generatedDocumentsChannels.rename.name,
        request: { id: 'generated-1', title: 'Назва' },
      },
      {
        invoke: () => api.generatedDocuments.link({ id: 'generated-1', documentId: 'document-1' }),
        channel: generatedDocumentsChannels.link.name,
        request: { id: 'generated-1', documentId: 'document-1' },
      },
      {
        invoke: () => api.generatedDocuments.unlink({ id: 'generated-1' }),
        channel: generatedDocumentsChannels.unlink.name,
        request: { id: 'generated-1' },
      },
      {
        invoke: () => api.generatedDocuments.delete({ id: 'generated-1' }),
        channel: generatedDocumentsChannels.delete.name,
        request: { id: 'generated-1' },
      },
      {
        invoke: () => api.generatedDocuments.open({ id: 'generated-1' }),
        channel: generatedDocumentsChannels.open.name,
        request: { id: 'generated-1' },
      },
      {
        invoke: () => api.generatedDocuments.saveAs({ id: 'generated-1' }),
        channel: generatedDocumentsChannels.saveAs.name,
        request: { id: 'generated-1' },
      },
    ];

    for (const route of routes) {
      await route.invoke();
    }

    expect(routes).toHaveLength(accountingChannelNames().length);
    expect(invocations).toEqual(routes.map(({ channel, request }) => ({ channel, request })));
  });
});

const documentTypeDto = {
  id: 'request',
  name: 'Заявка',
  causesMovement: false,
  requiresNumber: true,
  requiresDocumentDate: true,
  requiresRegister: true,
  requiresRegisterEntryNumber: true,
  isActive: true,
  updatedAt: '2026-08-14T00:00:00.000Z',
} as const;

const documentTypeStatusDto = {
  documentTypeId: 'request',
  statusId: 'closed',
  statusName: 'Закрито',
  statusIsActive: true,
  sortOrder: 3,
  isFinal: true,
} as const;

const unusedExportCapabilities = {
  dialogs: { chooseExportDestination: async () => null },
  exportedFiles: { rememberExportedFile: vi.fn() },
};

type TestIpcServices = {
  home: HomeModule['queries'];
  dataQuality: DataQualityModule['queries'];
  labels: LabelsModule['export'];
  data: DataModule['commands'] & DataModule['queries'];
  operations: OperationsModule['commands'];
  operationQueries: OperationsModule['queries'];
  operationTypes: OperationTypesModule['commands'];
  operationTypeQueries: OperationTypesModule['queries'];
  documentTypes: DocumentTypesModule['commands'];
  documentTypeQueries: DocumentTypesModule['queries'];
  documents: DocumentsModule['commands'];
  documentQueries: DocumentsModule['queries'];
  recordTags: Pick<RecordTagCommands, 'setDocumentTags' | 'setOperationTags'>;
  inventory: InventoryModule['commands'];
  inventoryDeletion: InventoryModule['deletion'];
  inventoryUsage: InventoryModule['usage'];
  inventoryQueries: InventoryModule['queries'];
  inventoryDocuments: InventoryModule['documents'];
  inventoryExport: InventoryModule['export'];
  inventoryAsOfExport: InventoryModule['asOfExport'];
  inventoryTurnoverExport: InventoryModule['turnoverExport'];
  documentTemplates: DocumentTemplatesModule['templates'];
  documentTemplateQueries: DocumentTemplatesModule['queries'];
  templateAutofill: DocumentTemplatesModule['autofill'];
  templateServiceValues: DocumentTemplatesModule['serviceValues'];
  templateRoles: DocumentTemplatesModule['roles'];
  generateDocument: DocumentTemplatesModule['generation'];
  inflectTemplateValues: DocumentTemplatesModule['inflection'];
  generatedDocuments: DocumentTemplatesModule['generated'];
};

function createStubIpcServices(): TestIpcServices {
  const successfulVoid = async () => ({ ok: true as const, value: undefined });
  const missingTemplate = async () => ({
    ok: false as const,
    error: { code: 'TEMPLATE_NOT_FOUND' as const, message: 'missing' },
  });
  const missingGenerated = async () => ({
    ok: false as const,
    error: { code: 'GENERATED_DOCUMENT_NOT_FOUND' as const, message: 'missing' },
  });
  return {
    documentTemplateQueries: {
      previewComputations: async () => ({
        ok: true as const,
        value: { values: { fields: {}, lists: {} }, issues: [] },
      }),
      listTemplates: async () => ({ ok: true as const, value: [] }),
      getTemplate: missingTemplate,
      readOriginal: missingTemplate,
      listGenerated: async () => ({ ok: true as const, value: { items: [], total: 0 } }),
      readFile: missingGenerated,
      getValues: missingGenerated,
    },
    documentTemplates: {
      import: missingTemplate,
      rename: missingTemplate,
      delete: missingTemplate,
      setFieldKind: missingTemplate,
      setFieldCase: missingTemplate,
    },
    templateRoles: { create: missingTemplate, rename: missingTemplate, delete: missingTemplate },
    templateAutofill: { forDocument: missingTemplate },
    templateServiceValues: {
      values: async () => ({ ok: true as const, value: { asOf: '2026-10-22', values: [] } }),
    },
    generateDocument: { generate: missingTemplate },
    inflectTemplateValues: { inflect: async () => ({ ok: true as const, value: [] }) },
    generatedDocuments: {
      rename: missingGenerated,
      link: missingGenerated,
      unlink: missingGenerated,
      delete: missingGenerated,
    },
    inventoryDocuments: { attach: successfulVoid, detach: successfulVoid },
    inventoryDeletion: { delete: successfulVoid },
    inventoryUsage: { usage: () => ({ ok: true, value: { links: [] } }) },
    inventory: {
      create: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      update: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      archive: successfulVoid,
      createInTransaction: () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      enrichInTransaction: () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
    },
    inventoryQueries: {
      search: async () => ({ ok: true, value: { items: [], total: 0, limit: 50, offset: 0 } }),
      getCard: async () => ({ ok: true, value: null }),
      getShares: async () => ({ ok: true, value: [] }),
      filterOptions: async () => ({
        ok: true,
        value: { BOOK: [], CATEGORY: [], SOURCE: [], LOCATION: [], PERSON: [] },
      }),
    },
    inventoryExport: {
      execute: async () => ({
        ok: true,
        value: { status: 'CREATED', filePath: '/home/перелік.xlsx', rowCount: 1 },
      }),
    },
    inventoryAsOfExport: {
      execute: async () => ({
        ok: true,
        value: { status: 'CREATED', filePath: '/home/залишки.xlsx', rowCount: 1 },
      }),
    },
    inventoryTurnoverExport: {
      execute: async () => ({
        ok: true,
        value: { status: 'CREATED', filePath: '/home/turnover.xlsx', rowCount: 1 },
      }),
    },
    operations: {
      rebuildBalances: async () => ({
        ok: true,
        value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
      }),
      post: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      postWithin: () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      update: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      deletePosted: successfulVoid,
      deleteDraft: successfulVoid,
    },
    operationTypes: {
      create: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      rename: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      setBasisDocuments: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      deactivate: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
    },
    operationTypeQueries: {
      list: async () => ({ ok: true, value: [] }),
    },
    documents: {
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
      setSigned: async () => ({
        ok: false,
        error: { code: 'STORAGE_FAILURE', message: 'failure' },
      }),
      delete: successfulVoid,
      link: successfulVoid,
      unlink: successfulVoid,
    },
    documentQueries: {
      list: async () => ({ ok: true, value: { items: [], total: 0, limit: 50, offset: 0 } }),
      getCard: async () => ({ ok: true, value: null }),
    },
    documentTypes: {
      create: async () => ({ ok: true, value: documentTypeDto }),
      rename: async () => ({ ok: true, value: documentTypeDto }),
      setRequirements: async () => ({ ok: true, value: documentTypeDto }),
      setCausesMovement: async () => ({ ok: true, value: documentTypeDto }),
      replaceStatusRoute: async () => ({ ok: true, value: [] }),
      setStatusFinality: async () => ({ ok: true, value: documentTypeStatusDto }),
      update: async () => ({
        ok: true,
        value: { documentType: documentTypeDto, statuses: [documentTypeStatusDto] },
      }),
      deactivate: async () => ({ ok: true, value: documentTypeDto }),
    },
    documentTypeQueries: {
      list: async () => ({ ok: true, value: [] }),
      listStatuses: async () => ({ ok: true, value: [] }),
    },
    recordTags: {
      setDocumentTags: async () => ({ ok: true, value: [] }),
      setOperationTags: async () => ({ ok: true, value: [] }),
    },
    data: {
      rebuildBalances: async () => ({
        ok: true,
        value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
      }),
      createBackup: async () => ({
        ok: true,
        value: {
          path: '/home/копія.pabak',
          byteLength: 4200,
          createdAt: '2026-09-07T09:00:00.000Z',
          schemaStamp: 2,
        },
      }),
      checkIntegrity: async () => ({
        ok: true,
        value: {
          checkedAt: '2026-09-07T09:00:00.000Z',
          pages: { status: 'OK' },
          references: { status: 'OK' },
          balances: { status: 'CONSISTENT' },
        },
      }),
      databaseLocation: () => ({ path: '/tmp/accounting.sqlite' }),
      userRecordPresence: async () => ({ ok: true, value: { hasUserRecords: true } }),
      replaceWorkingDatabase: async () => ({
        ok: true as const,
        value: {
          emergencyCopy: { path: '/data/аварійна.pabak', structure: 'VERIFIED' as const },
        },
      }),
    },
    dataQuality: {
      report: async () => ({
        ok: true,
        value: { checkedAt: '2026-10-16T09:30:00.000Z', groups: [] },
      }),
    },
    labels: {
      execute: async () => ({ ok: true, value: { status: 'CANCELLED' } }),
    },
    home: {
      getOverview: async () => ({
        ok: true,
        value: {
          summary: {
            positionCount: 0,
            totalValueMinor: 0,
            locationCount: 0,
            responsiblePersonCount: 0,
          },
          distributions: [],
          quickActions: [],
          setupProgress: { complete: true, steps: [] },
        },
      }),
      getRelationships: async (request) => ({ ok: true, value: { ...request, groups: [] } }),
      getReminders: async () => ({
        ok: true,
        value: {
          unsignedDocuments: { totalCount: 0, items: [] },
          signedWithoutPostedOperation: { totalCount: 0, items: [] },
          unfinishedDocuments: { totalCount: 0, items: [] },
          draftOperations: { totalCount: 0, items: [] },
        },
      }),
      getRecentOperations: async () => ({ ok: true, value: [] }),
      getBalanceHealth: async () => ({ ok: true, value: { status: 'CONSISTENT' } }),
    },
    operationQueries: {
      checkBalances: async () => ({
        ok: true,
        value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
      }),
      list: async () => ({ ok: true, value: { items: [], total: 0, limit: 20, offset: 0 } }),
      getCard: async () => ({ ok: true, value: null }),
      availableBalances: async () => ({ ok: true, value: [] }),
      sourcePeople: async () => ({ ok: true, value: [] }),
    },
  };
}

function registerLocationsForTest(trusted = true) {
  const handlers = new Map<string, IpcHandler>();
  const update = vi.fn(async () => ({ ok: true as const, value: undefined }));
  const handle = createHandle({
    registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
    isTrustedSender: () => trusted,
    diagnostics: { error: vi.fn() },
  });
  registerLocationsIpc(handle, { commands: { update } });
  return { handlers, update };
}

function registerResponsiblePeopleForTest(trusted = true) {
  const handlers = new Map<string, IpcHandler>();
  const ok = async () => ({ ok: true as const, value: undefined });
  const module = {
    commands: {
      people: {
        create: vi.fn(async () => ({ ok: true as const, value: { id: 'p1' } })),
        update: vi.fn(ok),
      },
      attributes: {
        create: vi.fn(async () => ({
          ok: true as const,
          value: { id: 'a1', name: 'Звання', sortOrder: 1, isActive: true, showInTable: true },
        })),
        rename: vi.fn(ok),
        setShownInTable: vi.fn(ok),
        activate: vi.fn(ok),
        deactivate: vi.fn(ok),
        delete: vi.fn(ok),
      },
    },
    queries: {
      list: vi.fn(async () => ({ ok: true as const, value: [] })),
      listAttributes: vi.fn(async () => ({ ok: true as const, value: [] })),
    },
  };
  const handle = createHandle({
    registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
    isTrustedSender: () => trusted,
    diagnostics: { error: vi.fn() },
  });
  registerResponsiblePeopleIpc(handle, module);
  return { handlers, module };
}

function registerReferencesForTest(trusted = true) {
  const handlers = new Map<string, IpcHandler>();
  const reference = { id: 's1', name: 'Новий', isActive: true, createdAt: '', updatedAt: '' };
  const module = {
    commands: {
      create: vi.fn(async () => ({ ok: true as const, value: reference })),
      update: vi.fn(async () => ({ ok: true as const, value: reference })),
      deactivate: vi.fn(async () => ({ ok: true as const, value: undefined })),
    },
    deletion: { delete: vi.fn(async () => ({ ok: true as const, value: undefined })) },
    queries: { list: vi.fn(async () => ({ ok: true as const, value: [] })) },
    usage: { usage: vi.fn(() => ({ ok: true as const, value: [] })) },
  };
  const handle = createHandle({
    registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
    isTrustedSender: () => trusted,
    diagnostics: { error: vi.fn() },
  });
  registerReferencesIpc(handle, module);
  return { handlers, module };
}

function registerForTest(
  services: Pick<TestIpcServices, 'home'> &
    Partial<
      Pick<
        TestIpcServices,
        | 'data'
        | 'labels'
        | 'operations'
        | 'operationQueries'
        | 'operationTypes'
        | 'operationTypeQueries'
        | 'documentTypes'
        | 'documentTypeQueries'
        | 'documents'
        | 'documentQueries'
        | 'recordTags'
        | 'inventory'
        | 'inventoryQueries'
        | 'inventoryDeletion'
        | 'inventoryUsage'
        | 'inventoryDocuments'
        | 'inventoryExport'
        | 'inventoryAsOfExport'
        | 'inventoryTurnoverExport'
        | 'dataQuality'
        | 'documentTemplates'
        | 'documentTemplateQueries'
        | 'templateAutofill'
        | 'templateServiceValues'
        | 'templateRoles'
        | 'generateDocument'
        | 'inflectTemplateValues'
        | 'generatedDocuments'
      >
    >,
  trusted = true,
  capabilities: {
    readonly chooseBackupDestination?: (
      suggestedDirectory: string | null,
    ) => Promise<string | null>;
    readonly chooseExportDestination?: (suggestedFileName: string) => Promise<string | null>;
    readonly revealDatabase?: () => void;
    readonly chooseBackupSource?: () => Promise<string | null>;
    readonly relaunchApplication?: () => void;
    readonly rememberExportedFile?: (filePath: string) => void;
    readonly analyticsExport?: HomeModule['analyticsExport'];
    readonly diagnostics?: { readonly error: ReturnType<typeof vi.fn<() => void>> };
    readonly openExportedFile?: (filePath: string) => Promise<OpenExportedFileOutcome>;
    readonly chooseTemplateSource?: () => Promise<{ fileName: string; bytes: Uint8Array } | null>;
    readonly chooseGeneratedDestination?: (suggestedFileName: string) => Promise<string | null>;
    readonly chooseLabelsDestination?: (suggestedFileName: string) => Promise<string | null>;
    readonly writeFile?: (path: string, bytes: Uint8Array) => void;
    readonly openReadOnlyCopy?: (source: {
      fileName: string;
      bytes: Uint8Array;
    }) => Promise<{ status: 'OPENED' | 'REVEALED' }>;
  } = {},
) {
  const handlers = new Map<string, IpcHandler>();
  const diagnostics = capabilities.diagnostics ?? { error: vi.fn() };
  const defaults = createStubIpcServices();
  registerHomeIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      queries: services.home,
      analyticsExport: capabilities.analyticsExport ?? {
        execute: async () => ({ ok: true, value: { status: 'CANCELLED' } }),
      },
      files: {
        chooseExportDestination: capabilities.chooseExportDestination ?? (async () => null),
        rememberExportedFile: capabilities.rememberExportedFile ?? vi.fn(),
      },
    },
  );
  registerDataQualityIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    { queries: services.dataQuality ?? defaults.dataQuality },
  );
  registerLabelsIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      export: services.labels ?? defaults.labels,
      files: {
        chooseDestination: capabilities.chooseLabelsDestination ?? (async () => null),
        rememberExportedFile: capabilities.rememberExportedFile ?? vi.fn(),
      },
    },
  );
  registerExcelImportIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      inspection: { inspect: vi.fn() },
      reconciliation: { reconcile: vi.fn() },
      preview: { preview: vi.fn() },
      commands: { commit: vi.fn() },
      files: { chooseSource: async () => null, isChosen: () => false, remember: vi.fn() },
    } as unknown as ExcelImportModule,
  );
  registerDataIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      commands: services.data ?? defaults.data,
      queries: services.data ?? defaults.data,
      desktop: {
        chooseBackupSource: capabilities.chooseBackupSource ?? (async () => null),
        chooseBackupDestination: capabilities.chooseBackupDestination ?? (async () => null),
        path: '/tmp/accounting.sqlite',
        temporaryDirectory: tmpdir(),
        close: vi.fn(),
        reveal: capabilities.revealDatabase ?? vi.fn(),
        relaunch: capabilities.relaunchApplication ?? vi.fn(),
      },
    },
  );
  registerDocumentTemplatesIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      templates: services.documentTemplates ?? defaults.documentTemplates,
      queries: services.documentTemplateQueries ?? defaults.documentTemplateQueries,
      autofill: services.templateAutofill ?? defaults.templateAutofill,
      serviceValues: services.templateServiceValues ?? defaults.templateServiceValues,
      roles: services.templateRoles ?? defaults.templateRoles,
      generation: services.generateDocument ?? defaults.generateDocument,
      inflection: services.inflectTemplateValues ?? defaults.inflectTemplateValues,
      generated: services.generatedDocuments ?? defaults.generatedDocuments,
      desktop: {
        chooseTemplateSource: capabilities.chooseTemplateSource ?? (async () => null),
        chooseGeneratedDestination: capabilities.chooseGeneratedDestination ?? (async () => null),
        chooseLabelsDestination: capabilities.chooseLabelsDestination ?? (async () => null),
        chooseImportSource: async () => null,
        chooseBackupDestination: capabilities.chooseBackupDestination ?? (async () => null),
        chooseBackupSource: capabilities.chooseBackupSource ?? (async () => null),
        chooseMergeSources: async () => null,
        chooseExportDestination: capabilities.chooseExportDestination ?? (async () => null),
        writeFile: capabilities.writeFile ?? vi.fn(),
        openReadOnlyCopy: capabilities.openReadOnlyCopy ?? (async () => ({ status: 'OPENED' })),
      },
    },
  );
  registerOperationsIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      commands: services.operations ?? defaults.operations,
      queries: services.operationQueries ?? defaults.operationQueries,
      tags: services.recordTags ?? defaults.recordTags,
    },
  );
  registerOperationTypesIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      commands: services.operationTypes ?? defaults.operationTypes,
      queries: services.operationTypeQueries ?? defaults.operationTypeQueries,
    },
  );
  registerDocumentTypesIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      commands: services.documentTypes ?? defaults.documentTypes,
      queries: services.documentTypeQueries ?? defaults.documentTypeQueries,
    },
  );
  registerInventoryIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      commands: services.inventory ?? defaults.inventory,
      deletion: services.inventoryDeletion ?? defaults.inventoryDeletion,
      usage: services.inventoryUsage ?? defaults.inventoryUsage,
      queries: services.inventoryQueries ?? defaults.inventoryQueries,
      documents: services.inventoryDocuments ?? defaults.inventoryDocuments,
      export: services.inventoryExport ?? defaults.inventoryExport,
      asOfQueries: {
        search: async () => ({
          ok: true,
          value: { items: [], total: 0, limit: 50, offset: 0, contradictions: [] },
        }),
        filterOptions: async () => ({
          ok: true,
          value: { BOOK: [], CATEGORY: [], SOURCE: [], LOCATION: [], PERSON: [] },
        }),
      },
      asOfExport: services.inventoryAsOfExport ?? defaults.inventoryAsOfExport,
      turnoverQueries: {
        search: async () => ({
          ok: true,
          value: {
            items: [],
            totals: {
              positionCount: 0,
              openingValueMinor: 0,
              receivedValueMinor: 0,
              issuedValueMinor: 0,
              closingValueMinor: 0,
            },
            hasContradiction: false,
          },
        }),
        filterOptions: async () => ({
          ok: true,
          value: { BOOK: [], CATEGORY: [], SOURCE: [], LOCATION: [], PERSON: [] },
        }),
      },
      turnoverExport: services.inventoryTurnoverExport ?? defaults.inventoryTurnoverExport,
      files: {
        chooseExportDestination: capabilities.chooseExportDestination ?? (async () => null),
        rememberExportedFile: capabilities.rememberExportedFile ?? vi.fn(),
        openExportedFile: capabilities.openExportedFile ?? (async () => ({ status: 'OPENED' })),
      },
    },
  );
  registerDocumentsIpc(
    createHandle({
      registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
      isTrustedSender: () => trusted,
      diagnostics,
    }),
    {
      commands: services.documents ?? defaults.documents,
      queries: services.documentQueries ?? defaults.documentQueries,
      tags: services.recordTags ?? defaults.recordTags,
    },
  );
  return { handlers, diagnostics };
}

function servicesWithData(overrides: Partial<TestIpcServices['data']>): TestIpcServices {
  const services = createStubIpcServices();
  return { ...services, data: { ...services.data, ...overrides } };
}

function servicesWithInventoryExport(
  overrides: Partial<InventoryModule['export']>,
): TestIpcServices {
  const services = createStubIpcServices();
  return { ...services, inventoryExport: { ...services.inventoryExport, ...overrides } };
}

describe('main-process IPC handlers', () => {
  it('answers the data quality report without a request', async () => {
    const { handlers } = registerForTest(createStubIpcServices());

    const result = await handlers.get(dataQualityChannels.report.name)?.(
      {} as IpcMainInvokeEvent,
      undefined,
    );

    expect(result).toEqual({
      ok: true,
      value: { checkedAt: '2026-10-16T09:30:00.000Z', groups: [] },
    });
  });

  describe('labels generate', () => {
    it('passes the request and the destination dialog to the export and remembers the file', async () => {
      const execute = vi.fn(
        async (input: { chooseDestination: (name: string) => Promise<string | null> }) => {
          await input.chooseDestination('Етикетки 15.10.2026.pdf');
          return {
            ok: true as const,
            value: { status: 'CREATED' as const, filePath: '/home/етикетки.pdf', labelCount: 2 },
          };
        },
      );
      const chooseLabelsDestination = vi.fn(async () => '/home/етикетки.pdf');
      const rememberExportedFile = vi.fn();
      const { handlers } = registerForTest(
        { ...createStubIpcServices(), labels: { execute } },
        true,
        { chooseLabelsDestination, rememberExportedFile },
      );

      const result = await handlers.get(labelsChannels.generate.name)?.(
        {} as IpcMainInvokeEvent,
        labelsRequest,
      );

      expect(execute).toHaveBeenCalledWith({
        request: labelsRequest,
        chooseDestination: chooseLabelsDestination,
      });
      expect(chooseLabelsDestination).toHaveBeenCalledWith('Етикетки 15.10.2026.pdf');
      expect(rememberExportedFile).toHaveBeenCalledWith('/home/етикетки.pdf');
      expect(result).toEqual({
        ok: true,
        value: { status: 'CREATED', filePath: '/home/етикетки.pdf', labelCount: 2 },
      });
    });

    it('does not remember anything when the dialog was dismissed', async () => {
      const rememberExportedFile = vi.fn();
      const { handlers } = registerForTest(createStubIpcServices(), true, { rememberExportedFile });

      const result = await handlers.get(labelsChannels.generate.name)?.(
        {} as IpcMainInvokeEvent,
        labelsRequest,
      );

      expect(result).toEqual({ ok: true, value: { status: 'CANCELLED' } });
      expect(rememberExportedFile).not.toHaveBeenCalled();
    });

    it('surfaces a refusal of the export as the channel result', async () => {
      const refusal = {
        ok: false as const,
        error: { code: 'LABEL_QR_TOO_LONG' as const, message: 'завеликі для QR-коду' },
      };
      const { handlers } = registerForTest({
        ...createStubIpcServices(),
        labels: { execute: async () => refusal },
      });

      const result = await handlers.get(labelsChannels.generate.name)?.(
        {} as IpcMainInvokeEvent,
        labelsRequest,
      );

      expect(result).toEqual(refusal);
    });

    it('rejects an unknown key and an untrusted sender before the export runs', async () => {
      const execute = vi.fn();
      const services = { ...createStubIpcServices(), labels: { execute } };

      const strict = registerForTest(services);
      expect(
        await strict.handlers.get(labelsChannels.generate.name)?.({} as IpcMainInvokeEvent, {
          ...labelsRequest,
          extra: true,
        }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });

      const untrusted = registerForTest(services, false);
      expect(
        await untrusted.handlers.get(labelsChannels.generate.name)?.(
          {} as IpcMainInvokeEvent,
          labelsRequest,
        ),
      ).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_IPC_SENDER' } });
      expect(execute).not.toHaveBeenCalled();
    });
  });

  describe('home export-analytics', () => {
    const exportRequest = { mode: 'DISTRIBUTION', dimension: 'SOURCE', metric: 'VALUE' } as const;

    it('passes the request and the destination dialog to the export and remembers the file', async () => {
      const execute = vi.fn(
        async (input: { chooseDestination: (name: string) => Promise<string | null> }) => {
          await input.chooseDestination('Аналітика залишків — Джерело надходження 26.10.2026.xlsx');
          return {
            ok: true as const,
            value: { status: 'CREATED' as const, filePath: '/home/аналітика.xlsx' },
          };
        },
      );
      const chooseExportDestination = vi.fn(async () => '/home/аналітика.xlsx');
      const rememberExportedFile = vi.fn();
      const { handlers } = registerForTest(createStubIpcServices(), true, {
        analyticsExport: { execute },
        chooseExportDestination,
        rememberExportedFile,
      });

      const result = await handlers.get(homeChannels.exportAnalytics.name)?.(
        {} as IpcMainInvokeEvent,
        exportRequest,
      );

      expect(execute).toHaveBeenCalledWith({
        request: exportRequest,
        chooseDestination: chooseExportDestination,
      });
      expect(rememberExportedFile).toHaveBeenCalledWith('/home/аналітика.xlsx');
      expect(result).toEqual({
        ok: true,
        value: { status: 'CREATED', filePath: '/home/аналітика.xlsx' },
      });
    });

    it('does not remember anything when the dialog was dismissed', async () => {
      const rememberExportedFile = vi.fn();
      const { handlers } = registerForTest(createStubIpcServices(), true, { rememberExportedFile });

      const result = await handlers.get(homeChannels.exportAnalytics.name)?.(
        {} as IpcMainInvokeEvent,
        exportRequest,
      );

      expect(result).toEqual({ ok: true, value: { status: 'CANCELLED' } });
      expect(rememberExportedFile).not.toHaveBeenCalled();
    });

    it('rejects an unknown key, a repeated dimension and an untrusted sender before the export runs', async () => {
      const execute = vi.fn();
      const strict = registerForTest(createStubIpcServices(), true, {
        analyticsExport: { execute },
      });
      const handler = strict.handlers.get(homeChannels.exportAnalytics.name);

      expect(
        await handler?.({} as IpcMainInvokeEvent, { ...exportRequest, extra: true }),
      ).toMatchObject({
        ok: false,
        error: { code: 'INVALID_REQUEST' },
      });
      expect(
        await handler?.({} as IpcMainInvokeEvent, {
          mode: 'RELATIONSHIPS',
          primaryDimension: 'SOURCE',
          secondaryDimension: 'SOURCE',
          sort: 'VALUE',
        }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });

      const untrusted = registerForTest(createStubIpcServices(), false, {
        analyticsExport: { execute },
      });
      expect(
        await untrusted.handlers.get(homeChannels.exportAnalytics.name)?.(
          {} as IpcMainInvokeEvent,
          exportRequest,
        ),
      ).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_IPC_SENDER' } });
      expect(execute).not.toHaveBeenCalled();
    });
  });

  it('registers exactly the typed channel allowlist', () => {
    const { handlers } = registerForTest(createStubIpcServices());

    expect([...handlers.keys()].sort()).toEqual(
      [
        ...Object.values(homeChannels).map((channel) => channel.name),
        ...Object.values(dataQualityChannels).map((channel) => channel.name),
        ...Object.values(labelsChannels).map((channel) => channel.name),
        ...Object.values(excelImportChannels).map((channel) => channel.name),
        ...Object.values(dataChannels).map((channel) => channel.name),
        ...Object.values(documentTemplatesChannels).map((channel) => channel.name),
        ...Object.values(generatedDocumentsChannels).map((channel) => channel.name),
        ...Object.values(operationsChannels).map((channel) => channel.name),
        ...Object.values(operationTypesChannels).map((channel) => channel.name),
        ...Object.values(documentTypesChannels).map((channel) => channel.name),
        ...Object.values(documentsChannels).map((channel) => channel.name),
        ...Object.values(inventoryChannels).map((channel) => channel.name),
      ].sort(),
    );
  });

  it('no longer routes document types through the reference channels', async () => {
    const { handlers, module } = registerReferencesForTest();

    const result = await handlers.get(referencesChannels.list.name)?.({} as IpcMainInvokeEvent, {
      kind: 'DOCUMENT_TYPE',
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
    });
    expect(module.queries.list).not.toHaveBeenCalled();
  });

  it('routes the reference channels to their commands and queries', async () => {
    const { handlers, module } = registerReferencesForTest();

    await handlers.get(referencesChannels.list.name)?.({} as never, { kind: 'LOCATION' });
    await handlers.get(referencesChannels.create.name)?.({} as never, {
      kind: 'STATUS',
      name: 'Новий',
    });
    await handlers.get(referencesChannels.update.name)?.({} as never, {
      kind: 'STATUS',
      id: 's1',
      name: 'Інший',
    });
    await handlers.get(referencesChannels.deactivate.name)?.({} as never, {
      kind: 'STATUS',
      id: 's1',
    });
    await handlers.get(referencesChannels.usage.name)?.({} as never, { kind: 'LOCATION' });
    await handlers.get(referencesChannels.delete.name)?.({} as never, {
      kind: 'STATUS',
      id: 's1',
    });

    expect(module.usage.usage).toHaveBeenCalledWith('LOCATION');
    expect(module.deletion.delete).toHaveBeenCalledWith({ kind: 'STATUS', id: 's1' });
    expect(module.queries.list).toHaveBeenCalledWith({ kind: 'LOCATION', includeInactive: false });
    expect(module.commands.create).toHaveBeenCalledWith({ kind: 'STATUS', name: 'Новий' });
    expect(module.commands.update).toHaveBeenCalledWith({
      kind: 'STATUS',
      id: 's1',
      name: 'Інший',
    });
    expect(module.commands.deactivate).toHaveBeenCalledWith({ kind: 'STATUS', id: 's1' });
  });

  it('rejects an untrusted sender on the reference channels', async () => {
    const { handlers, module } = registerReferencesForTest(false);

    expect(
      await handlers.get(referencesChannels.create.name)?.({} as never, {
        kind: 'STATUS',
        name: 'Новий',
      }),
    ).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_IPC_SENDER' } });
    expect(module.commands.create).not.toHaveBeenCalled();
  });

  it('rejects an unknown field on a document type request', async () => {
    const { handlers } = registerForTest(createStubIpcServices());

    const result = await handlers.get(documentTypesChannels.rename.name)?.(
      {} as IpcMainInvokeEvent,
      {
        documentTypeId: 'request',
        name: 'Заява',
        unexpected: true,
      },
    );

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
  });

  it('wraps a document type failure as a public error', async () => {
    const services = createStubIpcServices();
    services.documentTypes.rename = async () => ({
      ok: false as const,
      error: {
        code: 'DOCUMENT_TYPE_NOT_FOUND',
        message: 'Тип документа не знайдено',
        documentTypeId: 'no-such-type',
      },
    });
    const { handlers } = registerForTest(services);

    const result = await handlers.get(documentTypesChannels.rename.name)?.(
      {} as IpcMainInvokeEvent,
      {
        documentTypeId: 'no-such-type',
        name: 'Заява',
      },
    );

    expect(result).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_NOT_FOUND', message: 'Тип документа не знайдено' },
    });
  });

  it.each([
    'accounting:inventory:start-service',
    'accounting:inventory:cancel-service',
    'accounting:inventory:attach-document-many',
  ])('has no %s channel', (name) => {
    expect(accountingChannelNames()).not.toContain(name);
  });

  it('deletes the requested document through its command channel', async () => {
    const services = createStubIpcServices();
    const remove = vi.fn(services.documents.delete);
    services.documents.delete = remove;
    const { handlers } = registerForTest(services);
    expect(
      await handlers.get(documentsChannels.delete.name)?.({} as IpcMainInvokeEvent, {
        id: 'doc-1',
      }),
    ).toEqual({ ok: true, value: undefined });
    expect(remove).toHaveBeenCalledExactlyOnceWith({ id: 'doc-1' });
  });

  it.each([
    { trusted: true, request: { id: 'doc-1', extra: true }, code: 'INVALID_REQUEST' },
    { trusted: true, request: { id: '' }, code: 'INVALID_REQUEST' },
    { trusted: false, request: { id: 'doc-1' }, code: 'UNAUTHORIZED_IPC_SENDER' },
  ])('rejects document deletion: $code ($request)', async ({ trusted, request, code }) => {
    const services = createStubIpcServices();
    const remove = vi.fn(services.documents.delete);
    services.documents.delete = remove;
    const { handlers } = registerForTest(services, trusted);
    expect(
      await handlers.get(documentsChannels.delete.name)?.({} as IpcMainInvokeEvent, request),
    ).toMatchObject({ ok: false, error: { code } });
    expect(remove).not.toHaveBeenCalled();
  });

  it('preserves the operation count in a public document deletion refusal', async () => {
    const services = createStubIpcServices();
    services.documents.delete = async () => ({
      ok: false,
      error: {
        code: 'DOCUMENT_HAS_OPERATIONS',
        message: 'Документ є підставою операцій',
        operationCount: 2,
      },
    });
    const { handlers } = registerForTest(services);
    expect(
      await handlers.get(documentsChannels.delete.name)?.({} as IpcMainInvokeEvent, {
        id: 'doc-1',
      }),
    ).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_HAS_OPERATIONS',
        message: 'Документ є підставою операцій',
        operationCount: 2,
      },
    });
  });

  it('passes the signed flag to the document service', async () => {
    const services = createStubIpcServices();
    const setSigned = vi.fn(services.documents.setSigned);
    services.documents.setSigned = setSigned;
    const { handlers } = registerForTest(services);

    await handlers.get(documentsChannels.setSigned.name)?.({} as IpcMainInvokeEvent, {
      id: 'doc-1',
      isSigned: true,
    });

    expect(setSigned).toHaveBeenCalledWith({ id: 'doc-1', isSigned: true });
  });

  it('відхиляє позначки з недозволеного контексту', async () => {
    const { handlers } = registerForTest(createStubIpcServices(), false);

    const result = await handlers.get(documentsChannels.setTags.name)?.({} as IpcMainInvokeEvent, {
      id: 'doc-1',
      labels: ['звірити'],
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UNAUTHORIZED_IPC_SENDER',
        message: 'Запит надійшов із недозволеного контексту',
      },
    });
  });

  it('відхиляє позначки з полем поза контрактом', async () => {
    const { handlers } = registerForTest(createStubIpcServices());

    const result = await handlers.get(operationsChannels.setTags.name)?.({} as IpcMainInvokeEvent, {
      id: 'op-1',
      labels: [],
      kind: 'DOCUMENT',
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
    });
  });

  it('delegates a trusted document tags request and maps its success', async () => {
    const setDocumentTags = vi.fn(async () => ({
      ok: true as const,
      value: ['на підпис', 'звірити'] as const,
    }));
    const setOperationTags = vi.fn(async () => ({
      ok: true as const,
      value: [] as const,
    }));
    const services = createStubIpcServices();
    services.recordTags = { setDocumentTags, setOperationTags };
    const { handlers } = registerForTest(services);

    const result = await handlers.get(documentsChannels.setTags.name)?.({} as IpcMainInvokeEvent, {
      id: 'doc-1',
      labels: ['  на  підпис ', 'звірити'],
    });

    expect(setDocumentTags).toHaveBeenCalledWith('doc-1', ['  на  підпис ', 'звірити']);
    expect(setOperationTags).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: true,
      value: ['на підпис', 'звірити'],
    });
  });

  it('delegates a trusted operation tags request and maps its success', async () => {
    const setDocumentTags = vi.fn(async () => ({
      ok: true as const,
      value: [] as const,
    }));
    const setOperationTags = vi.fn(async () => ({
      ok: true as const,
      value: ['звірити'] as const,
    }));
    const services = createStubIpcServices();
    services.recordTags = { setDocumentTags, setOperationTags };
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.setTags.name)?.({} as IpcMainInvokeEvent, {
      id: 'op-1',
      labels: ['звірити'],
    });

    expect(setOperationTags).toHaveBeenCalledWith('op-1', ['звірити']);
    expect(setDocumentTags).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, value: ['звірити'] });
  });

  it('rejects a negative quantity before calling the operation use case', async () => {
    const services = createStubIpcServices();
    services.operations.post = vi.fn(services.operations.post);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.post.name)?.({} as never, {
      operationTypeId: 'receipt-external',
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: -1, servedSince: null }],
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'INVALID_REQUEST',
        message: 'Некоректні дані запиту',
      },
    });
    expect(services.operations.post).not.toHaveBeenCalled();
  });

  it('rejects a repeated basis document before calling the operation use case', async () => {
    const services = createStubIpcServices();
    services.operations.post = vi.fn(services.operations.post);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.post.name)?.({} as never, {
      operationTypeId: 'receipt-external',
      state: 'DRAFT',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: ['document-a', 'document-a'],
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 1_000, servedSince: null }],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(services.operations.post).not.toHaveBeenCalled();
  });

  it.each([
    {
      code: 'BASIS_DOCUMENT_REQUIRED' as const,
      message: 'Не додано обовʼязковий документ-підставу',
      documentTypeIds: ['expense-invoice', 'transfer-act'],
    },
    {
      code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED' as const,
      message: 'Цей тип документа не є допустимою підставою для цього типу операції',
      documentTypeId: 'transfer-act',
    },
    {
      code: 'BASIS_DOCUMENT_TYPE_DUPLICATE' as const,
      message: 'В операції може бути лише один документ кожного типу',
      documentTypeId: 'transfer-act',
    },
    {
      code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT' as const,
      message: 'Для цього типу документа вимкнено можливість бути підставою операції',
      documentTypeId: 'request',
    },
    {
      code: 'BASIS_DOCUMENT_GROUP_REQUIRED' as const,
      message: 'Не додано Передача',
      basisGroupIds: ['g', 'other'],
    },
    {
      code: 'BASIS_DOCUMENT_GROUP_MULTIPLE' as const,
      message: 'Передача: рівно один',
      basisGroupId: 'g',
      documentTypeIds: ['a', 'b'],
    },
  ])('passes the document types of $code across the boundary', async (failure) => {
    const services = createStubIpcServices();
    services.operations.post = async () => ({ ok: false, error: failure });
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.post.name)?.({} as never, {
      operationTypeId: 'receipt-external',
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 1_000, servedSince: null }],
    });

    expect(result).toEqual({ ok: false, error: failure });
  });

  it('rejects an unknown movement primitive at the operation-type boundary', async () => {
    const services = createStubIpcServices();
    services.operationTypes.create = vi.fn(services.operationTypes.create);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationTypesChannels.create.name)?.({} as never, {
      name: 'Переоцінка',
      primitive: 'REVALUATION',
      basisDocuments: [],
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
    });
    expect(services.operationTypes.create).not.toHaveBeenCalled();
  });

  it('rejects an operation line with a fractional quantity', async () => {
    const services = createStubIpcServices();
    services.operations.post = vi.fn(services.operations.post);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.post.name)?.({} as never, {
      operationTypeId: 'receipt-external',
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: ['document-a'],
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1.5, servedSince: null }],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(services.operations.post).not.toHaveBeenCalled();
  });

  it('rejects an operation line without servedSince', async () => {
    const services = createStubIpcServices();
    services.operations.post = vi.fn(services.operations.post);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.post.name)?.({} as never, {
      operationTypeId: 'receipt-external',
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1_000 }],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(services.operations.post).not.toHaveBeenCalled();
  });

  it('creates an operation type with the COMMISSION mechanism', async () => {
    const services = createStubIpcServices();
    services.operationTypes.create = vi.fn(services.operationTypes.create);
    const { handlers } = registerForTest(services);

    await handlers.get(operationTypesChannels.create.name)?.({} as never, {
      name: 'Введення в експлуатацію',
      primitive: 'COMMISSION',
      basisDocuments: [],
    });

    expect(services.operationTypes.create).toHaveBeenCalledWith({
      name: 'Введення в експлуатацію',
      primitive: 'COMMISSION',
      basisDocuments: [],
    });
  });

  it('rejects a repeated document type in a basis list', async () => {
    const services = createStubIpcServices();
    services.operationTypes.setBasisDocuments = vi.fn(services.operationTypes.setBasisDocuments);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationTypesChannels.setBasisDocuments.name)?.(
      {} as never,
      {
        operationTypeId: 'write-off',
        basisDocuments: [
          { documentTypeId: 'write-off-act', required: true },
          { documentTypeId: 'write-off-act', required: false },
        ],
      },
    );

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(services.operationTypes.setBasisDocuments).not.toHaveBeenCalled();
  });

  it('rejects an unknown field in an operation-type request', async () => {
    const services = createStubIpcServices();
    services.operationTypes.rename = vi.fn(services.operationTypes.rename);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationTypesChannels.rename.name)?.({} as never, {
      operationTypeId: 'write-off',
      name: 'Нова назва',
      primitive: 'INCOMING',
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(services.operationTypes.rename).not.toHaveBeenCalled();
  });

  it('delegates all inventory details and preserves typed public failures', async () => {
    const services = createStubIpcServices();
    const update = vi.fn(async () => ({
      ok: false as const,
      error: {
        code: 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS' as const,
        message: 'Активна картка з таким номенклатурним номером уже існує',
      },
    }));
    services.inventory.update = update;
    const { handlers } = registerForTest(services);
    const request = {
      nomenclatureNumber: '0000000000000000000000000000042',
      inventoryNumber: null,
      name: 'Оновлений принтер',
      unit: 'шт.',
      unitPriceMinor: 200,
      bookId: 'B-2',
      sheet: 'S-2',
      categoryId: null,
      sourceId: null,
    };

    const result = await handlers.get(inventoryChannels.update.name)?.({} as never, {
      id: 'inventory-1',
      request,
    });

    expect(update).toHaveBeenCalledWith({ id: 'inventory-1', request });
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS',
        message: 'Активна картка з таким номенклатурним номером уже існує',
      },
    });
  });

  it('preserves domain validation failures at the public boundary', async () => {
    const services = createStubIpcServices();
    services.inventory.update = async () => ({
      ok: false,
      error: {
        code: 'INVENTORY_NAME_REQUIRED',
        message: 'Найменування майна є обов’язковим',
      },
    });
    const { handlers } = registerForTest(services);

    const result = await handlers.get(inventoryChannels.update.name)?.({} as never, {
      id: 'inventory-1',
      request: {
        nomenclatureNumber: 'INV-1',
        inventoryNumber: null,
        name: '',
        unit: 'шт.',
        unitPriceMinor: 100,
        bookId: null,
        sheet: null,
        categoryId: null,
        sourceId: null,
      },
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'INVENTORY_NAME_REQUIRED',
        message: 'Найменування майна є обов’язковим',
      },
    });
  });

  it('rejects invalid inventory updates before application delegation', async () => {
    const services = createStubIpcServices();
    services.inventory.update = vi.fn(services.inventory.update);
    const { handlers } = registerForTest(services);

    const result = await handlers.get(inventoryChannels.update.name)?.({} as never, {
      id: 'inventory-1',
      request: {
        nomenclatureNumber: 'INV-1',
        inventoryNumber: null,
        name: 'Printer',
        unit: 'шт.',
        unitPriceMinor: -1,
        bookId: null,
        sheet: null,
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(services.inventory.update).not.toHaveBeenCalled();
  });

  it('rejects an untrusted inventory update sender before delegation', async () => {
    const services = createStubIpcServices();
    services.inventory.update = vi.fn(services.inventory.update);
    const { handlers } = registerForTest(services, false);

    const result = await handlers.get(inventoryChannels.update.name)?.({} as never, {
      id: 'inventory-1',
      request: {
        nomenclatureNumber: 'INV-1',
        inventoryNumber: null,
        name: 'Printer',
        unit: 'шт.',
        unitPriceMinor: 100,
        bookId: null,
        sheet: null,
      },
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'UNAUTHORIZED_IPC_SENDER' },
    });
    expect(services.inventory.update).not.toHaveBeenCalled();
  });

  it('rejects an untrusted sender before calling a query', async () => {
    const services = createStubIpcServices();
    services.inventoryQueries.search = vi.fn(services.inventoryQueries.search);
    const { handlers } = registerForTest(services, false);

    const result = await handlers.get(inventoryChannels.search.name)?.({} as never, { query: '' });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UNAUTHORIZED_IPC_SENDER',
        message: 'Запит надійшов із недозволеного контексту',
      },
    });
    expect(services.inventoryQueries.search).not.toHaveBeenCalled();
  });

  it('checks the sender and the request of the get-shares channel before reading shares', async () => {
    const services = createStubIpcServices();
    services.inventoryQueries.getShares = vi.fn(services.inventoryQueries.getShares);
    const trusted = registerForTest(services);
    const untrusted = registerForTest(services, false);
    const channel = inventoryChannels.getShares.name;

    expect(
      await untrusted.handlers.get(channel)?.({} as never, { inventoryItemIds: ['inventory-1'] }),
    ).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_IPC_SENDER' } });
    for (const request of [
      { inventoryItemIds: [] },
      { inventoryItemIds: ['a', 'a'] },
      { inventoryItemIds: ['a'], unexpectedPrivilege: true },
    ]) {
      expect(await trusted.handlers.get(channel)?.({} as never, request)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_REQUEST' },
      });
    }
    expect(services.inventoryQueries.getShares).not.toHaveBeenCalled();

    expect(
      await trusted.handlers.get(channel)?.({} as never, { inventoryItemIds: ['inventory-1'] }),
    ).toEqual({ ok: true, value: [] });
    expect(services.inventoryQueries.getShares).toHaveBeenCalledWith({
      inventoryItemIds: ['inventory-1'],
    });
  });

  it('returns serializable query values and removes application error details', async () => {
    const services = createStubIpcServices();
    services.inventoryQueries.getCard = async () => ({ ok: true, value: null });
    services.operations.deletePosted = async () => ({
      ok: false,
      error: {
        code: 'OPERATION_NOT_FOUND',
        message: 'Операцію не знайдено',
        operationId: 'secret-operation-id',
      },
    });
    const { handlers } = registerForTest(services);

    const queryResult = await handlers.get(inventoryChannels.getCard.name)?.({} as never, {
      id: 'inventory-1',
    });
    const commandResult = await handlers.get(operationsChannels.deletePosted.name)?.({} as never, {
      id: 'secret-operation-id',
    });

    expect(queryResult).toEqual({ ok: true, value: null });
    expect(commandResult).toEqual({
      ok: false,
      error: { code: 'OPERATION_NOT_FOUND', message: 'Операцію не знайдено' },
    });
  });

  it('contains thrown exceptions and emits only diagnostic metadata', async () => {
    const services = createStubIpcServices();
    services.inventoryQueries.search = async () => {
      throw new Error('inventory 007 personal-name');
    };
    const { handlers, diagnostics } = registerForTest(services);

    const result = await handlers.get(inventoryChannels.search.name)?.({} as never, { query: '' });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Не вдалося виконати запит',
      },
    });
    expect(diagnostics.error).toHaveBeenCalledWith({
      code: 'INTERNAL_ERROR',
      module: inventoryChannels.search.name,
      error: expect.any(Error),
    });
  });

  it('returns INTERNAL_ERROR even when diagnostics also fail', async () => {
    const services = createStubIpcServices();
    services.inventoryQueries.search = async () => {
      throw new Error('database failure');
    };
    const { handlers } = registerForTest(services, true, {
      diagnostics: {
        error: vi.fn(() => {
          throw new Error('read-only log directory');
        }),
      },
    });

    await expect(
      handlers.get(inventoryChannels.search.name)?.({} as never, { query: '' }),
    ).resolves.toEqual({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Не вдалося виконати запит',
      },
    });
  });

  it('diagnoses typed query failures without exposing exception details', async () => {
    const services = createStubIpcServices();
    services.home.getOverview = async () => {
      return {
        ok: false,
        error: {
          code: 'CATALOG_VALUE_OVERFLOW',
          message: 'Облікове значення перевищує безпечний діапазон',
        },
      };
    };
    const { handlers, diagnostics } = registerForTest(services);

    const result = await handlers.get(homeChannels.getOverview.name)?.({} as never, {});

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'CATALOG_VALUE_OVERFLOW',
        message: 'Облікове значення перевищує безпечний діапазон',
      },
    });
    expect(result).not.toHaveProperty('error.stack');
    expect(diagnostics.error).toHaveBeenCalledWith({
      code: 'CATALOG_VALUE_OVERFLOW',
      module: homeChannels.getOverview.name,
      error: expect.any(Error),
    });
  });

  it('diagnoses routine storage results while keeping a stable public failure', async () => {
    const services = createStubIpcServices();
    const { handlers, diagnostics } = registerForTest(services);

    const result = await handlers.get(inventoryChannels.create.name)?.({} as never, {
      nomenclatureNumber: 'INV-SECRET',
      inventoryNumber: null,
      name: 'Sensitive printer',
      unit: 'шт.',
      unitPriceMinor: 100,
      bookId: null,
      sheet: null,
      categoryId: null,
      sourceId: null,
      attachedDocumentId: null,
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'failure' },
    });
    expect(diagnostics.error).toHaveBeenCalledWith({
      code: 'STORAGE_FAILURE',
      module: inventoryChannels.create.name,
      error: expect.any(Error),
    });
  });

  it('keeps routine storage results stable when diagnostics also fail', async () => {
    const services = createStubIpcServices();
    const { handlers } = registerForTest(services, true, {
      diagnostics: {
        error: vi.fn(() => {
          throw new Error('read-only log directory');
        }),
      },
    });

    await expect(
      handlers.get(inventoryChannels.create.name)?.({} as never, {
        nomenclatureNumber: 'INV-SECRET',
        inventoryNumber: null,
        name: 'Sensitive printer',
        unit: 'шт.',
        unitPriceMinor: 100,
        bookId: null,
        sheet: null,
        categoryId: null,
        sourceId: null,
        attachedDocumentId: null,
      }),
    ).resolves.toEqual({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'failure' },
    });
  });

  it('журнал операцій відхиляє недовіреного відправника', async () => {
    const services = createStubIpcServices();
    const { handlers } = registerForTest(services, false);

    const result = await handlers.get(operationsChannels.list.name)?.({} as never, {
      state: 'ALL',
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UNAUTHORIZED_IPC_SENDER',
        message: 'Запит надійшов із недозволеного контексту',
      },
    });
  });

  it('журнал операцій відхиляє невідоме поле запиту', async () => {
    const services = createStubIpcServices();
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.list.name)?.({} as never, {
      state: 'ALL',
      query: 'щось',
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
    });
  });

  it('журнал операцій віддає сторінку', async () => {
    const services = createStubIpcServices();
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.list.name)?.({} as never, {
      state: 'ALL',
      limit: 20,
      offset: 0,
    });

    expect(result).toEqual({
      ok: true,
      value: { items: [], total: 0, limit: 20, offset: 0 },
    });
  });

  it('картка операції віддає null для невідомого ідентифікатора', async () => {
    const services = createStubIpcServices();
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.getCard.name)?.({} as never, {
      id: 'missing',
    });

    expect(result).toEqual({ ok: true, value: null });
  });

  it('доступні залишки операції відхиляють недовіреного відправника', async () => {
    const services = createStubIpcServices();
    const { handlers } = registerForTest(services, false);

    const result = await handlers.get(operationsChannels.availableBalances.name)?.({} as never, {
      inventoryItemIds: ['item-1'],
      locationId: 'location-1',
      personId: null,
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UNAUTHORIZED_IPC_SENDER',
        message: 'Запит надійшов із недозволеного контексту',
      },
    });
  });

  it('доступні залишки операції відхиляють невідоме поле запиту', async () => {
    const services = createStubIpcServices();
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.availableBalances.name)?.({} as never, {
      inventoryItemIds: ['item-1'],
      locationId: 'location-1',
      personId: null,
      extra: true,
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
    });
  });

  it('доступні залишки операції повертають масив', async () => {
    const services = createStubIpcServices();
    const { handlers } = registerForTest(services);

    const result = await handlers.get(operationsChannels.availableBalances.name)?.({} as never, {
      inventoryItemIds: ['item-1', 'item-2'],
      locationId: 'location-1',
      personId: null,
    });

    expect(result).toEqual({
      ok: true,
      value: [],
    });
  });
});

describe('Electron window trust boundary', () => {
  it('builds narrow development and encoded packaged application URLs', () => {
    expect(
      applicationUrlFrom({
        developmentServerUrl: 'http://127.0.0.1:5173/',
        rendererDirectory: '/unused',
        rendererName: 'main_window',
      }),
    ).toBe('http://127.0.0.1:5173/');
    expect(
      applicationUrlFrom({
        rendererDirectory:
          process.platform === 'win32'
            ? 'C:\\Applications\\Property Accounting\\resources\\app\\.vite\\build'
            : '/Applications/Property Accounting/resources/app/.vite/build',
        rendererName: 'main_window',
      }),
    ).toBe(
      process.platform === 'win32'
        ? 'file:///C:/Applications/Property%20Accounting/resources/app/.vite/renderer/main_window/index.html'
        : 'file:///Applications/Property%20Accounting/resources/app/.vite/renderer/main_window/index.html',
    );
    expect(() =>
      applicationUrlFrom({
        developmentServerUrl: 'file:///tmp/untrusted.html',
        rendererDirectory: '/unused',
        rendererName: 'main_window',
      }),
    ).toThrow('Development server URL must use HTTP or HTTPS');
  });

  it('accepts only credential-free loopback development URLs', () => {
    const developmentInput = {
      rendererDirectory: '/unused',
      rendererName: 'main_window',
    };

    expect(
      applicationUrlFrom({
        ...developmentInput,
        developmentServerUrl: 'http://localhost:5173/app?mode=dev',
      }),
    ).toBe('http://localhost:5173/app?mode=dev');
    expect(
      applicationUrlFrom({
        ...developmentInput,
        developmentServerUrl: 'https://127.0.0.1:5173/',
      }),
    ).toBe('https://127.0.0.1:5173/');
    expect(
      applicationUrlFrom({
        ...developmentInput,
        developmentServerUrl: 'http://[::1]:5173/',
      }),
    ).toBe('http://[::1]:5173/');

    for (const developmentServerUrl of [
      'http://attacker.example:5173/',
      'http://localhost.attacker.example:5173/',
      'http://127.0.0.1.attacker.example:5173/',
    ]) {
      expect(() => applicationUrlFrom({ ...developmentInput, developmentServerUrl })).toThrow(
        'Development server URL must use a loopback host',
      );
    }

    for (const developmentServerUrl of [
      'http://localhost@attacker.example:5173/',
      'http://attacker.example@localhost:5173/',
      'http://localhost:secret@127.0.0.1:5173/',
      'http://user:secret@[::1]:5173/',
    ]) {
      expect(() => applicationUrlFrom({ ...developmentInput, developmentServerUrl })).toThrow(
        'Development server URL must not include credentials',
      );
    }
  });

  it('rejects the same main frame after its URL changes', () => {
    const mainFrame = { url: 'file:///tmp/app/index.html' };
    const webContents = { mainFrame };
    const mainWindow = { webContents };
    const event = { sender: webContents, senderFrame: mainFrame };

    expect(
      isTrustedIpcSender({
        event: event as never,
        mainWindow: mainWindow as never,
        applicationUrl: 'file:///tmp/app/index.html',
      }),
    ).toBe(true);

    mainFrame.url = 'https://attacker.example/';

    expect(
      isTrustedIpcSender({
        event: event as never,
        mainWindow: mainWindow as never,
        applicationUrl: 'file:///tmp/app/index.html',
      }),
    ).toBe(false);
  });

  it('rejects a different sender or subframe even on the application URL', () => {
    const mainFrame = { url: 'http://127.0.0.1:5173/' };
    const webContents = { mainFrame };
    const mainWindow = { webContents };
    const applicationUrl = 'http://127.0.0.1:5173/';

    expect(
      isTrustedIpcSender({
        event: { sender: {}, senderFrame: mainFrame } as never,
        mainWindow: mainWindow as never,
        applicationUrl,
      }),
    ).toBe(false);
    expect(
      isTrustedIpcSender({
        event: {
          sender: webContents,
          senderFrame: { url: applicationUrl },
        } as never,
        mainWindow: mainWindow as never,
        applicationUrl,
      }),
    ).toBe(false);
  });

  it('blocks unexpected top-level navigation and every new window', () => {
    const navigationHandlers = new Map<
      string,
      (event: { preventDefault(): void }, url: string) => void
    >();
    let windowOpenHandler: ((details: { url: string }) => { action: string }) | undefined;
    const target = {
      webContents: {
        on: (
          eventName: string,
          handler: (event: { preventDefault(): void }, url: string) => void,
        ) => {
          navigationHandlers.set(eventName, handler);
        },
        setWindowOpenHandler: (handler: (details: { url: string }) => { action: string }) => {
          windowOpenHandler = handler;
        },
      },
    };
    configureWindowSecurity(target as never, 'http://127.0.0.1:5173/app/index.html');
    const sameDocumentEvent = { preventDefault: vi.fn() };
    const externalEvent = { preventDefault: vi.fn() };

    navigationHandlers.get('will-navigate')?.(
      sameDocumentEvent,
      'http://127.0.0.1:5173/app/index.html#inventory',
    );
    navigationHandlers.get('will-redirect')?.(externalEvent, 'http://127.0.0.1:5173/other');

    expect([...navigationHandlers.keys()].sort()).toEqual(['will-navigate', 'will-redirect']);
    expect(sameDocumentEvent.preventDefault).not.toHaveBeenCalled();
    expect(externalEvent.preventDefault).toHaveBeenCalledOnce();
    expect(windowOpenHandler?.({ url: 'https://attacker.example/' })).toEqual({ action: 'deny' });
  });

  it.each([
    'https://docxtemplater.com/docs/tag-types/',
    'https://www.linkedin.com/in/bohdan-neskorozhenyy-020575224/',
  ])('opens only the exact allowed URL outside Electron: %s', async (allowedUrl) => {
    let windowOpenHandler: ((details: { url: string }) => { action: string }) | undefined;
    const openExternal = vi.fn().mockResolvedValue(undefined);
    const target = {
      webContents: {
        on: vi.fn(),
        setWindowOpenHandler: (handler: (details: { url: string }) => { action: string }) => {
          windowOpenHandler = handler;
        },
      },
    };
    configureWindowSecurity(target as never, 'file:///app/index.html', {
      openExternal,
      reportFailure: vi.fn(),
    });

    expect(windowOpenHandler?.({ url: allowedUrl })).toEqual({
      action: 'deny',
    });
    for (const url of [
      'https://docxtemplater.com/docs/tag-types/?from=app',
      'https://docxtemplater.com/docs/',
      'https://docxtemplater.com.evil.example/docs/',
      'http://docxtemplater.com/docs/',
      'https://attacker.example/',
      'https://www.linkedin.com/in/bohdan-neskorozhenyy-020575224/?from=app',
      'https://www.linkedin.com/in/someone-else/',
      'https://www.linkedin.com.evil.example/in/bohdan-neskorozhenyy-020575224/',
    ]) {
      expect(windowOpenHandler?.({ url })).toEqual({ action: 'deny' });
    }
    await vi.waitFor(() => expect(openExternal).toHaveBeenCalledExactlyOnceWith(allowedUrl));
  });

  it('reports an external documentation open failure', async () => {
    let windowOpenHandler: ((details: { url: string }) => { action: string }) | undefined;
    const failure = new Error('No default browser');
    const reportFailure = vi.fn();
    const target = {
      webContents: {
        on: vi.fn(),
        setWindowOpenHandler: (handler: (details: { url: string }) => { action: string }) => {
          windowOpenHandler = handler;
        },
      },
    };
    configureWindowSecurity(target as never, 'file:///app/index.html', {
      openExternal: () => Promise.reject(failure),
      reportFailure,
    });

    expect(windowOpenHandler?.({ url: 'https://docxtemplater.com/docs/tag-types/' })).toEqual({
      action: 'deny',
    });
    await vi.waitFor(() => expect(reportFailure).toHaveBeenCalledExactlyOnceWith(failure));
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
      const nomenclatureNumber = 'INV-SECRET-007';
      const inventoryName = 'Sensitive Printer';
      const responsiblePerson = 'Secret Person';
      const documentNumber = 'DOC-SECRET-42';
      const note = 'confidential note';

      logger.error({
        code: 'INTERNAL_ERROR',
        module: inventoryChannels.search.name,
        error: new Error(
          `${nomenclatureNumber} ${inventoryName} ${responsiblePerson} ${documentNumber} quantity=87654321 price=987654321 ${note}`,
        ),
      });

      const record = readFileSync(path.join(directory, 'accounting.log'), 'utf8');
      expect(JSON.parse(record)).toMatchObject({
        timestamp: '2026-08-13T09:00:00.000Z',
        severity: 'ERROR',
        code: 'INTERNAL_ERROR',
        module: inventoryChannels.search.name,
      });
      expect(JSON.parse(record).stack).toEqual([expect.stringMatching(/^tests:\d+:\d+$/)]);
      expect(record).not.toContain('ipc-handlers.test.ts');
      expect(record).not.toContain(nomenclatureNumber);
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

  it('keeps only one sanitized application frame', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'accounting-log-'));
    try {
      const logger = createDiagnosticsLogger({ directory });
      const error = new Error('hidden');
      error.stack = [
        'Error: hidden',
        '    at secureHandler (/app/src/main/INV-SECRET-777 Sensitive Printer.ts:151:20)',
        '    at inventory INV-SECRET-777 named Sensitive Printer',
        '    at responsible Secret Person document DOC-42 quantity=87654321 price=987654321 note=confidential',
      ].join('\n');

      logger.error({
        code: 'INTERNAL_ERROR',
        module: inventoryChannels.search.name,
        error,
      });

      const record = readFileSync(path.join(directory, 'accounting.log'), 'utf8');
      expect(JSON.parse(record).stack).toEqual(['main:151:20']);
      expect(record).not.toContain('INV-SECRET-777');
      expect(record).not.toContain('Sensitive Printer');
      expect(record).not.toContain('Secret Person');
      expect(record).not.toContain('DOC-42');
      expect(record).not.toContain('87654321');
      expect(record).not.toContain('987654321');
      expect(record).not.toContain('confidential');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('contains filesystem failures as best-effort diagnostics', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'accounting-log-'));
    const fileInsteadOfDirectory = path.join(directory, 'not-a-directory');
    try {
      writeFileSync(fileInsteadOfDirectory, 'occupied');
      const logger = createDiagnosticsLogger({ directory: fileInsteadOfDirectory });

      expect(() =>
        logger.error({
          code: 'INTERNAL_ERROR',
          module: inventoryChannels.search.name,
          error: new Error('hidden'),
        }),
      ).not.toThrow();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('rotates at five megabytes and retains three log files total', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'accounting-log-'));
    try {
      writeFileSync(path.join(directory, 'accounting.log'), Buffer.alloc(5 * 1024 * 1024 - 1));
      writeFileSync(path.join(directory, 'accounting.log.1'), 'previous-one');
      writeFileSync(path.join(directory, 'accounting.log.2'), 'previous-two');
      const logger = createDiagnosticsLogger({ directory });

      logger.error({
        code: 'INTERNAL_ERROR',
        module: dataChannels.rebuildBalances.name,
        error: new Error('hidden'),
      });

      expect(readFileSync(path.join(directory, 'accounting.log.1')).byteLength).toBe(
        5 * 1024 * 1024 - 1,
      );
      expect(readFileSync(path.join(directory, 'accounting.log.2'), 'utf8')).toBe('previous-one');
      expect(() => readFileSync(path.join(directory, 'accounting.log.3'))).toThrow();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('IPC composition', () => {
  it('removes every registered channel during disposal', () => {
    const removedChannels: string[] = [];

    removeRegisteredHandlers({
      removeHandler: (channel) => removedChannels.push(channel),
    });

    expect(removedChannels.sort()).toEqual([...accountingChannelNames()].sort());
  });

  it('wires real SQLite adapters into application capabilities', async () => {
    const database = openDatabase(':memory:');
    seedConfiguration(database.sqlite);
    try {
      await expect(
        searchInventory(createInventory(database.sqlite), { query: '' }),
      ).resolves.toEqual({
        items: [],
        total: 0,
        limit: 50,
        offset: 0,
      });
      const operationTypeModule = createOperationTypesModule({
        sqlite: database.sqlite,
        transactions: new SqliteTransactionRunner(database.sqlite),
        system: {
          createId: randomUUID,
          now: () => new Date().toISOString(),
          today: () => '2026-08-13',
        },
      });
      const operationTypes = await operationTypeModule.queries.list({ includeInactive: false });
      expect(operationTypes).toMatchObject({ ok: true });
      if (!operationTypes.ok) {
        throw new Error('Operation types could not be listed');
      }
      expect(operationTypes.value).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'opening',
            primitive: 'INCOMING',
            basisDocuments: [],
          }),
          expect.objectContaining({
            id: 'receipt-external',
            primitive: 'INCOMING',
            basisDocuments: [
              expect.objectContaining({ documentTypeId: 'expense-invoice', required: true }),
              expect.objectContaining({ documentTypeId: 'transfer-act', required: false }),
            ],
          }),
        ]),
      );
      await expect(
        operationTypeModule.commands.setBasisDocuments({
          operationTypeId: 'receipt-external',
          basisDocuments: [],
        }),
      ).resolves.toMatchObject({
        ok: true,
        value: { id: 'receipt-external', basisDocuments: [] },
      });
      await expect(
        operationTypeModule.commands.rename({
          operationTypeId: 'write-off',
          name: 'Акт списання майна',
        }),
      ).resolves.toMatchObject({
        ok: true,
        value: { id: 'write-off', name: 'Акт списання майна' },
      });
      const documentTypeModule = createDocumentTypesModule({
        sqlite: database.sqlite,
        transactions: new SqliteTransactionRunner(database.sqlite),
        system: {
          createId: randomUUID,
          now: () => new Date().toISOString(),
          today: () => '2026-08-13',
        },
      });
      await expect(
        documentTypeModule.commands.rename({
          documentTypeId: 'write-off-act',
          name: 'Акт про списання майна',
        }),
      ).resolves.toMatchObject({
        ok: true,
        value: { id: 'write-off-act', name: 'Акт про списання майна' },
      });
      await expect(
        documentTypeModule.queries.listStatuses({
          documentTypeId: 'request',
          includeInactive: true,
        }),
      ).resolves.toMatchObject({ ok: true });
      await expect(
        createOperationsModule({
          sqlite: database.sqlite,
          transactions: new SqliteTransactionRunner(database.sqlite),
          system: {
            createId: randomUUID,
            now: () => new Date().toISOString(),
            today: () => '2026-10-09',
          },
        }).commands.rebuildBalances(),
      ).resolves.toEqual({
        ok: true,
        value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
      });
    } finally {
      database.close();
    }
  });
});

describe('data channels', () => {
  it('returns a cancelled outcome when the user closes the save dialog', async () => {
    const { handlers } = registerForTest(servicesWithData({ createBackup: vi.fn() }), true, {
      chooseBackupDestination: vi.fn(async () => null),
    });

    const result = await handlers.get(dataChannels.createBackup.name)?.({} as IpcMainInvokeEvent, {
      suggestedDirectory: null,
    });

    expect(result).toEqual({ ok: true, value: { status: 'CANCELLED' } });
  });

  it('returns the receipt when the user picks a destination', async () => {
    const receipt = {
      path: '/home/копія.pabak',
      byteLength: 4200,
      createdAt: '2026-09-07T09:00:00.000Z',
      schemaStamp: 2,
    };
    const createBackup = vi.fn(async () => ({ ok: true as const, value: receipt }));
    const { handlers } = registerForTest(servicesWithData({ createBackup }), true, {
      chooseBackupDestination: vi.fn(async () => '/home/копія.pabak'),
    });

    const result = await handlers.get(dataChannels.createBackup.name)?.({} as IpcMainInvokeEvent, {
      suggestedDirectory: null,
    });

    expect(result).toEqual({ ok: true, value: { status: 'CREATED', ...receipt } });
    expect(createBackup).toHaveBeenCalledWith({ destinationPath: '/home/копія.pabak' });
  });

  it('rejects a payload on every input-less data channel', async () => {
    const { handlers } = registerForTest(servicesWithData({}));
    const channels = [
      dataChannels.getLocation.name,
      dataChannels.revealDatabase.name,
      dataChannels.checkIntegrity.name,
      dataChannels.getUserRecordPresence.name,
      dataChannels.relaunch.name,
    ];

    for (const channel of channels) {
      const result = await handlers.get(channel)?.({} as IpcMainInvokeEvent, {
        unexpected: true,
      });

      expect(result).toEqual({
        ok: false,
        error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
      });
    }
  });

  it('rejects an invalid createDatabase payload', async () => {
    const { handlers } = registerForTest(servicesWithData({}));

    const result = await handlers.get(dataChannels.createDatabase.name)?.(
      {} as IpcMainInvokeEvent,
      {
        createBackup: 'yes',
      },
    );

    expect(result).toEqual({
      ok: false,
      error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
    });
  });

  it('rejects an untrusted sender on every data channel', async () => {
    const { handlers } = registerForTest(servicesWithData({}), false);

    const result = await handlers.get(dataChannels.checkIntegrity.name)?.(
      {} as IpcMainInvokeEvent,
      undefined,
    );

    expect(result).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_IPC_SENDER' } });
  });

  it('reports a cancelled restore dialog as a successful cancellation', async () => {
    const { handlers } = registerForTest(createStubIpcServices(), true, {
      chooseBackupSource: async () => null,
    });

    await expect(
      handlers.get(dataChannels.restoreBackup.name)?.({} as never, {
        createBackup: false,
        suggestedDirectory: null,
      }),
    ).resolves.toEqual({ ok: true, value: { status: 'CANCELLED' } });
  });

  it('restores the chosen container and returns the emergency copy', async () => {
    const replaceWorkingDatabase = vi.fn(async () => ({
      ok: true as const,
      value: { emergencyCopy: { path: '/data/аварійна.pabak', structure: 'VERIFIED' as const } },
    }));
    const { handlers } = registerForTest(servicesWithData({ replaceWorkingDatabase }), true, {
      chooseBackupSource: async () => '/home/копія.pabak',
    });

    await expect(
      handlers.get(dataChannels.restoreBackup.name)?.({} as never, {
        createBackup: false,
        suggestedDirectory: null,
      }),
    ).resolves.toEqual({
      ok: true,
      value: {
        status: 'REPLACED',
        emergencyCopy: { path: '/data/аварійна.pabak', structure: 'VERIFIED' },
      },
    });
    expect(replaceWorkingDatabase).toHaveBeenCalledWith({
      source: {
        kind: 'BACKUP_CONTAINER',
        containerPath: '/home/копія.pabak',
        emergencyCopyDestinationPath: null,
      },
    });
  });

  it('creates an empty database without a dialog when no backup is requested', async () => {
    const replaceWorkingDatabase = vi.fn(async () => ({
      ok: true as const,
      value: { emergencyCopy: null },
    }));
    const chooseBackupDestination = vi.fn(async () => '/home/копія.pabak');
    const relaunchApplication = vi.fn();
    const { handlers } = registerForTest(servicesWithData({ replaceWorkingDatabase }), true, {
      chooseBackupDestination,
      relaunchApplication,
    });

    await expect(
      handlers.get(dataChannels.createDatabase.name)?.({} as never, {
        createBackup: false,
        suggestedDirectory: null,
      }),
    ).resolves.toEqual({ ok: true, value: { status: 'REPLACED', emergencyCopy: null } });
    expect(chooseBackupDestination).not.toHaveBeenCalled();
    expect(replaceWorkingDatabase).toHaveBeenCalledWith({
      source: { kind: 'EMPTY_DATABASE', emergencyCopyDestinationPath: null },
    });

    await expect(
      handlers.get(dataChannels.relaunch.name)?.({} as never, undefined),
    ).resolves.toEqual({ ok: true, value: null });
    expect(relaunchApplication).toHaveBeenCalledOnce();
  });

  it('returns a cancelled outcome and never touches the database when the save dialog is closed', async () => {
    const replaceWorkingDatabase = vi.fn();
    const { handlers } = registerForTest(servicesWithData({ replaceWorkingDatabase }), true, {
      chooseBackupDestination: vi.fn(async () => null),
    });

    await expect(
      handlers.get(dataChannels.createDatabase.name)?.({} as never, {
        createBackup: true,
        suggestedDirectory: null,
      }),
    ).resolves.toEqual({ ok: true, value: { status: 'CANCELLED' } });
    expect(replaceWorkingDatabase).not.toHaveBeenCalled();
  });

  it('creates a backup at the chosen destination before starting a fresh database', async () => {
    const replaceWorkingDatabase = vi.fn(async () => ({
      ok: true as const,
      value: { emergencyCopy: { path: '/home/копія.pabak', structure: 'VERIFIED' as const } },
    }));
    const { handlers } = registerForTest(servicesWithData({ replaceWorkingDatabase }), true, {
      chooseBackupDestination: vi.fn(async () => '/home/копія.pabak'),
    });

    await expect(
      handlers.get(dataChannels.createDatabase.name)?.({} as never, {
        createBackup: true,
        suggestedDirectory: null,
      }),
    ).resolves.toEqual({
      ok: true,
      value: {
        status: 'REPLACED',
        emergencyCopy: { path: '/home/копія.pabak', structure: 'VERIFIED' },
      },
    });
    expect(replaceWorkingDatabase).toHaveBeenCalledWith({
      source: { kind: 'EMPTY_DATABASE', emergencyCopyDestinationPath: '/home/копія.pabak' },
    });
  });
});

describe('inventory export channel', () => {
  it('hands the filters, the scope and the save dialog to the export and returns its result', async () => {
    const execute = vi.fn(async (input: Parameters<InventoryModule['export']['execute']>[0]) => {
      await input.chooseDestination('Перелік майна.xlsx');
      return {
        ok: true as const,
        value: {
          status: 'CREATED' as const,
          filePath: '/home/documents/перелік.xlsx',
          rowCount: 3,
        },
      };
    });
    const chooseExportDestination = vi.fn(async () => '/home/documents/перелік.xlsx');
    const { handlers } = registerForTest(servicesWithInventoryExport({ execute }), true, {
      chooseExportDestination,
    });

    const result = await handlers.get(inventoryChannels.exportList.name)?.(
      {} as IpcMainInvokeEvent,
      {
        query: '',
        locationId: 'location-1',
        holderScope: 'TOTAL',
      },
    );

    expect(execute).toHaveBeenCalledWith({
      filters: { query: '', locationId: 'location-1' },
      holderScope: 'TOTAL',
      chooseDestination: chooseExportDestination,
    });
    expect(chooseExportDestination).toHaveBeenCalledWith('Перелік майна.xlsx');
    expect(result).toEqual({
      ok: true,
      value: { status: 'CREATED', filePath: '/home/documents/перелік.xlsx', rowCount: 3 },
    });
  });

  it('passes the date and filters of an as-of export to its use case and remembers the file', async () => {
    const execute = vi.fn(
      async (input: { chooseDestination: (name: string) => Promise<string | null> }) => {
        await input.chooseDestination('Залишки на 10.03.2026.xlsx');
        return {
          ok: true as const,
          value: { status: 'CREATED' as const, filePath: '/home/залишки.xlsx', rowCount: 2 },
        };
      },
    );
    const chooseExportDestination = vi.fn(async () => '/home/залишки.xlsx');
    const rememberExportedFile = vi.fn();
    const { handlers } = registerForTest(
      { ...createStubIpcServices(), inventoryAsOfExport: { execute } },
      true,
      { chooseExportDestination, rememberExportedFile },
    );

    const result = await handlers.get(inventoryChannels.exportAsOf.name)?.(
      {} as IpcMainInvokeEvent,
      { query: '', personId: 'person-1', asOf: '2026-03-10', holderScope: 'HOLDER' },
    );

    expect(execute).toHaveBeenCalledWith({
      asOf: '2026-03-10',
      filters: { query: '', personId: 'person-1' },
      holderScope: 'HOLDER',
      chooseDestination: chooseExportDestination,
    });
    expect(chooseExportDestination).toHaveBeenCalledWith('Залишки на 10.03.2026.xlsx');
    expect(rememberExportedFile).toHaveBeenCalledWith('/home/залишки.xlsx');
    expect(result).toEqual({
      ok: true,
      value: { status: 'CREATED', filePath: '/home/залишки.xlsx', rowCount: 2 },
    });
  });

  it('passes the period and filters of a turnover export to its use case and remembers the file', async () => {
    const execute = vi.fn(
      async (input: { chooseDestination: (name: string) => Promise<string | null> }) => {
        await input.chooseDestination('turnover.xlsx');
        return {
          ok: true as const,
          value: { status: 'CREATED' as const, filePath: '/home/turnover.xlsx', rowCount: 2 },
        };
      },
    );
    const chooseExportDestination = vi.fn(async () => '/home/turnover.xlsx');
    const rememberExportedFile = vi.fn();
    const { handlers } = registerForTest(
      { ...createStubIpcServices(), inventoryTurnoverExport: { execute } },
      true,
      { chooseExportDestination, rememberExportedFile },
    );

    const result = await handlers.get(inventoryChannels.exportTurnover.name)?.(
      {} as IpcMainInvokeEvent,
      { query: '', personId: 'person-1', from: '2026-03-01', to: '2026-03-31' },
    );

    expect(execute).toHaveBeenCalledWith({
      request: { query: '', personId: 'person-1', from: '2026-03-01', to: '2026-03-31' },
      chooseDestination: chooseExportDestination,
    });
    expect(chooseExportDestination).toHaveBeenCalledWith('turnover.xlsx');
    expect(rememberExportedFile).toHaveBeenCalledWith('/home/turnover.xlsx');
    expect(result).toEqual({
      ok: true,
      value: { status: 'CREATED', filePath: '/home/turnover.xlsx', rowCount: 2 },
    });
  });

  it('surfaces the refusals of the export as the channel result', async () => {
    const { handlers } = registerForTest(
      servicesWithInventoryExport({
        execute: async () => ({
          ok: false,
          error: { code: 'EXPORT_EMPTY_SELECTION', message: 'порожньо' },
        }),
      }),
    );

    const result = await handlers.get(inventoryChannels.exportList.name)?.(
      {} as IpcMainInvokeEvent,
      {
        query: '',
        holderScope: 'HOLDER',
      },
    );

    expect(result).toEqual({
      ok: false,
      error: { code: 'EXPORT_EMPTY_SELECTION', message: 'порожньо' },
    });
  });

  it('returns a cancelled outcome without remembering a file', async () => {
    const rememberExportedFile = vi.fn();
    const { handlers } = registerForTest(
      servicesWithInventoryExport({
        execute: async () => ({ ok: true, value: { status: 'CANCELLED' } }),
      }),
      true,
      { rememberExportedFile },
    );

    const result = await handlers.get(inventoryChannels.exportList.name)?.(
      {} as IpcMainInvokeEvent,
      {
        query: '',
        holderScope: 'HOLDER',
      },
    );

    expect(result).toEqual({ ok: true, value: { status: 'CANCELLED' } });
    expect(rememberExportedFile).not.toHaveBeenCalled();
  });

  it('remembers a written export so its notification button may open it', async () => {
    const rememberExportedFile = vi.fn();
    const { handlers } = registerForTest(
      servicesWithInventoryExport({
        execute: async () => ({
          ok: true,
          value: { status: 'CREATED', filePath: '/home/перелік.xlsx', rowCount: 3 },
        }),
      }),
      true,
      { rememberExportedFile },
    );

    await handlers.get(inventoryChannels.exportList.name)?.({} as IpcMainInvokeEvent, {
      query: '',
      holderScope: 'HOLDER',
    });

    expect(rememberExportedFile).toHaveBeenCalledWith('/home/перелік.xlsx');
  });

  it('does not remember a path the write failed at', async () => {
    const rememberExportedFile = vi.fn();
    const { handlers } = registerForTest(
      servicesWithInventoryExport({
        execute: async () => ({
          ok: false,
          error: { code: 'EXPORT_WRITE_FAILURE', message: 'тека недоступна' },
        }),
      }),
      true,
      { rememberExportedFile },
    );

    await handlers.get(inventoryChannels.exportList.name)?.({} as IpcMainInvokeEvent, {
      query: '',
      holderScope: 'HOLDER',
    });

    expect(rememberExportedFile).not.toHaveBeenCalled();
  });

  it('reports the folder fallback as a successful outcome of its own', async () => {
    const { handlers } = registerForTest(createStubIpcServices(), true, {
      openExportedFile: async () => ({ status: 'REVEALED' }),
    });

    const result = await handlers.get(inventoryChannels.openExport.name)?.(
      {} as IpcMainInvokeEvent,
      {
        filePath: '/home/перелік.xlsx',
      },
    );

    expect(result).toEqual({ ok: true, value: { status: 'REVEALED' } });
  });

  it('turns a refused path into a typed failure, not a thrown exception', async () => {
    const { handlers } = registerForTest(createStubIpcServices(), true, {
      openExportedFile: async () => ({
        status: 'REFUSED',
        message: 'Цей файл не експортовано в цьому сеансі',
      }),
    });

    const result = await handlers.get(inventoryChannels.openExport.name)?.(
      {} as IpcMainInvokeEvent,
      {
        filePath: '/etc/passwd',
      },
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'EXPORT_OPEN_FAILURE',
        message: 'Цей файл не експортовано в цьому сеансі',
      },
    });
  });
});

describe('inventory document link IPC', () => {
  it.each([
    [inventoryChannels.attachDocument.name, 'attach'],
    [inventoryChannels.detachDocument.name, 'detach'],
  ] as const)(
    '%s validates input and sender before forwarding the exact pair',
    async (channel, action) => {
      const services = createStubIpcServices();
      const change = vi.spyOn(services.inventoryDocuments, action);
      const trusted = registerForTest(services);
      const untrusted = registerForTest(services, false);
      const request = { inventoryItemId: 'item-a', documentId: 'doc-a' };
      expect(await untrusted.handlers.get(channel)?.({} as never, request)).toMatchObject({
        ok: false,
        error: { code: 'UNAUTHORIZED_IPC_SENDER' },
      });
      for (const invalid of [
        {},
        { ...request, documentId: '' },
        { ...request, inventoryItemId: null },
        { ...request, extra: true },
      ]) {
        expect(await trusted.handlers.get(channel)?.({} as never, invalid)).toMatchObject({
          ok: false,
          error: { code: 'INVALID_REQUEST' },
        });
      }
      expect(change).not.toHaveBeenCalled();
      expect(await trusted.handlers.get(channel)?.({} as never, request)).toEqual({
        ok: true,
        value: undefined,
      });
      expect(change).toHaveBeenCalledExactlyOnceWith(request);
    },
  );
});

describe('document unlink IPC', () => {
  it('validates input and sender before forwarding the exact pair', async () => {
    const services = createStubIpcServices();
    const unlink = vi.spyOn(services.documents, 'unlink');
    const trusted = registerForTest(services);
    const untrusted = registerForTest(services, false);
    const channel = documentsChannels.unlink.name;
    const request = { sourceDocumentId: 'doc-a', targetDocumentId: 'doc-b' };
    expect(await untrusted.handlers.get(channel)?.({} as never, request)).toMatchObject({
      ok: false,
      error: { code: 'UNAUTHORIZED_IPC_SENDER' },
    });
    for (const invalid of [
      {},
      { ...request, targetDocumentId: '' },
      { ...request, sourceDocumentId: null },
      { ...request, extra: true },
    ]) {
      expect(await trusted.handlers.get(channel)?.({} as never, invalid)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_REQUEST' },
      });
    }
    expect(unlink).not.toHaveBeenCalled();
    expect(await trusted.handlers.get(channel)?.({} as never, request)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(unlink).toHaveBeenCalledExactlyOnceWith(request);
  });
});

describe('person attribute deletion IPC', () => {
  it('validates input and sender before forwarding the attribute id', async () => {
    const trusted = registerResponsiblePeopleForTest();
    const untrusted = registerResponsiblePeopleForTest(false);
    const remove = trusted.module.commands.attributes.delete;
    const channel = responsiblePeopleChannels.deleteAttribute.name;
    const request = { id: 'attr-a' };
    expect(await untrusted.handlers.get(channel)?.({} as never, request)).toMatchObject({
      ok: false,
      error: { code: 'UNAUTHORIZED_IPC_SENDER' },
    });
    for (const invalid of [{}, { id: '' }, { id: null }, { ...request, extra: true }]) {
      expect(await trusted.handlers.get(channel)?.({} as never, invalid)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_REQUEST' },
      });
    }
    expect(remove).not.toHaveBeenCalled();
    expect(await trusted.handlers.get(channel)?.({} as never, request)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(remove).toHaveBeenCalledExactlyOnceWith('attr-a');
  });

  it('особи джерела операції відхиляють недовіреного відправника', async () => {
    const { handlers } = registerForTest(createStubIpcServices(), false);

    const result = await handlers.get(operationsChannels.sourcePeople.name)?.({} as never, {
      locationId: 'location-1',
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'UNAUTHORIZED_IPC_SENDER',
        message: 'Запит надійшов із недозволеного контексту',
      },
    });
  });

  it('особи джерела операції відхиляють невідоме поле та порожній ідентифікатор', async () => {
    const services = createStubIpcServices();
    const sourcePeople = vi.spyOn(services.operationQueries, 'sourcePeople');
    const { handlers } = registerForTest(services);

    for (const request of [{ locationId: 'location-1', extra: true }, { locationId: '' }, {}]) {
      expect(
        await handlers.get(operationsChannels.sourcePeople.name)?.({} as never, request),
      ).toEqual({
        ok: false,
        error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
      });
    }
    expect(sourcePeople).not.toHaveBeenCalled();
  });

  it('особи джерела операції повертають масив ідентифікаторів', async () => {
    const services = createStubIpcServices();
    vi.spyOn(services.operationQueries, 'sourcePeople').mockResolvedValue({
      ok: true,
      value: ['p-1'],
    });
    const { handlers } = registerForTest(services);

    expect(
      await handlers.get(operationsChannels.sourcePeople.name)?.({} as never, {
        locationId: 'location-1',
      }),
    ).toEqual({ ok: true, value: ['p-1'] });
  });
});

// IPC must reject malformed share keys before dispatching a business operation.
it.each(['2026-02-30', '123e4567-e89b-12d3-a456-426614174000', undefined])(
  'refuses invalid servedSince %j at IPC',
  (servedSince) => {
    expect(
      operationPostRequestSchema.safeParse({
        operationTypeId: 'outgoing',
        state: 'POSTED',
        operationDate: '2026-10-07',
        note: null,
        basisDocumentIds: [],
        source: { locationId: 'warehouse', personId: null },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince }],
      }).success,
    ).toBe(false);
  },
);
it('accepts an explicit null servedSince at IPC', () => {
  expect(
    operationPostRequestSchema.safeParse({
      operationTypeId: 'incoming',
      state: 'POSTED',
      operationDate: '2026-10-07',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
    }).success,
  ).toBe(true);
});

it('validates and sender-checks each independent home read', async () => {
  const database = openDatabase(':memory:');
  try {
    for (const trusted of [true, false]) {
      const handlers = new Map<string, IpcHandler>();
      registerHomeIpc(
        createHandle({
          registrar: { handle: (channel, handler) => handlers.set(channel, handler) },
          isTrustedSender: () => trusted,
          diagnostics: { error: vi.fn() },
        }),
        createHomeModule({ sqlite: database.sqlite, ...unusedExportCapabilities }),
      );
      for (const suffix of [
        'get-overview',
        'get-reminders',
        'get-recent-operations',
        'get-balance-health',
      ]) {
        const handler = handlers.get(`accounting:home:${suffix}`);
        expect(handler).toBeTypeOf('function');
        if (!handler) throw new Error('Missing home handler');
        const invalid = await handler({} as never, { extra: true });
        expect(invalid).toMatchObject({ ok: false });
        const result = await handler({} as never, {});
        expect(result).toMatchObject({ ok: trusted });
        expect(JSON.parse(JSON.stringify(result))).toEqual(result);
      }
      const relationshipHandler = handlers.get(homeChannels.getRelationships.name);
      expect(relationshipHandler).toBeTypeOf('function');
      if (!relationshipHandler) throw new Error('Missing home relationship handler');
      expect(
        await relationshipHandler({} as never, {
          primaryDimension: 'SOURCE',
          secondaryDimension: 'PERSON',
        }),
      ).toMatchObject({ ok: trusted });
      expect(
        await relationshipHandler({} as never, {
          primaryDimension: 'SOURCE',
          secondaryDimension: 'SOURCE',
        }),
      ).toMatchObject({ ok: false });
      expect(
        await relationshipHandler({} as never, {
          primaryDimension: 'SOURCE',
          secondaryDimension: 'PERSON',
          extra: true,
        }),
      ).toMatchObject({ ok: false });
    }
  } finally {
    database.close();
  }
});

describe('inventory deletion IPC', () => {
  it.each([
    ['accounting:inventory:usage', 'inventoryUsage', { links: [] }],
    ['accounting:inventory:delete', 'inventoryDeletion', undefined],
  ] as const)(
    '%s validates strict identity and sender before delegation',
    async (channel, namespace, value) => {
      const services = createStubIpcServices();
      const call =
        namespace === 'inventoryUsage'
          ? vi.spyOn(services.inventoryUsage, 'usage')
          : vi.spyOn(services.inventoryDeletion, 'delete');
      const trusted = registerForTest(services);
      const untrusted = registerForTest(services, false);
      const request = { id: 'inventory-1' };
      expect(await untrusted.handlers.get(channel)?.({} as never, request)).toMatchObject({
        ok: false,
        error: { code: 'UNAUTHORIZED_IPC_SENDER' },
      });
      for (const invalid of [{}, { id: '' }, { id: null }, { ...request, extra: true }]) {
        expect(await trusted.handlers.get(channel)?.({} as never, invalid)).toMatchObject({
          ok: false,
          error: { code: 'INVALID_REQUEST' },
        });
      }
      expect(call).not.toHaveBeenCalled();
      expect(await trusted.handlers.get(channel)?.({} as never, request)).toEqual({
        ok: true,
        value,
      });
      expect(call).toHaveBeenCalledExactlyOnceWith(request);
    },
  );

  it('preserves every in-use link and draft count from the delete command', async () => {
    const services = createStubIpcServices();
    services.inventoryDeletion.delete = async () => ({
      ok: false,
      error: {
        code: 'INVENTORY_ITEM_IN_USE',
        message: 'Картка майна використовується, тому її не можна видалити.',
        inventoryItemId: 'inventory-1',
        links: [
          { code: 'OPERATION', count: 3, draftCount: 1 },
          { code: 'DOCUMENT', count: 2 },
          { code: 'BALANCE', count: 1 },
        ],
      },
    });
    const { handlers } = registerForTest(services);
    expect(
      await handlers.get('accounting:inventory:delete')?.({} as never, { id: 'inventory-1' }),
    ).toEqual({
      ok: false,
      error: {
        code: 'INVENTORY_ITEM_IN_USE',
        message: 'Картка майна використовується, тому її не можна видалити.',
        inventoryItemId: 'inventory-1',
        links: [
          { code: 'OPERATION', count: 3, draftCount: 1 },
          { code: 'DOCUMENT', count: 2 },
          { code: 'BALANCE', count: 1 },
        ],
      },
    });
  });
});
