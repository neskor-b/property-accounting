export const ipcChannels = Object.freeze({
  inventorySearch: 'accounting:inventory:search',
  inventoryGetCard: 'accounting:inventory:get-card',
  inventoryCreate: 'accounting:inventory:create',
  inventoryUpdate: 'accounting:inventory:update',
  inventoryArchive: 'accounting:inventory:archive',
  operationPost: 'accounting:operations:post',
  operationUpdate: 'accounting:operations:update',
  operationDeleteDraft: 'accounting:operations:delete-draft',
  operationDeletePosted: 'accounting:operations:delete-posted',
  operationSetBasisDocument: 'accounting:operations:set-basis-document',
  operationTypeList: 'accounting:operation-types:list',
  operationTypeCreate: 'accounting:operation-types:create',
  operationTypeRename: 'accounting:operation-types:rename',
  operationTypeSetBasisDocumentRequired:
    'accounting:operation-types:set-basis-document-required',
  operationTypeDeactivate: 'accounting:operation-types:deactivate',
  documentList: 'accounting:documents:list',
  documentGetCard: 'accounting:documents:get-card',
  documentCreate: 'accounting:documents:create',
  documentUpdate: 'accounting:documents:update',
  documentSetStatus: 'accounting:documents:set-status',
  documentLink: 'accounting:documents:link',
  referenceList: 'accounting:references:list',
  referenceCreate: 'accounting:references:create',
  referenceUpdate: 'accounting:references:update',
  referenceDeactivate: 'accounting:references:deactivate',
  referenceListDocumentTypeStatuses:
    'accounting:references:list-document-type-statuses',
  referenceSetDocumentTypeStatusOrder:
    'accounting:references:set-document-type-status-order',
  referenceSetDocumentTypeStatusFinality:
    'accounting:references:set-document-type-status-finality',
  dataRebuildBalances: 'accounting:data:rebuild-balances',
} as const);

export type IpcChannel = (typeof ipcChannels)[keyof typeof ipcChannels];
