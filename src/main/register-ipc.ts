import type { ManageInventoryDocuments } from '../application/use-cases/documents/manage-inventory-documents';
import type { IpcMainInvokeEvent } from 'electron';
import { z, type ZodType } from 'zod';
import { CatalogQueryError } from '../application/ports/catalog-repositories';
import type { ManageDocuments } from '../application/use-cases/documents/manage-documents';
import type { ManageDocumentTypes } from '../application/use-cases/documents/manage-document-types';
import type { ManageInventory } from '../application/use-cases/inventory/manage-inventory';
import type { PostOperation } from '../application/use-cases/operations/post-operation';
import type { ManageOperationTypes } from '../application/use-cases/operations/manage-operation-types';
import type { RebuildBalances } from '../application/use-cases/operations/rebuild-balances';
import type { ViewOperations } from '../application/use-cases/operations/view-operations';
import type { ViewHome } from '../application/use-cases/home/view-home';
import type { ManageReferences } from '../application/use-cases/references/manage-references';
import type { ManageRecordTags } from '../application/use-cases/tags/manage-record-tags';
import type { CreateBackup } from '../application/use-cases/data/create-backup';
import type { CheckDataIntegrity } from '../application/use-cases/data/check-data-integrity';
import type { ReplaceWorkingDatabase } from '../application/use-cases/data/replace-working-database';
import type { ExportInventoryList } from '../application/use-cases/export/export-inventory-list';
import type { OpenExportedFileOutcome } from './exported-files';
import type { ManageLocations } from '../application/use-cases/locations/manage-locations';
import type { ManageResponsiblePeople } from '../application/use-cases/responsible-people/manage-responsible-people';
import type { ManageResponsiblePersonAttributes } from '../application/use-cases/responsible-people/manage-responsible-person-attributes';
import type { InflectTemplateValues } from '../application/use-cases/document-templates/inflect-template-values';
import type { ManageDocumentTemplates } from '../application/use-cases/document-templates/manage-document-templates';
import type { ManageTemplateRoles } from '../application/use-cases/document-templates/manage-template-roles';
import type { GenerateDocument } from '../application/use-cases/document-templates/generate-document';
import type { ManageGeneratedDocuments } from '../application/use-cases/document-templates/manage-generated-documents';
import { registerDocumentTemplateIpc } from './register-document-template-ipc';
import { registerLocationsIpc } from './register-locations-ipc';
import { registerResponsiblePeopleIpc } from './register-responsible-people-ipc';
import type { Result as DomainResult } from '../domain/result';
import type {
  BackupOutcomeDto,
  DatabaseLocationDto,
  DatabaseReplacementOutcomeDto,
  InventoryExportOpenOutcomeDto,
  InventoryExportOutcomeDto,
} from '../shared/contracts';
import type { PublicError, Result } from '../shared/ipc/result';
import type { ChannelName } from '../shared/ipc/channel';
import { ipcChannels, type IpcChannel } from '../shared/ipc/channels';
import {
  dataCreateDatabaseRequestSchema,
  documentCreateRequestSchema,
  documentLinkRequestSchema,
  documentSearchRequestSchema,
  documentSignedRequestSchema,
  documentDeleteRequestSchema,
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
  inventoryDocumentLinkRequestSchema,
  inventoryExportListRequestSchema,
  inventoryOpenExportRequestSchema,
  inventorySearchRequestSchema,
  inventoryUpdateRequestSchema,
  operationAvailableBalancesRequestSchema,
  operationSourcePeopleRequestSchema,
  operationBasisDocumentRequestSchema,
  operationJournalRequestSchema,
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
  recordTagsRequestSchema,
} from '../shared/schemas';

type ApplicationFailure = PublicError;

/** What a main-process handler returns before `publicResult` turns it into the public shape. */
export type ApplicationResult<Value> = DomainResult<Value, ApplicationFailure>;

