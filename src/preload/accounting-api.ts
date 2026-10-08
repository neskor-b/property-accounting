import type { LegacyAccountingApi } from '../shared/contracts';
import type { ChannelName, ChannelRegistry, RegistryApi } from '../shared/ipc/channel';
import { ipcChannels, type IpcChannel } from '../shared/ipc/channels';
import { accountingChannels, type AccountingApi } from '../shared/ipc/registry';

/** Sends one request over an accounting channel and resolves with main's public `Result`. */
export type InvokeIpc = (channel: ChannelName, request?: unknown) => Promise<unknown>;

function createLegacyAccountingApi(invoke: InvokeIpc): LegacyAccountingApi {
  const call = <Value>(channel: IpcChannel, request?: unknown): Promise<Value> =>
    invoke(channel, request) as Promise<Value>;

  const inventory: LegacyAccountingApi['inventory'] = Object.freeze({
    attachDocument: (request) => call(ipcChannels.inventoryAttachDocument, request),
    detachDocument: (request) => call(ipcChannels.inventoryDetachDocument, request),
    search: (request) => call(ipcChannels.inventorySearch, request),
    getCard: (id) => call(ipcChannels.inventoryGetCard, { id }),
    create: (request) => call(ipcChannels.inventoryCreate, request),
    update: (id, request) => call(ipcChannels.inventoryUpdate, { id, request }),
    archive: (id) => call(ipcChannels.inventoryArchive, { id }),
    exportList: (request) => call(ipcChannels.inventoryExportList, request),
    openExport: (request) => call(ipcChannels.inventoryOpenExport, request),
  });

  const operationCapabilities = {
    post: (request) => call(ipcChannels.operationPost, request),
    update: (id, request) => call(ipcChannels.operationUpdate, { id, request }),
    deleteDraft: (id) => call(ipcChannels.operationDeleteDraft, { id }),
    deletePosted: (id) => call(ipcChannels.operationDeletePosted, { id }),
    setBasisDocument: (operationId, documentId) =>
      call(ipcChannels.operationSetBasisDocument, { operationId, documentId }),
    setTags: (request) => call(ipcChannels.operationSetTags, request),
    list: (request) => call(ipcChannels.operationList, request),
    getCard: (id) => call(ipcChannels.operationGetCard, { id }),
    availableBalances: (request) => call(ipcChannels.operationAvailableBalances, request),
    sourcePeople: (request) => call(ipcChannels.operationSourcePeople, request),
  } satisfies LegacyAccountingApi['operations'];
  const operations: LegacyAccountingApi['operations'] = Object.freeze(operationCapabilities);

  const operationTypes: LegacyAccountingApi['operationTypes'] = Object.freeze({
    list: (includeInactive) => call(ipcChannels.operationTypeList, { includeInactive }),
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
    deactivate: (operationTypeId) => call(ipcChannels.operationTypeDeactivate, { operationTypeId }),
  });

  const documents: LegacyAccountingApi['documents'] = Object.freeze({
    list: (request) => call(ipcChannels.documentList, request),
    getCard: (id) => call(ipcChannels.documentGetCard, { id }),
    create: (request) => call(ipcChannels.documentCreate, request),
    update: (id, request) => call(ipcChannels.documentUpdate, { id, request }),
    setStatus: (id, statusId) => call(ipcChannels.documentSetStatus, { id, statusId }),
    setSigned: (request) => call(ipcChannels.documentSetSigned, request),
    delete: (request) => call(ipcChannels.documentDelete, request),
    setTags: (request) => call(ipcChannels.documentSetTags, request),
    link: (request) => call(ipcChannels.documentLink, request),
    unlink: (request) => call(ipcChannels.documentUnlink, request),
  });

  const documentTypes: LegacyAccountingApi['documentTypes'] = Object.freeze({
    list: (includeInactive) => call(ipcChannels.documentTypeList, { includeInactive }),
    create: (request) => call(ipcChannels.documentTypeCreate, request),
    rename: (request) => call(ipcChannels.documentTypeRename, request),
    setRequiredFields: (request) => call(ipcChannels.documentTypeSetRequiredFields, request),
    setCausesMovement: (request) => call(ipcChannels.documentTypeSetCausesMovement, request),
    listStatuses: (request) => call(ipcChannels.documentTypeListStatuses, request),
    setStatusRoute: (request) => call(ipcChannels.documentTypeSetStatusRoute, request),
    setStatusFinality: (request) => call(ipcChannels.documentTypeSetStatusFinality, request),
    deactivate: (request) => call(ipcChannels.documentTypeDeactivate, request),
  });

  const references: LegacyAccountingApi['references'] = Object.freeze({
    list: (request) => call(ipcChannels.referenceList, request),
    create: (request) => call(ipcChannels.referenceCreate, request),
    update: (request) => call(ipcChannels.referenceUpdate, request),
    deactivate: (request) => call(ipcChannels.referenceDeactivate, request),
  });

  const data: LegacyAccountingApi['data'] = Object.freeze({
    rebuildBalances: (): ReturnType<LegacyAccountingApi['data']['rebuildBalances']> =>
      call(ipcChannels.dataRebuildBalances),
    getLocation: (): ReturnType<LegacyAccountingApi['data']['getLocation']> =>
      call(ipcChannels.dataGetLocation),
    revealDatabase: (): ReturnType<LegacyAccountingApi['data']['revealDatabase']> =>
      call(ipcChannels.dataRevealDatabase),
    createBackup: (): ReturnType<LegacyAccountingApi['data']['createBackup']> =>
      call(ipcChannels.dataCreateBackup),
    checkIntegrity: (): ReturnType<LegacyAccountingApi['data']['checkIntegrity']> =>
      call(ipcChannels.dataCheckIntegrity),
    restoreBackup: (): ReturnType<LegacyAccountingApi['data']['restoreBackup']> =>
      call(ipcChannels.dataRestoreBackup),
    createDatabase: (createBackup): ReturnType<LegacyAccountingApi['data']['createDatabase']> =>
      call(ipcChannels.dataCreateDatabase, { createBackup }),
    relaunch: (): ReturnType<LegacyAccountingApi['data']['relaunch']> => call(ipcChannels.dataRelaunch),
  });
  const home: LegacyAccountingApi['home'] = Object.freeze({
    getDashboard: () =>
      call<
        ReturnType<LegacyAccountingApi['home']['getDashboard']> extends Promise<infer Value>
          ? Value
          : never
      >(ipcChannels.homeGetDashboard),
  });

  const documentTemplateCapabilities = {
    list: () => call(ipcChannels.documentTemplateList, {}),
    get: (id) => call(ipcChannels.documentTemplateGet, { id }),
    import: () => call(ipcChannels.documentTemplateImport, {}),
    rename: (id, name) => call(ipcChannels.documentTemplateRename, { id, name }),
    delete: (id) => call(ipcChannels.documentTemplateDelete, { id }),
    openOriginal: (id) => call(ipcChannels.documentTemplateOpenOriginal, { id }),
    setFieldKind: (request) => call(ipcChannels.documentTemplateSetFieldKind, request),
    setFieldCase: (request) => call(ipcChannels.documentTemplateSetFieldCase, request),
    inflect: (items) => call(ipcChannels.documentTemplateInflect, { items }),
    createRole: (request) => call(ipcChannels.documentTemplateCreateRole, request),
    renameRole: (request) => call(ipcChannels.documentTemplateRenameRole, request),
    deleteRole: (request) => call(ipcChannels.documentTemplateDeleteRole, request),
  } satisfies LegacyAccountingApi['documentTemplates'];
  const documentTemplates: LegacyAccountingApi['documentTemplates'] = Object.freeze(
    documentTemplateCapabilities,
  );
  const responsiblePeopleCapabilities = {
    listAttributes: () => call(ipcChannels.responsiblePersonAttributeList, {}),
    createAttribute: (name) => call(ipcChannels.responsiblePersonAttributeCreate, { name }),
    renameAttribute: (request) => call(ipcChannels.responsiblePersonAttributeRename, request),
    setAttributeShownInTable: (request) =>
      call(ipcChannels.responsiblePersonAttributeSetShownInTable, request),
    activateAttribute: (id) => call(ipcChannels.responsiblePersonAttributeActivate, { id }),
    deactivateAttribute: (id) => call(ipcChannels.responsiblePersonAttributeDeactivate, { id }),
    deleteAttribute: (id) => call(ipcChannels.responsiblePersonAttributeDelete, { id }),
    list: (request) => call(ipcChannels.responsiblePersonList, request),
    create: (request) => call(ipcChannels.responsiblePersonCreate, request),
    update: (request) => call(ipcChannels.responsiblePersonUpdate, request),
  } satisfies LegacyAccountingApi['responsiblePeople'];
  const responsiblePeople: LegacyAccountingApi['responsiblePeople'] = Object.freeze(
    responsiblePeopleCapabilities,
  );
  const locations: LegacyAccountingApi['locations'] = Object.freeze({
    update: (request) => call(ipcChannels.locationUpdate, request),
  });
  const generatedDocuments: LegacyAccountingApi['generatedDocuments'] = Object.freeze({
    generate: (request) => call(ipcChannels.generatedDocumentGenerate, request),
    list: (request) => call(ipcChannels.generatedDocumentList, request),
    getValues: (id) => call(ipcChannels.generatedDocumentGetValues, { id }),
    rename: (id, title) => call(ipcChannels.generatedDocumentRename, { id, title }),
    link: (id, documentId) => call(ipcChannels.generatedDocumentLink, { id, documentId }),
    unlink: (id) => call(ipcChannels.generatedDocumentUnlink, { id }),
    delete: (id) => call(ipcChannels.generatedDocumentDelete, { id }),
    open: (id) => call(ipcChannels.generatedDocumentOpen, { id }),
    saveAs: (id) => call(ipcChannels.generatedDocumentSaveAs, { id }),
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
    documentTemplates,
    generatedDocuments,
    responsiblePeople,
    locations,
  });
}

