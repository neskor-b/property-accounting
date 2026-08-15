import type { IpcMainInvokeEvent } from 'electron';
import { z, type ZodType } from 'zod';
import { CatalogQueryError } from '../application/ports/catalog-repositories';
import type { ManageDocuments } from '../application/use-cases/documents/manage-documents';
import type { ManageDocumentTypes } from '../application/use-cases/documents/manage-document-types';
import type { ManageInventory } from '../application/use-cases/inventory/manage-inventory';
import type { PostOperation } from '../application/use-cases/operations/post-operation';
import type { ManageOperationTypes } from '../application/use-cases/operations/manage-operation-types';
import type { RebuildBalances } from '../application/use-cases/operations/rebuild-balances';
import type { ManageReferences } from '../application/use-cases/references/manage-references';
import type { Result as DomainResult } from '../domain/result';
import type { PublicError, Result } from '../shared/contracts';
import { ipcChannels, type IpcChannel } from '../shared/ipc/channels';
import {
  documentCreateRequestSchema,
  documentLinkRequestSchema,
  documentSearchRequestSchema,
  documentSignedRequestSchema,
  documentStatusRequestSchema,
  documentTypeCausesMovementRequestSchema,
  documentTypeCreateRequestSchema,
  documentTypeDeactivateRequestSchema,
  documentTypeListRequestSchema,
  documentTypeRenameRequestSchema,
  documentTypeRequiredFieldsRequestSchema,
  documentTypeStatusFinalityRequestSchema,
  documentTypeStatusRouteRequestSchema,
  documentTypeStatusesRequestSchema,
  documentUpdateRequestSchema,
  identifierRequestSchema,
  inventoryCreateRequestSchema,
  inventorySearchRequestSchema,
  inventoryUpdateRequestSchema,
  operationBasisDocumentRequestSchema,
  operationPostRequestSchema,
  operationTypeAllowedDocumentTypesRequestSchema,
  operationTypeBasisDocumentRequestSchema,
  operationTypeCreateRequestSchema,
  operationTypeDeactivateRequestSchema,
  operationTypeListRequestSchema,
  operationTypeRenameRequestSchema,
  operationUpdateRequestSchema,
  referenceCreateRequestSchema,
  referenceDeactivateRequestSchema,
  referenceListRequestSchema,
  referenceUpdateRequestSchema,
  type ReferenceKind,
} from '../shared/schemas';

type ApplicationFailure = {
  readonly code: PublicError['code'];
  readonly message: string;
};

type ApplicationResult<Value> = DomainResult<Value, ApplicationFailure>;

export type IpcServices = {
  inventory: Pick<
    ManageInventory,
    'search' | 'getCard' | 'create' | 'update' | 'archive'
  >;
  operations: Pick<
    PostOperation,
    'execute' | 'update' | 'deleteDraft' | 'deletePosted' | 'setBasisDocument'
  >;
  operationTypes: Pick<
    ManageOperationTypes,
    | 'list'
    | 'create'
    | 'rename'
    | 'setBasisDocumentRequired'
    | 'setAllowedDocumentTypes'
    | 'deactivate'
  >;
  documents: Pick<
    ManageDocuments,
    'list' | 'getCard' | 'create' | 'update' | 'setStatus' | 'setSigned' | 'linkDocuments'
  >;
  documentTypes: Pick<
    ManageDocumentTypes,
    | 'list'
    | 'create'
    | 'rename'
    | 'setRequirements'
    | 'setCausesMovement'
    | 'listStatuses'
    | 'replaceStatusRoute'
    | 'setStatusFinality'
    | 'deactivate'
  >;
  references: Pick<
    ManageReferences,
    | 'listLocations'
    | 'listResponsiblePeople'
    | 'listStatuses'
    | 'createLocation'
    | 'createResponsiblePerson'
    | 'createStatus'
    | 'updateLocation'
    | 'updateResponsiblePerson'
    | 'updateStatus'
    | 'deactivateLocation'
    | 'deactivateResponsiblePerson'
    | 'deactivateStatus'
  >;
  data: Pick<RebuildBalances, 'execute'>;
};

export type IpcHandler = (
  event: IpcMainInvokeEvent,
  request: unknown,
) => Promise<Result<unknown>>;

type IpcRegistrar = {
  handle(channel: string, handler: IpcHandler): void;
};

type Diagnostics = {
  error(input: {
    readonly code: PublicError['code'];
    readonly module: IpcChannel;
    readonly error: unknown;
  }): void;
};

export type RegisterIpcHandlersInput = {
  readonly registrar: IpcRegistrar;
  readonly services: IpcServices;
  readonly isTrustedSender: (event: IpcMainInvokeEvent) => boolean;
  readonly diagnostics: Diagnostics;
};