export type IpcServices = {
  inventoryDocuments: Pick<ManageInventoryDocuments, 'attach' | 'detach'>;
  documentTemplates: Pick<
    ManageDocumentTemplates,
    | 'list'
    | 'get'
    | 'import'
    | 'rename'
    | 'delete'
    | 'readOriginal'
    | 'setFieldKind'
    | 'setFieldCase'
  >;
  templateRoles: Pick<ManageTemplateRoles, 'create' | 'rename' | 'delete'>;
  inflectTemplateValues: Pick<InflectTemplateValues, 'inflect'>;
  responsiblePersonAttributes: Pick<
    ManageResponsiblePersonAttributes,
    'list' | 'create' | 'rename' | 'setShownInTable' | 'activate' | 'deactivate' | 'delete'
  >;
  responsiblePeople: Pick<ManageResponsiblePeople, 'list' | 'create' | 'update'>;
  locations: Pick<ManageLocations, 'update'>;
  generateDocument: Pick<GenerateDocument, 'generate'>;
  generatedDocuments: Pick<
    ManageGeneratedDocuments,
    'list' | 'getValues' | 'rename' | 'link' | 'unlink' | 'delete' | 'readFile'
  >;
  inventory: Pick<ManageInventory, 'search' | 'getCard' | 'create' | 'update' | 'archive'>;
  inventoryExport: Pick<ExportInventoryList, 'describe' | 'execute'>;
  operations: Pick<
    PostOperation,
    'execute' | 'update' | 'deleteDraft' | 'deletePosted' | 'setBasisDocument'
  >;
  operationQueries: Pick<ViewOperations, 'list' | 'getCard' | 'availableBalances' | 'sourcePeople'>;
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
    | 'list'
    | 'getCard'
    | 'create'
    | 'update'
    | 'setStatus'
    | 'setSigned'
    | 'delete'
    | 'linkDocuments'
    | 'unlinkDocuments'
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
  references: Pick<ManageReferences, 'list' | 'create' | 'update' | 'deactivate'>;
  recordTags: Pick<ManageRecordTags, 'setDocumentTags' | 'setOperationTags'>;
  data: {
    readonly rebuildBalances: RebuildBalances['execute'];
    readonly createBackup: CreateBackup['execute'];
    readonly checkIntegrity: CheckDataIntegrity['execute'];
    readonly databaseLocation: () => DatabaseLocationDto;
    readonly replaceWorkingDatabase: ReplaceWorkingDatabase['execute'];
  };
  home: Pick<ViewHome, 'execute'>;
};

export type IpcHandler = (event: IpcMainInvokeEvent, request: unknown) => Promise<Result<unknown>>;

type IpcRegistrar = {
  handle(channel: string, handler: IpcHandler): void;
};

type Diagnostics = {
  error(input: {
    readonly code: PublicError['code'];
    readonly module: ChannelName;
    readonly error: unknown;
  }): void;
};

