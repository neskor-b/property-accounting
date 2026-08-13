import type BetterSqlite3 from 'better-sqlite3';
import { app, ipcMain, type BrowserWindow } from 'electron';
import { ManageDocuments } from '../application/use-cases/documents/manage-documents';
import { ManageInventory } from '../application/use-cases/inventory/manage-inventory';
import { PostOperation } from '../application/use-cases/operations/post-operation';
import { RebuildBalances } from '../application/use-cases/operations/rebuild-balances';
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
import { createDiagnosticsLogger } from '../infrastructure/logging';
import { getDatabasePath } from '../infrastructure/paths';
import { ipcChannels } from '../shared/ipc/channels';
import { createMainWindow } from './create-main-window';
import { registerHandlers, type IpcServices } from './register-ipc';

let databaseContext: DatabaseContext | undefined;
let mainWindow: BrowserWindow | undefined;
let handlersRegistered = false;

export function createIpcServices(
  sqlite: BetterSqlite3.Database,
): IpcServices {
  const operationRepository = new SqliteOperationRepository(sqlite);
  return {
    inventory: new ManageInventory(new SqliteInventoryRepository(sqlite)),
    operations: new PostOperation(operationRepository),
    documents: new ManageDocuments(new SqliteDocumentRepository(sqlite)),
    references: new ManageReferences(new SqliteReferenceRepository(sqlite)),
    data: new RebuildBalances(operationRepository),
  };
}

function registerApplicationHandlers(context: DatabaseContext): void {
  if (handlersRegistered) {
    return;
  }
  registerHandlers({
    registrar: ipcMain,
    services: createIpcServices(context.sqlite),
    isTrustedSender: (event) =>
      event.sender === mainWindow?.webContents &&
      event.senderFrame === mainWindow.webContents.mainFrame,
    diagnostics: createDiagnosticsLogger({
      directory: app.getPath('logs'),
    }),
  });
  handlersRegistered = true;
}

export function startApplication(): BrowserWindow {
  databaseContext ??= openDatabase(getDatabasePath(app.getPath('userData')));
  mainWindow = createMainWindow();
  registerApplicationHandlers(databaseContext);
  return mainWindow;
}

export function disposeApplication(): void {
  for (const channel of Object.values(ipcChannels)) {
    ipcMain.removeHandler(channel);
  }
  handlersRegistered = false;
  mainWindow = undefined;
  databaseContext?.close();
  databaseContext = undefined;
}