function generateNamespaces<Registry extends ChannelRegistry>(
  invoke: InvokeIpc,
  channels: Registry,
): RegistryApi<Registry> {
  const namespaces = Object.entries(channels).map(([namespace, definitions]) => [
    namespace,
    Object.freeze(
      Object.fromEntries(
        Object.entries(definitions).map(([method, definition]) => [
          method,
          (request?: unknown) => invoke(definition.name, request),
        ]),
      ),
    ),
  ]);
  // Object.entries loses the per-key method types the registry carries; main validates every response shape it sends.
  return Object.fromEntries(namespaces) as RegistryApi<Registry>;
}

/**
 * Builds the frozen renderer API: the legacy namespaces plus one generated namespace per entry of
 * `accountingChannels`. Tests pass their own registry as `channels`.
 */
export function createAccountingApi(invoke: InvokeIpc): AccountingApi;
export function createAccountingApi<Registry extends ChannelRegistry>(
  invoke: InvokeIpc,
  channels: Registry,
): LegacyAccountingApi & RegistryApi<Registry>;
export function createAccountingApi(
  invoke: InvokeIpc,
  channels: ChannelRegistry = accountingChannels,
): LegacyAccountingApi {
  return Object.freeze({
    ...createLegacyAccountingApi(invoke),
    ...generateNamespaces(invoke, channels),
  });
}