export type RegisterIpcHandlersInput = {
  readonly registrar: IpcRegistrar;
  readonly services: IpcServices;
  readonly isTrustedSender: (event: IpcMainInvokeEvent) => boolean;
  readonly diagnostics: Diagnostics;
  /** The native dialog lives in `main`: a port with one implementation and no rule behind it would be noise. */
  readonly chooseBackupDestination: () => Promise<string | null>;
  /** Mirrors `chooseBackupDestination`, with the file name the use case has already given
   * (decision 136 — the file name depends on the applied holder filter). */
  readonly chooseExportDestination: (suggestedFileName: string) => Promise<string | null>;
  readonly revealDatabase: () => void;
  /** Remembers the export just written; the renderer may open only what is in here
   * (`src/main/exported-files.ts` — why a set and not a path from the request). */
  readonly rememberExportedFile: (filePath: string) => void;
  readonly openExportedFile: (filePath: string) => Promise<OpenExportedFileOutcome>;
  /** The native open dialog, mirroring `chooseBackupDestination` (decision 89). */
  readonly chooseBackupSource: () => Promise<string | null>;
  readonly relaunchApplication: () => void;
  readonly chooseTemplateSource: () => Promise<{ fileName: string; bytes: Uint8Array } | null>;
  readonly chooseGeneratedDestination: (suggestedFileName: string) => Promise<string | null>;
  readonly writeFile: (path: string, bytes: Uint8Array) => void;
  readonly openReadOnlyCopy: (input: {
    fileName: string;
    bytes: Uint8Array;
  }) => Promise<{ status: 'OPENED' | 'REVEALED' }>;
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

/**
 * Turns a handler's `ApplicationResult` into the public `Result`, copying only the fields each
 * failure code may carry. Storage, render and inflection failures are also recorded in diagnostics.
 */
export function publicResult<Value>(input: {
  readonly result: ApplicationResult<Value>;
  readonly diagnostics: Diagnostics;
  readonly channel: ChannelName;
}): Result<Value> {
  if (input.result.ok) {
    return success(input.result.value);
  }
  if (
    input.result.error.code === 'STORAGE_FAILURE' ||
    input.result.error.code === 'TEMPLATE_RENDER_FAILED' ||
    input.result.error.code === 'INFLECTION_FAILED'
  ) {
    recordUnexpectedFailure(input.diagnostics, {
      code: input.result.error.code,
      module: input.channel,
      error: new Error(input.result.error.code),
    });
  }
  if (input.result.error.code === 'DOCUMENT_HAS_OPERATIONS') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      operationCount: input.result.error.operationCount,
    });
  }
  if (input.result.error.code === 'TEMPLATE_MARKUP_INVALID') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      issues: input.result.error.issues,
    });
  }
  if (input.result.error.code === 'GENERATION_VALUES_INVALID') {
    return failure({
      code: input.result.error.code,
      message: input.result.error.message,
      keys: input.result.error.keys,
    });
  }
  return failure({
    code: input.result.error.code,
    message: input.result.error.message,
  });
}

/**
 * Wraps a handler with the sender check and request validation, in that order. A thrown error
 * becomes `INTERNAL_ERROR` (or the `CatalogQueryError` code) and is recorded in diagnostics once.
 */
