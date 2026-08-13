import type BetterSqlite3 from 'better-sqlite3';
import {
  app,
  ipcMain,
  type BrowserWindow,
  type IpcMainInvokeEvent,
} from 'electron';
import { ManageDocuments } from '../application/use-cases/documents/manage-documents';
import { ManageInventory } from '../application/use-cases/inventory/manage-inventory';
import { PostOperation } from '../application/use-cases/operations/post-operation';
import { RebuildBalances } from '../application/use-cases/operations/rebuild-balances';
import { ManageOperationPolicies } from '../application/use-cases/operations/manage-operation-policies';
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
import { SqliteOperationRepository } from '../infrastructure/database/sqlite-operation-repository';
import { SqliteOperationPolicyRepository } from '../infrastructure/database/sqlite-operation-policy-repository';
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
  const operationPolicyRepository = new SqliteOperationPolicyRepository(sqlite);
  const operationPolicies = new ManageOperationPolicies(operationPolicyRepository);
  const operationCommands = new PostOperation(
    operationRepository,
    operationPolicyRepository,
  );
  return {
    inventory: new ManageInventory(new SqliteInventoryRepository(sqlite)),
    operations: {
      execute: operationCommands.execute.bind(operationCommands),
      update: operationCommands.update.bind(operationCommands),
      deleteDraft: operationCommands.deleteDraft.bind(operationCommands),
      deletePosted: operationCommands.deletePosted.bind(operationCommands),
      setBasisDocument: operationCommands.setBasisDocument.bind(operationCommands),
      list: operationPolicies.list.bind(operationPolicies),
      setBasisDocumentRequired:
        operationPolicies.setBasisDocumentRequired.bind(operationPolicies),
    },
    documents: new ManageDocuments(new SqliteDocumentRepository(sqlite)),
    references: new ManageReferences(new SqliteReferenceRepository(sqlite)),
    data: new RebuildBalances(operationRepository),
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
