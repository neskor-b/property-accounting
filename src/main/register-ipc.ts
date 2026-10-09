import type { IpcMainInvokeEvent } from 'electron';
import { z, type ZodType } from 'zod';
import { CatalogQueryError } from '../application/ports/catalog-query-error';
import type { OperationCommands } from '../application/operations/operation-commands';
import type BetterSqlite3 from 'better-sqlite3';
import type { ViewHome } from '../application/use-cases/home/view-home';
import type { CreateBackup } from '../application/use-cases/data/create-backup';
import type { CheckDataIntegrity } from '../application/use-cases/data/check-data-integrity';
import type { ReplaceWorkingDatabase } from '../application/use-cases/data/replace-working-database';
import type { OpenExportedFileOutcome } from './exported-files';
import type { InflectTemplateValues } from '../application/use-cases/document-templates/inflect-template-values';
import type { ManageDocumentTemplates } from '../application/use-cases/document-templates/manage-document-templates';
import type { ManageTemplateRoles } from '../application/use-cases/document-templates/manage-template-roles';
import type { GenerateDocument } from '../application/use-cases/document-templates/generate-document';
import type { ManageGeneratedDocuments } from '../application/use-cases/document-templates/manage-generated-documents';
import { registerDocumentTemplateIpc } from './register-document-template-ipc';
import type { Result as DomainResult } from '../domain/result';
import type {
  BackupOutcomeDto,
  DatabaseLocationDto,
  DatabaseReplacementOutcomeDto,
} from '../shared/contracts';
import type { PublicError, Result } from '../shared/ipc/result';
import type { ChannelName } from '../shared/ipc/channel';
import { ipcChannels, type IpcChannel } from '../shared/ipc/channels';
import {
  dataCreateDatabaseRequestSchema,
} from '../shared/schemas';

type ApplicationFailure = PublicError;

/** What a main-process handler returns before `publicResult` turns it into the public shape. */
export type ApplicationResult<Value> = DomainResult<Value, ApplicationFailure>;

export type IpcServices = {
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
  generateDocument: Pick<GenerateDocument, 'generate'>;
  generatedDocuments: Pick<
    ManageGeneratedDocuments,
    'list' | 'getValues' | 'rename' | 'link' | 'unlink' | 'delete' | 'readFile'
  >;
  data: {
    readonly rebuildBalances: OperationCommands<BetterSqlite3.Database>['rebuildBalances'];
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
  const { data, home } = input.services;
  const command =
    (channel: IpcChannel) =>
    <Value>(value: ApplicationResult<Value>) =>
      publicResult({ result: value, diagnostics: input.diagnostics, channel });

  registerDocumentTemplateIpc(input);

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
