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
    link: (request) => call(ipcChannels.documentLink, request),
  });

  const references: AccountingApi['references'] = Object.freeze({
    list: (request) => call(ipcChannels.referenceList, request),
    create: (request) => call(ipcChannels.referenceCreate, request),
    update: (request) => call(ipcChannels.referenceUpdate, request),
    deactivate: (request) => call(ipcChannels.referenceDeactivate, request),
    listDocumentTypeStatuses: (request) =>
      call(ipcChannels.referenceListDocumentTypeStatuses, request),
    setDocumentTypeStatusOrder: (request) =>
      call(ipcChannels.referenceSetDocumentTypeStatusOrder, request),
    setDocumentTypeStatusFinality: (request) =>
      call(ipcChannels.referenceSetDocumentTypeStatusFinality, request),
  });

  const data: AccountingApi['data'] = Object.freeze({
    rebuildBalances: (): ReturnType<AccountingApi['data']['rebuildBalances']> =>
      call(ipcChannels.dataRebuildBalances),
  });

  return Object.freeze({
    inventory,
    operations,
    operationTypes,
    documents,
    references,
    data,
  });
}