export function secureHandler<Schema extends ZodType, Value>(input: {
  readonly channel: ChannelName;
  readonly schema: Schema;
  readonly isTrustedSender: RegisterIpcHandlersInput['isTrustedSender'];
  readonly diagnostics: Diagnostics;
  readonly invoke: (request: z.output<Schema>) => Promise<Value>;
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

export function register<Request, Value>(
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

export function registerHandlers(input: RegisterIpcHandlersInput): void {
  const {
    inventory,
    inventoryExport,
    operations,
    operationQueries,
    operationTypes,
    documents,
    documentTypes,
    references,
    recordTags,
    data,
    home,
  } = input.services;
  const command =
    (channel: IpcChannel) =>
    <Value>(value: ApplicationResult<Value>) =>
      publicResult({ result: value, diagnostics: input.diagnostics, channel });

  registerDocumentTemplateIpc(input);
  registerResponsiblePeopleIpc(input);
  registerLocationsIpc(input);

  register(input, {
    channel: ipcChannels.inventoryAttachDocument,
    schema: inventoryDocumentLinkRequestSchema,
    invoke: (request) => input.services.inventoryDocuments.attach(request),
    mapValue: command(ipcChannels.inventoryAttachDocument),
  });
  register(input, {
    channel: ipcChannels.inventoryDetachDocument,
    schema: inventoryDocumentLinkRequestSchema,
    invoke: (request) => input.services.inventoryDocuments.detach(request),
    mapValue: command(ipcChannels.inventoryDetachDocument),
  });
  register(input, {
    channel: ipcChannels.inventorySearch,
    schema: inventorySearchRequestSchema,
    invoke: (request) => inventory.search(request),
  });
  register(input, {
    channel: ipcChannels.inventoryGetCard,
    schema: identifierRequestSchema,
    invoke: ({ id }) => inventory.getCard(id),
  });
  register(input, {
    channel: ipcChannels.inventoryCreate,
    schema: inventoryCreateRequestSchema,
    invoke: (request) => inventory.create(request),
    mapValue: command(ipcChannels.inventoryCreate),
  });
  register(input, {
    channel: ipcChannels.inventoryUpdate,
    schema: inventoryUpdateRequestSchema,
    invoke: ({ id, request }) => inventory.update(id, request),
    mapValue: command(ipcChannels.inventoryUpdate),
  });
  register(input, {
    channel: ipcChannels.inventoryArchive,
    schema: identifierRequestSchema,
    invoke: ({ id }) => inventory.archive(id),
    mapValue: command(ipcChannels.inventoryArchive),
  });
  register(input, {
    channel: ipcChannels.inventoryExportList,
    schema: inventoryExportListRequestSchema,
    invoke: async ({
      holderScope,
      ...filters
    }): Promise<ApplicationResult<InventoryExportOutcomeDto>> => {
      const description = await inventoryExport.describe({ filters });
      // Authoritative check (decision 133 — the button in the renderer only gives quick feedback).
      if (description.rowCount === 0) {
        return {
          ok: false,
          error: {
            code: 'EXPORT_EMPTY_SELECTION',
            message: 'Немає майна для експорту за застосованими фільтрами',
          },
        };
      }
      const destinationPath = await input.chooseExportDestination(description.suggestedFileName);
      if (destinationPath === null) {
        return { ok: true, value: { status: 'CANCELLED' } };
      }
      const exported = await inventoryExport.execute({ filters, holderScope, destinationPath });
      if (!exported.ok) {
        return exported;
      }
      input.rememberExportedFile(destinationPath);
      return {
        ok: true,
        value: { status: 'CREATED', filePath: destinationPath, rowCount: exported.value.rowCount },
      };
    },
    mapValue: command(ipcChannels.inventoryExportList),
  });
  register(input, {
    channel: ipcChannels.inventoryOpenExport,
    schema: inventoryOpenExportRequestSchema,
    invoke: async ({ filePath }): Promise<ApplicationResult<InventoryExportOpenOutcomeDto>> => {
      const opened = await input.openExportedFile(filePath);
      return opened.status === 'REFUSED'
        ? { ok: false, error: { code: 'EXPORT_OPEN_FAILURE', message: opened.message } }
        : { ok: true, value: { status: opened.status } };
    },
    mapValue: command(ipcChannels.inventoryOpenExport),
  });

  register(input, {
    channel: ipcChannels.operationPost,
    schema: operationPostRequestSchema,
    invoke: (request) => operations.execute(request),
    mapValue: command(ipcChannels.operationPost),
  });
  register(input, {
    channel: ipcChannels.operationUpdate,
    schema: operationUpdateRequestSchema,
    invoke: ({ id, request }) => operations.update(id, request),
    mapValue: command(ipcChannels.operationUpdate),
  });
  register(input, {
    channel: ipcChannels.operationDeleteDraft,
    schema: identifierRequestSchema,
    invoke: ({ id }) => operations.deleteDraft(id),
    mapValue: command(ipcChannels.operationDeleteDraft),
  });
  register(input, {
    channel: ipcChannels.operationDeletePosted,
    schema: identifierRequestSchema,
    invoke: ({ id }) => operations.deletePosted(id),
    mapValue: command(ipcChannels.operationDeletePosted),
  });
  register(input, {
    channel: ipcChannels.operationSetBasisDocument,
    schema: operationBasisDocumentRequestSchema,
    invoke: ({ operationId, documentId }) => operations.setBasisDocument(operationId, documentId),
    mapValue: command(ipcChannels.operationSetBasisDocument),
  });
  register(input, {
    channel: ipcChannels.operationSetTags,
    schema: recordTagsRequestSchema,
    invoke: ({ id, labels }) => recordTags.setOperationTags(id, labels),
    mapValue: command(ipcChannels.operationSetTags),
  });
  register(input, {
    channel: ipcChannels.operationList,
    schema: operationJournalRequestSchema,
    invoke: (request) => operationQueries.list(request),
  });
  register(input, {
    channel: ipcChannels.operationGetCard,
    schema: identifierRequestSchema,
    invoke: ({ id }) => operationQueries.getCard(id),
  });
  register(input, {
    channel: ipcChannels.operationAvailableBalances,
    schema: operationAvailableBalancesRequestSchema,
    invoke: (request) => operationQueries.availableBalances(request),
  });
  register(input, {
    channel: ipcChannels.operationSourcePeople,
    schema: operationSourcePeopleRequestSchema,
    invoke: (request) => operationQueries.sourcePeople(request),
  });
  register(input, {
    channel: ipcChannels.operationTypeList,
    schema: operationTypeListRequestSchema,
    invoke: ({ includeInactive }) => Promise.resolve(operationTypes.list(includeInactive ?? false)),
    mapValue: command(ipcChannels.operationTypeList),
  });
  register(input, {
    channel: ipcChannels.operationTypeCreate,
    schema: operationTypeCreateRequestSchema,
    invoke: (request) => Promise.resolve(operationTypes.create(request)),
    mapValue: command(ipcChannels.operationTypeCreate),
  });
  register(input, {
    channel: ipcChannels.operationTypeRename,
    schema: operationTypeRenameRequestSchema,
    invoke: ({ operationTypeId, name }) =>
      Promise.resolve(operationTypes.rename(operationTypeId, name)),
    mapValue: command(ipcChannels.operationTypeRename),
  });
  register(input, {
    channel: ipcChannels.operationTypeSetBasisDocumentRequired,
    schema: operationTypeBasisDocumentRequestSchema,
    invoke: ({ operationTypeId, required }) =>
      Promise.resolve(operationTypes.setBasisDocumentRequired(operationTypeId, required)),
    mapValue: command(ipcChannels.operationTypeSetBasisDocumentRequired),
  });
  register(input, {
    channel: ipcChannels.operationTypeDeactivate,
    schema: operationTypeDeactivateRequestSchema,
    invoke: ({ operationTypeId }) => Promise.resolve(operationTypes.deactivate(operationTypeId)),
    mapValue: command(ipcChannels.operationTypeDeactivate),
  });
  register(input, {
    channel: ipcChannels.operationTypeSetAllowedDocumentTypes,
    schema: operationTypeAllowedDocumentTypesRequestSchema,
    invoke: ({ operationTypeId, documentTypeIds }) =>
      Promise.resolve(operationTypes.setAllowedDocumentTypes(operationTypeId, documentTypeIds)),
    mapValue: command(ipcChannels.operationTypeSetAllowedDocumentTypes),
  });

  register(input, {
    channel: ipcChannels.documentList,
    schema: documentSearchRequestSchema,
    invoke: (request) => documents.list(request),
  });
  register(input, {
    channel: ipcChannels.documentGetCard,
    schema: identifierRequestSchema,
    invoke: ({ id }) => documents.getCard(id),
  });
  register(input, {
    channel: ipcChannels.documentCreate,
    schema: documentCreateRequestSchema,
    invoke: (request) => documents.create(request),
    mapValue: command(ipcChannels.documentCreate),
  });
  register(input, {
    channel: ipcChannels.documentUpdate,
    schema: documentUpdateRequestSchema,
    invoke: ({ id, request }) => documents.update(id, request),
    mapValue: command(ipcChannels.documentUpdate),
  });
  register(input, {
    channel: ipcChannels.documentSetStatus,
    schema: documentStatusRequestSchema,
    invoke: ({ id, statusId }) => documents.setStatus(id, statusId),
    mapValue: command(ipcChannels.documentSetStatus),
  });
  register(input, {
    channel: ipcChannels.documentDelete,
    schema: documentDeleteRequestSchema,
    invoke: ({ id }) => documents.delete(id),
    mapValue: command(ipcChannels.documentDelete),
  });
  register(input, {
    channel: ipcChannels.documentSetSigned,
    schema: documentSignedRequestSchema,
    invoke: ({ id, isSigned }) => documents.setSigned(id, isSigned),
    mapValue: command(ipcChannels.documentSetSigned),
  });
  register(input, {
    channel: ipcChannels.documentSetTags,
    schema: recordTagsRequestSchema,
    invoke: ({ id, labels }) => recordTags.setDocumentTags(id, labels),
    mapValue: command(ipcChannels.documentSetTags),
  });
  register(input, {
    channel: ipcChannels.documentLink,
    schema: documentLinkRequestSchema,
    invoke: (request) => documents.linkDocuments(request),
    mapValue: command(ipcChannels.documentLink),
  });
  register(input, {
    channel: ipcChannels.documentUnlink,
    schema: documentLinkRequestSchema,
    invoke: (request) => documents.unlinkDocuments(request),
    mapValue: command(ipcChannels.documentUnlink),
  });

  register(input, {
    channel: ipcChannels.documentTypeList,
    schema: documentTypeListRequestSchema,
    invoke: ({ includeInactive }) => Promise.resolve(documentTypes.list(includeInactive ?? false)),
    mapValue: command(ipcChannels.documentTypeList),
  });
  register(input, {
    channel: ipcChannels.documentTypeCreate,
    schema: documentTypeCreateRequestSchema,
    invoke: (request) => Promise.resolve(documentTypes.create(request)),
    mapValue: command(ipcChannels.documentTypeCreate),
  });
  register(input, {
    channel: ipcChannels.documentTypeRename,
    schema: documentTypeRenameRequestSchema,
    invoke: ({ documentTypeId, name }) =>
      Promise.resolve(documentTypes.rename(documentTypeId, name)),
    mapValue: command(ipcChannels.documentTypeRename),
  });
  register(input, {
    channel: ipcChannels.documentTypeSetRequiredFields,
    schema: documentTypeRequiredFieldsRequestSchema,
    invoke: ({ documentTypeId, requirements }) =>
      Promise.resolve(documentTypes.setRequirements(documentTypeId, requirements)),
    mapValue: command(ipcChannels.documentTypeSetRequiredFields),
  });
  register(input, {
    channel: ipcChannels.documentTypeSetCausesMovement,
    schema: documentTypeCausesMovementRequestSchema,
    invoke: ({ documentTypeId, causesMovement }) =>
      Promise.resolve(documentTypes.setCausesMovement(documentTypeId, causesMovement)),
    mapValue: command(ipcChannels.documentTypeSetCausesMovement),
  });
  register(input, {
    channel: ipcChannels.documentTypeListStatuses,
    schema: documentTypeStatusesRequestSchema,
    invoke: ({ documentTypeId, includeInactive }) =>
      Promise.resolve(documentTypes.listStatuses(documentTypeId, includeInactive ?? false)),
    mapValue: command(ipcChannels.documentTypeListStatuses),
  });
  register(input, {
    channel: ipcChannels.documentTypeSetStatusRoute,
    schema: documentTypeStatusRouteRequestSchema,
    invoke: ({ documentTypeId, statusIds }) =>
      Promise.resolve(documentTypes.replaceStatusRoute(documentTypeId, statusIds)),
    mapValue: command(ipcChannels.documentTypeSetStatusRoute),
  });
  register(input, {
    channel: ipcChannels.documentTypeSetStatusFinality,
    schema: documentTypeStatusFinalityRequestSchema,
    invoke: (request) => Promise.resolve(documentTypes.setStatusFinality(request)),
    mapValue: command(ipcChannels.documentTypeSetStatusFinality),
  });
  register(input, {
    channel: ipcChannels.documentTypeDeactivate,
    schema: documentTypeDeactivateRequestSchema,
    invoke: ({ documentTypeId }) => Promise.resolve(documentTypes.deactivate(documentTypeId)),
    mapValue: command(ipcChannels.documentTypeDeactivate),
  });

  register(input, {
    channel: ipcChannels.referenceList,
    schema: referenceListRequestSchema,
    invoke: ({ kind, includeInactive }) => references.list(kind, includeInactive ?? false),
  });
  register(input, {
    channel: ipcChannels.referenceCreate,
    schema: referenceCreateRequestSchema,
    invoke: ({ kind, name }) => references.create(kind, name),
    mapValue: command(ipcChannels.referenceCreate),
  });
  register(input, {
    channel: ipcChannels.referenceUpdate,
    schema: referenceUpdateRequestSchema,
    invoke: ({ kind, id, name }) => references.update(kind, id, name),
    mapValue: command(ipcChannels.referenceUpdate),
  });
  register(input, {
    channel: ipcChannels.referenceDeactivate,
    schema: referenceDeactivateRequestSchema,
    invoke: ({ kind, id }) => references.deactivate(kind, id),
    mapValue: command(ipcChannels.referenceDeactivate),
  });

  register(input, {
    channel: ipcChannels.dataRebuildBalances,
    schema: z.undefined(),
    invoke: () => data.rebuildBalances(),
    mapValue: command(ipcChannels.dataRebuildBalances),
  });
  register(input, {
    channel: ipcChannels.dataGetLocation,
    schema: z.undefined(),
    invoke: async () => data.databaseLocation(),
  });
  register(input, {
    channel: ipcChannels.dataRevealDatabase,
    schema: z.undefined(),
    invoke: async () => {
      input.revealDatabase();
      return null;
    },
  });
  register(input, {
    channel: ipcChannels.dataCreateBackup,
    schema: z.undefined(),
    invoke: async (): Promise<ApplicationResult<BackupOutcomeDto>> => {
      const destinationPath = await input.chooseBackupDestination();
      if (destinationPath === null) {
        return { ok: true, value: { status: 'CANCELLED' } };
      }
      const created = await data.createBackup({ destinationPath });
      return created.ok ? { ok: true, value: { status: 'CREATED', ...created.value } } : created;
    },
    mapValue: command(ipcChannels.dataCreateBackup),
  });
  register(input, {
    channel: ipcChannels.dataCheckIntegrity,
    schema: z.undefined(),
    invoke: () => data.checkIntegrity(),
    mapValue: command(ipcChannels.dataCheckIntegrity),
  });
  register(input, {
    channel: ipcChannels.dataRestoreBackup,
    schema: z.undefined(),
    invoke: async (): Promise<ApplicationResult<DatabaseReplacementOutcomeDto>> => {
      const containerPath = await input.chooseBackupSource();
      if (containerPath === null) {
        return { ok: true, value: { status: 'CANCELLED' } };
      }
      const replaced = await data.replaceWorkingDatabase({
        source: { kind: 'BACKUP_CONTAINER', containerPath },
      });
      return replaced.ok
        ? { ok: true, value: { status: 'REPLACED', emergencyCopy: replaced.value.emergencyCopy } }
        : replaced;
    },
    mapValue: command(ipcChannels.dataRestoreBackup),
  });
  register(input, {
    channel: ipcChannels.dataCreateDatabase,
    schema: dataCreateDatabaseRequestSchema,
    invoke: async ({ createBackup }): Promise<ApplicationResult<DatabaseReplacementOutcomeDto>> => {
      const emergencyCopyDestinationPath = createBackup
        ? await input.chooseBackupDestination()
        : null;
      if (createBackup && emergencyCopyDestinationPath === null) {
        return { ok: true, value: { status: 'CANCELLED' } };
      }
      const replaced = await data.replaceWorkingDatabase({
        source: { kind: 'EMPTY_DATABASE', emergencyCopyDestinationPath },
      });
      return replaced.ok
        ? { ok: true, value: { status: 'REPLACED', emergencyCopy: replaced.value.emergencyCopy } }
        : replaced;
    },
    mapValue: command(ipcChannels.dataCreateDatabase),
  });
  register(input, {
    channel: ipcChannels.dataRelaunch,
    schema: z.undefined(),
    invoke: async () => {
      input.relaunchApplication();
      return null;
    },
  });
  register(input, {
    channel: ipcChannels.homeGetDashboard,
    schema: z.undefined(),
    invoke: () => home.execute(),
    mapValue: command(ipcChannels.homeGetDashboard),
  });
}