const invalidRequest: PublicError = {
  code: 'INVALID_REQUEST',
  message: 'Некоректні дані запиту',
};

const unauthorizedSender: PublicError = {
  code: 'UNAUTHORIZED_IPC_SENDER',
  message: 'Запит надійшов із недозволеного контексту',
};

const internalError: PublicError = {
  code: 'INTERNAL_ERROR',
  message: 'Не вдалося виконати запит',
};

function success<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function failure(error: PublicError): Result<never> {
  return { ok: false, error };
}

function recordUnexpectedFailure(
  diagnostics: Diagnostics,
  diagnostic: Parameters<Diagnostics['error']>[0],
): void {
  try {
    diagnostics.error(diagnostic);
  } catch {
    // Diagnostics are best-effort and must never replace the stable IPC result.
  }
}

function publicResult<Value>(input: {
  readonly result: ApplicationResult<Value>;
  readonly diagnostics: Diagnostics;
  readonly channel: IpcChannel;
}): Result<Value> {
  if (input.result.ok) {
    return success(input.result.value);
  }
  if (input.result.error.code === 'STORAGE_FAILURE') {
    recordUnexpectedFailure(input.diagnostics, {
      code: input.result.error.code,
      module: input.channel,
      error: new Error(input.result.error.code),
    });
  }
  return failure({
    code: input.result.error.code,
    message: input.result.error.message,
  });
}

function secureHandler<Request, Value>(input: {
  readonly channel: IpcChannel;
  readonly schema: ZodType<Request>;
  readonly isTrustedSender: RegisterIpcHandlersInput['isTrustedSender'];
  readonly diagnostics: Diagnostics;
  readonly invoke: (request: Request) => Promise<Value>;
  readonly mapValue?: (value: Value) => Result<unknown>;
}): IpcHandler {
  return async (event, rawRequest) => {
    if (!input.isTrustedSender(event)) {
      return failure(unauthorizedSender);
    }
    const request = input.schema.safeParse(rawRequest);
    if (!request.success) {
      return failure(invalidRequest);
    }
    try {
      const value = await input.invoke(request.data);
      return input.mapValue ? input.mapValue(value) : success(value);
    } catch (error) {
      if (error instanceof CatalogQueryError) {
        recordUnexpectedFailure(input.diagnostics, {
          code: error.code,
          module: input.channel,
          error,
        });
        return failure({ code: error.code, message: error.message });
      }
      recordUnexpectedFailure(input.diagnostics, {
        code: internalError.code,
        module: input.channel,
        error,
      });
      return failure(internalError);
    }
  };
}

function register<Request, Value>(
  input: RegisterIpcHandlersInput,
  definition: {
    readonly channel: IpcChannel;
    readonly schema: ZodType<Request>;
    readonly invoke: (request: Request) => Promise<Value>;
    readonly mapValue?: (value: Value) => Result<unknown>;
  },
): void {
  input.registrar.handle(
    definition.channel,
    secureHandler({
      ...definition,
      isTrustedSender: input.isTrustedSender,
      diagnostics: input.diagnostics,
    }),
  );
}

function listReferences(
  references: IpcServices['references'],
  kind: ReferenceKind,
  includeInactive: boolean,
) {
  switch (kind) {
    case 'LOCATION':
      return references.listLocations(includeInactive);
    case 'RESPONSIBLE_PERSON':
      return references.listResponsiblePeople(includeInactive);
    case 'STATUS':
      return references.listStatuses(includeInactive);
  }
}

function createReference(
  input: {
    readonly references: IpcServices['references'];
    readonly kind: ReferenceKind;
    readonly name: string;
  },
) {
  switch (input.kind) {
    case 'LOCATION':
      return input.references.createLocation(input.name);
    case 'RESPONSIBLE_PERSON':
      return input.references.createResponsiblePerson(input.name);
    case 'STATUS':
      return input.references.createStatus(input.name);
  }
}

function updateReference(
  input: {
    readonly references: IpcServices['references'];
    readonly kind: ReferenceKind;
    readonly id: string;
    readonly name: string;
  },
) {
  switch (input.kind) {
    case 'LOCATION':
      return input.references.updateLocation(input.id, input.name);
    case 'RESPONSIBLE_PERSON':
      return input.references.updateResponsiblePerson(input.id, input.name);
    case 'STATUS':
      return input.references.updateStatus(input.id, input.name);
  }
}

function deactivateReference(
  input: {
    readonly references: IpcServices['references'];
    readonly kind: ReferenceKind;
    readonly id: string;
  },
) {
  switch (input.kind) {
    case 'LOCATION':
      return input.references.deactivateLocation(input.id);
    case 'RESPONSIBLE_PERSON':
      return input.references.deactivateResponsiblePerson(input.id);
    case 'STATUS':
      return input.references.deactivateStatus(input.id);
  }
}

