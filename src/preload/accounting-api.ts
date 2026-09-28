import type { AccountingApi } from '../shared/contracts';
import { ipcChannels, type IpcChannel } from '../shared/ipc/channels';

export type InvokeIpc = (
  channel: IpcChannel,
  request?: unknown,
) => Promise<unknown>;

export function createAccountingApi(invoke: InvokeIpc): AccountingApi {
  const call = <Value>(channel: IpcChannel, request?: unknown): Promise<Value> =>
    invoke(channel, request) as Promise<Value>;

  const inventory: AccountingApi['inventory'] = Object.freeze({
    search: (request) => call(ipcChannels.inventorySearch, request),
    getCard: (id) => call(ipcChannels.inventoryGetCard, { id }),
    create: (request) => call(ipcChannels.inventoryCreate, request),
    update: (id, request) =>
      call(ipcChannels.inventoryUpdate, { id, request }),
    archive: (id) => call(ipcChannels.inventoryArchive, { id }),
    exportList: (request) => call(ipcChannels.inventoryExportList, request),
    openExport: (request) => call(ipcChannels.inventoryOpenExport, request),
  });

  const operationCapabilities = {
    post: (request) => call(ipcChannels.operationPost, request),
    update: (id, request) =>
      call(ipcChannels.operationUpdate, { id, request }),
    deleteDraft: (id) => call(ipcChannels.operationDeleteDraft, { id }),
    deletePosted: (id) =>
      call(ipcChannels.operationDeletePosted, { id }),
    setBasisDocument: (operationId, documentId) =>
      call(ipcChannels.operationSetBasisDocument, { operationId, documentId }),
    setTags: (request) => call(ipcChannels.operationSetTags, request),
    list: (request) => call(ipcChannels.operationList, request),
    getCard: (id) => call(ipcChannels.operationGetCard, { id }),
    availableBalances: (request) => call(ipcChannels.operationAvailableBalances, request),
  } satisfies AccountingApi['operations'];
  const operations: AccountingApi['operations'] = Object.freeze(
    operationCapabilities,
  );

  const operationTypes: AccountingApi['operationTypes'] = Object.freeze({
    list: (includeInactive) =>
      call(ipcChannels.operationTypeList, { includeInactive }),
    create: (request) => call(ipcChannels.operationTypeCreate, request),
    rename: (operationTypeId, name) =>
      call(ipcChannels.operationTypeRename, { operationTypeId, name }),
    setBasisDocumentRequired: (operationTypeId, required) =>
      call(ipcChannels.operationTypeSetBasisDocumentRequired, {
        operationTypeId,
        required,
      }),
    setAllowedDocumentTypes: (request) =>
      call(ipcChannels.operationTypeSetAllowedDocumentTypes, request),
    deactivate: (operationTypeId) =>
      call(ipcChannels.operationTypeDeactivate, { operationTypeId }),
  });

  const documents: AccountingApi['documents'] = Object.freeze({
    list: (request) => call(ipcChannels.documentList, request),
    getCard: (id) => call(ipcChannels.documentGetCard, { id }),
    create: (request) => call(ipcChannels.documentCreate, request),
    update: (id, request) => call(ipcChannels.documentUpdate, { id, request }),
    setStatus: (id, statusId) =>
      call(ipcChannels.documentSetStatus, { id, statusId }),
    setSigned: (request) => call(ipcChannels.documentSetSigned, request),
    delete: (request) => call(ipcChannels.documentDelete, request),
    setTags: (request) => call(ipcChannels.documentSetTags, request),
    link: (request) => call(ipcChannels.documentLink, request),
  });

  const documentTypes: AccountingApi['documentTypes'] = Object.freeze({
    list: (includeInactive) =>
      call(ipcChannels.documentTypeList, { includeInactive }),
    create: (request) => call(ipcChannels.documentTypeCreate, request),
    rename: (request) => call(ipcChannels.documentTypeRename, request),
    setRequiredFields: (request) =>
      call(ipcChannels.documentTypeSetRequiredFields, request),
    setCausesMovement: (request) =>
      call(ipcChannels.documentTypeSetCausesMovement, request),
    listStatuses: (request) =>
      call(ipcChannels.documentTypeListStatuses, request),
    setStatusRoute: (request) =>
      call(ipcChannels.documentTypeSetStatusRoute, request),
    setStatusFinality: (request) =>
      call(ipcChannels.documentTypeSetStatusFinality, request),
    deactivate: (request) => call(ipcChannels.documentTypeDeactivate, request),
  });

  const references: AccountingApi['references'] = Object.freeze({
    list: (request) => call(ipcChannels.referenceList, request),
    create: (request) => call(ipcChannels.referenceCreate, request),
    update: (request) => call(ipcChannels.referenceUpdate, request),
    deactivate: (request) => call(ipcChannels.referenceDeactivate, request),
  });

  const data: AccountingApi['data'] = Object.freeze({
    rebuildBalances: (): ReturnType<AccountingApi['data']['rebuildBalances']> =>
      call(ipcChannels.dataRebuildBalances),
    getLocation: (): ReturnType<AccountingApi['data']['getLocation']> =>
      call(ipcChannels.dataGetLocation),
    revealDatabase: (): ReturnType<AccountingApi['data']['revealDatabase']> =>
      call(ipcChannels.dataRevealDatabase),
    createBackup: (): ReturnType<AccountingApi['data']['createBackup']> =>
      call(ipcChannels.dataCreateBackup),
    checkIntegrity: (): ReturnType<AccountingApi['data']['checkIntegrity']> =>
      call(ipcChannels.dataCheckIntegrity),
    restoreBackup: (): ReturnType<AccountingApi['data']['restoreBackup']> =>
      call(ipcChannels.dataRestoreBackup),
    createDatabase: (createBackup): ReturnType<AccountingApi['data']['createDatabase']> =>
      call(ipcChannels.dataCreateDatabase, { createBackup }),
    relaunch: (): ReturnType<AccountingApi['data']['relaunch']> =>
      call(ipcChannels.dataRelaunch),
  });
  const home: AccountingApi['home'] = Object.freeze({
    getDashboard: () => call<ReturnType<AccountingApi['home']['getDashboard']> extends Promise<infer Value> ? Value : never>(ipcChannels.homeGetDashboard),
  });

  return Object.freeze({
    inventory,
    operations,
    operationTypes,
    documents,
    documentTypes,
    references,
    data,
    home,
  });
}
