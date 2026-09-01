import type BetterSqlite3 from 'better-sqlite3';
import {
  app,
  ipcMain,
  type BrowserWindow,
  type IpcMainInvokeEvent,
} from 'electron';
import { ManageDocuments } from '../application/use-cases/documents/manage-documents';
import { ManageDocumentTypes } from '../application/use-cases/documents/manage-document-types';
import { ManageInventory } from '../application/use-cases/inventory/manage-inventory';
import { PostOperation } from '../application/use-cases/operations/post-operation';
import { RebuildBalances } from '../application/use-cases/operations/rebuild-balances';
import { ManageOperationTypes } from '../application/use-cases/operations/manage-operation-types';
import { ViewOperations } from '../application/use-cases/operations/view-operations';
import { ViewHome } from '../application/use-cases/home/view-home';
import { ManageReferences } from '../application/use-cases/references/manage-references';
import {
  openDatabase,
  type DatabaseContext,
} from '../infrastructure/database/connection';
import {
  SqliteDocumentRepository,
  SqliteInventoryRepository,
  SqliteReferenceRepository,
} from '../infrastructure/database/sqlite-catalog-repositories';
import { SqliteDocumentTypeRepository } from '../infrastructure/database/sqlite-document-type-repository';
import { SqliteOperationQueries } from '../infrastructure/database/sqlite-operation-queries';
import { SqliteOperationRepository } from '../infrastructure/database/sqlite-operation-repository';
import { SqliteOperationTypeRepository } from '../infrastructure/database/sqlite-operation-type-repository';
import { SqliteHomeQueries } from '../infrastructure/database/sqlite-home-queries';
import { createDiagnosticsLogger } from '../infrastructure/logging';
import { getDatabasePath } from '../infrastructure/paths';
import { ipcChannels } from '../shared/ipc/channels';
import {
  createMainWindow,
  isExpectedApplicationUrl,
  resolveApplicationUrl,
} from './create-main-window';
import { registerHandlers, type IpcServices } from './register-ipc';

let databaseContext: DatabaseContext | undefined;
let mainWindow: BrowserWindow | undefined;
let applicationUrl: string | undefined;
let handlersRegistered = false;

export function isTrustedIpcSender(input: {
  readonly event: Pick<IpcMainInvokeEvent, 'sender' | 'senderFrame'>;
  readonly mainWindow: Pick<BrowserWindow, 'webContents'>;
  readonly applicationUrl: string;
}): boolean {
  return (
    input.event.sender === input.mainWindow.webContents &&
    input.event.senderFrame === input.mainWindow.webContents.mainFrame &&
    isExpectedApplicationUrl(
      input.event.senderFrame.url,
      input.applicationUrl,
    )
  );
}

export function createIpcServices(
  sqlite: BetterSqlite3.Database,
): IpcServices {
  const operationRepository = new SqliteOperationRepository(sqlite);
  const operationTypeRepository = new SqliteOperationTypeRepository(sqlite);
  const operationTypes = new ManageOperationTypes(operationTypeRepository);
  const documentTypeRepository = new SqliteDocumentTypeRepository(sqlite);
  const operationCommands = new PostOperation(
    operationRepository,
    operationTypeRepository,
    documentTypeRepository,
  );
  const referenceRepository = new SqliteReferenceRepository(sqlite);
  return {
    inventory: new ManageInventory(
      new SqliteInventoryRepository(sqlite),
      referenceRepository,
    ),
    operations: {
      execute: operationCommands.execute.bind(operationCommands),
      update: operationCommands.update.bind(operationCommands),
      deleteDraft: operationCommands.deleteDraft.bind(operationCommands),
      deletePosted: operationCommands.deletePosted.bind(operationCommands),
      setBasisDocument: operationCommands.setBasisDocument.bind(operationCommands),
    },
    operationQueries: new ViewOperations(new SqliteOperationQueries(sqlite)),
    operationTypes: {
      list: operationTypes.list.bind(operationTypes),
      create: operationTypes.create.bind(operationTypes),
      rename: operationTypes.rename.bind(operationTypes),
      setBasisDocumentRequired:
        operationTypes.setBasisDocumentRequired.bind(operationTypes),
      setAllowedDocumentTypes:
        operationTypes.setAllowedDocumentTypes.bind(operationTypes),
      deactivate: operationTypes.deactivate.bind(operationTypes),
    },
    documents: new ManageDocuments(
      new SqliteDocumentRepository(sqlite),
      documentTypeRepository,
      referenceRepository,
    ),
    documentTypes: new ManageDocumentTypes(documentTypeRepository),
    references: new ManageReferences(referenceRepository),
    data: new RebuildBalances(operationRepository),
    home: new ViewHome(
      new SqliteHomeQueries(sqlite),
      operationRepository,
    ),
  };
}

export function removeRegisteredHandlers(
  registrar: Pick<typeof ipcMain, 'removeHandler'>,
): void {
  for (const channel of Object.values(ipcChannels)) {
    registrar.removeHandler(channel);
  }
}

function registerApplicationHandlers(context: DatabaseContext): void {
  if (handlersRegistered) {
    return;
  }
  registerHandlers({
    registrar: ipcMain,
    services: createIpcServices(context.sqlite),
    isTrustedSender: (event) =>
      mainWindow !== undefined &&
      applicationUrl !== undefined &&
      isTrustedIpcSender({ event, mainWindow, applicationUrl }),
    diagnostics: createDiagnosticsLogger({
      directory: app.getPath('logs'),
    }),
  });
  handlersRegistered = true;
}

export function startApplication(): BrowserWindow {
  databaseContext ??= openDatabase(getDatabasePath(app.getPath('userData')));
  applicationUrl = resolveApplicationUrl();
  mainWindow = createMainWindow(applicationUrl);
  registerApplicationHandlers(databaseContext);
  return mainWindow;
}

export function disposeApplication(): void {
  removeRegisteredHandlers(ipcMain);
  handlersRegistered = false;
  mainWindow = undefined;
  applicationUrl = undefined;
  databaseContext?.close();
  databaseContext = undefined;
}