export function registerHandlers(input: RegisterIpcHandlersInput): void {
  const {
    inventory,
    operations,
    operationTypes,
    documents,
    documentTypes,
    references,
    data,
  } = input.services;
  const command = (channel: IpcChannel) =>
    <Value>(value: ApplicationResult<Value>) =>
      publicResult({ result: value, diagnostics: input.diagnostics, channel });

  register(input, { channel: ipcChannels.inventorySearch, schema: inventorySearchRequestSchema, invoke: (request) => inventory.search(request) });
  register(input, { channel: ipcChannels.inventoryGetCard, schema: identifierRequestSchema, invoke: ({ id }) => inventory.getCard(id) });
  register(input, { channel: ipcChannels.inventoryCreate, schema: inventoryCreateRequestSchema, invoke: (request) => inventory.create(request), mapValue: command(ipcChannels.inventoryCreate) });
  register(input, { channel: ipcChannels.inventoryUpdate, schema: inventoryUpdateRequestSchema, invoke: ({ id, request }) => inventory.update(id, request), mapValue: command(ipcChannels.inventoryUpdate) });
  register(input, { channel: ipcChannels.inventoryArchive, schema: identifierRequestSchema, invoke: ({ id }) => inventory.archive(id), mapValue: command(ipcChannels.inventoryArchive) });

  register(input, { channel: ipcChannels.operationPost, schema: operationPostRequestSchema, invoke: (request) => operations.execute(request), mapValue: command(ipcChannels.operationPost) });
  register(input, { channel: ipcChannels.operationUpdate, schema: operationUpdateRequestSchema, invoke: ({ id, request }) => operations.update(id, request), mapValue: command(ipcChannels.operationUpdate) });
  register(input, { channel: ipcChannels.operationDeleteDraft, schema: identifierRequestSchema, invoke: ({ id }) => operations.deleteDraft(id), mapValue: command(ipcChannels.operationDeleteDraft) });
  register(input, { channel: ipcChannels.operationDeletePosted, schema: identifierRequestSchema, invoke: ({ id }) => operations.deletePosted(id), mapValue: command(ipcChannels.operationDeletePosted) });
  register(input, { channel: ipcChannels.operationSetBasisDocument, schema: operationBasisDocumentRequestSchema, invoke: ({ operationId, documentId }) => operations.setBasisDocument(operationId, documentId), mapValue: command(ipcChannels.operationSetBasisDocument) });
  register(input, { channel: ipcChannels.operationTypeList, schema: operationTypeListRequestSchema, invoke: ({ includeInactive }) => Promise.resolve(operationTypes.list(includeInactive ?? false)), mapValue: command(ipcChannels.operationTypeList) });
  register(input, { channel: ipcChannels.operationTypeCreate, schema: operationTypeCreateRequestSchema, invoke: (request) => Promise.resolve(operationTypes.create(request)), mapValue: command(ipcChannels.operationTypeCreate) });
  register(input, { channel: ipcChannels.operationTypeRename, schema: operationTypeRenameRequestSchema, invoke: ({ operationTypeId, name }) => Promise.resolve(operationTypes.rename(operationTypeId, name)), mapValue: command(ipcChannels.operationTypeRename) });
  register(input, { channel: ipcChannels.operationTypeSetBasisDocumentRequired, schema: operationTypeBasisDocumentRequestSchema, invoke: ({ operationTypeId, required }) => Promise.resolve(operationTypes.setBasisDocumentRequired(operationTypeId, required)), mapValue: command(ipcChannels.operationTypeSetBasisDocumentRequired) });
  register(input, { channel: ipcChannels.operationTypeDeactivate, schema: operationTypeDeactivateRequestSchema, invoke: ({ operationTypeId }) => Promise.resolve(operationTypes.deactivate(operationTypeId)), mapValue: command(ipcChannels.operationTypeDeactivate) });
  register(input, { channel: ipcChannels.operationTypeSetAllowedDocumentTypes, schema: operationTypeAllowedDocumentTypesRequestSchema, invoke: ({ operationTypeId, documentTypeIds }) => Promise.resolve(operationTypes.setAllowedDocumentTypes(operationTypeId, documentTypeIds)), mapValue: command(ipcChannels.operationTypeSetAllowedDocumentTypes) });

  register(input, { channel: ipcChannels.documentList, schema: documentSearchRequestSchema, invoke: (request) => documents.list(request) });
  register(input, { channel: ipcChannels.documentGetCard, schema: identifierRequestSchema, invoke: ({ id }) => documents.getCard(id) });
  register(input, { channel: ipcChannels.documentCreate, schema: documentCreateRequestSchema, invoke: (request) => documents.create(request), mapValue: command(ipcChannels.documentCreate) });
  register(input, { channel: ipcChannels.documentUpdate, schema: documentUpdateRequestSchema, invoke: ({ id, request }) => documents.update(id, request), mapValue: command(ipcChannels.documentUpdate) });
  register(input, { channel: ipcChannels.documentSetStatus, schema: documentStatusRequestSchema, invoke: ({ id, statusId }) => documents.setStatus(id, statusId), mapValue: command(ipcChannels.documentSetStatus) });
  register(input, { channel: ipcChannels.documentSetSigned, schema: documentSignedRequestSchema, invoke: ({ id, isSigned }) => documents.setSigned(id, isSigned), mapValue: command(ipcChannels.documentSetSigned) });
  register(input, { channel: ipcChannels.documentLink, schema: documentLinkRequestSchema, invoke: (request) => documents.linkDocuments(request), mapValue: command(ipcChannels.documentLink) });

  register(input, { channel: ipcChannels.documentTypeList, schema: documentTypeListRequestSchema, invoke: ({ includeInactive }) => Promise.resolve(documentTypes.list(includeInactive ?? false)), mapValue: command(ipcChannels.documentTypeList) });
  register(input, { channel: ipcChannels.documentTypeCreate, schema: documentTypeCreateRequestSchema, invoke: (request) => Promise.resolve(documentTypes.create(request)), mapValue: command(ipcChannels.documentTypeCreate) });
  register(input, { channel: ipcChannels.documentTypeRename, schema: documentTypeRenameRequestSchema, invoke: ({ documentTypeId, name }) => Promise.resolve(documentTypes.rename(documentTypeId, name)), mapValue: command(ipcChannels.documentTypeRename) });
  register(input, { channel: ipcChannels.documentTypeSetRequiredFields, schema: documentTypeRequiredFieldsRequestSchema, invoke: ({ documentTypeId, requirements }) => Promise.resolve(documentTypes.setRequirements(documentTypeId, requirements)), mapValue: command(ipcChannels.documentTypeSetRequiredFields) });
  register(input, { channel: ipcChannels.documentTypeSetCausesMovement, schema: documentTypeCausesMovementRequestSchema, invoke: ({ documentTypeId, causesMovement }) => Promise.resolve(documentTypes.setCausesMovement(documentTypeId, causesMovement)), mapValue: command(ipcChannels.documentTypeSetCausesMovement) });
  register(input, { channel: ipcChannels.documentTypeListStatuses, schema: documentTypeStatusesRequestSchema, invoke: ({ documentTypeId, includeInactive }) => Promise.resolve(documentTypes.listStatuses(documentTypeId, includeInactive ?? false)), mapValue: command(ipcChannels.documentTypeListStatuses) });
  register(input, { channel: ipcChannels.documentTypeSetStatusRoute, schema: documentTypeStatusRouteRequestSchema, invoke: ({ documentTypeId, statusIds }) => Promise.resolve(documentTypes.replaceStatusRoute(documentTypeId, statusIds)), mapValue: command(ipcChannels.documentTypeSetStatusRoute) });
  register(input, { channel: ipcChannels.documentTypeSetStatusFinality, schema: documentTypeStatusFinalityRequestSchema, invoke: (request) => Promise.resolve(documentTypes.setStatusFinality(request)), mapValue: command(ipcChannels.documentTypeSetStatusFinality) });
  register(input, { channel: ipcChannels.documentTypeDeactivate, schema: documentTypeDeactivateRequestSchema, invoke: ({ documentTypeId }) => Promise.resolve(documentTypes.deactivate(documentTypeId)), mapValue: command(ipcChannels.documentTypeDeactivate) });

  register(input, { channel: ipcChannels.referenceList, schema: referenceListRequestSchema, invoke: ({ kind, includeInactive }) => listReferences(references, kind, includeInactive ?? false) });
  register(input, { channel: ipcChannels.referenceCreate, schema: referenceCreateRequestSchema, invoke: ({ kind, name }) => createReference({ references, kind, name }), mapValue: command(ipcChannels.referenceCreate) });
  register(input, { channel: ipcChannels.referenceUpdate, schema: referenceUpdateRequestSchema, invoke: ({ kind, id, name }) => updateReference({ references, kind, id, name }), mapValue: command(ipcChannels.referenceUpdate) });
  register(input, { channel: ipcChannels.referenceDeactivate, schema: referenceDeactivateRequestSchema, invoke: ({ kind, id }) => deactivateReference({ references, kind, id }), mapValue: command(ipcChannels.referenceDeactivate) });

  register(input, { channel: ipcChannels.dataRebuildBalances, schema: z.undefined(), invoke: () => data.execute(), mapValue: command(ipcChannels.dataRebuildBalances) });
}
