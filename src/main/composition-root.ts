import { createDataQualityModule, registerDataQualityIpc } from './modules/data-quality';
import { createHomeModule, registerHomeIpc } from './modules/home';
import { createExcelImportModule, registerExcelImportIpc } from './modules/excel-import';
import { createLabelsModule, registerLabelsIpc } from './modules/labels';
import { createDataModule, registerDataIpc } from './modules/data';
import { createDataMergeModule, registerDataMergeIpc } from './modules/data-merge';
import { createOperationsModule, registerOperationsIpc } from './modules/operations';
import { localCalendarDate } from '../infrastructure/local-calendar-date';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';

import { createReadOnlyCopies } from './read-only-copies';
import { createExportedFiles } from './exported-files';
import type { DatabaseContext } from '../infrastructure/database/connection';

import { SqliteTransactionRunner } from '../infrastructure/database/sqlite-transaction-runner';

import {
  BACKUP_FILE_EXTENSION,
  backupDialogDefaultPath,
} from '../infrastructure/backup/backup-container';
import { createDiagnosticsLogger } from '../infrastructure/logging';
import { getDatabasePath } from '../infrastructure/paths';

import { accountingChannelNames } from '../shared/ipc/registry';
import { openStartupDatabase } from './startup-database';
import {
  createMainWindow,
  isExpectedApplicationUrl,
  resolveApplicationUrl,
} from './create-main-window';
import { createHandle } from './ipc/handle';
import type { ModuleContext } from './modules/module-context';
import { createLocationsModule, registerLocationsIpc } from './modules/locations';
import {
  createResponsiblePeopleModule,
  registerResponsiblePeopleIpc,
} from './modules/responsible-people';
import { registerDocumentsIpc, createDocumentsModule } from './modules/documents';
import {
  createDocumentTemplatesModule,
  registerDocumentTemplatesIpc,
} from './modules/document-templates';
import { createInventoryModule, registerInventoryIpc } from './modules/inventory';
import { createDocumentTypesModule, registerDocumentTypesIpc } from './modules/document-types';
import { createOperationTypesModule, registerOperationTypesIpc } from './modules/operation-types';
import { createReferencesModule, registerReferencesIpc } from './modules/references';

let databaseContext: DatabaseContext | undefined;
let mainWindow: BrowserWindow | undefined;
let applicationUrl: string | undefined;
let handlersRegistered = false;
/** Session-scoped, not bound to the database: replacing the working database (11b) re-registers handlers, but
 * files already exported are unaffected by it. */
const exportedFiles = createExportedFiles({
  fileExists: existsSync,
  openFile: (filePath) => shell.openPath(filePath),
  revealFile: (filePath) => shell.showItemInFolder(filePath),
});
function readOnlyCopies() {
  return createReadOnlyCopies({
    root: join(app.getPath('userData'), 'opened'),
    createId: randomUUID,
    writeFile: (filePath, bytes) => {
      mkdirSync(dirname(filePath), { recursive: true });
      writeFileSync(filePath, bytes);
    },
    makeReadOnly: (filePath) => chmodSync(filePath, 0o444),
    removeDirectory: (directory) => rmSync(directory, { recursive: true, force: true }),
    openFile: (filePath) => shell.openPath(filePath),
    revealFile: (filePath) => shell.showItemInFolder(filePath),
  });
}

export function isTrustedIpcSender(input: {
  readonly event: Pick<IpcMainInvokeEvent, 'sender' | 'senderFrame'>;
  readonly mainWindow: Pick<BrowserWindow, 'webContents'>;
  readonly applicationUrl: string;
}): boolean {
  return (
    input.event.sender === input.mainWindow.webContents &&
    input.event.senderFrame === input.mainWindow.webContents.mainFrame &&
    isExpectedApplicationUrl(input.event.senderFrame.url, input.applicationUrl)
  );
}

export function removeRegisteredHandlers(registrar: Pick<typeof ipcMain, 'removeHandler'>): void {
  for (const channel of accountingChannelNames()) {
    registrar.removeHandler(channel);
  }
}

// Chromium makes the PDF; the page is a temporary file because a data: URL cannot hold a
// 500-label sheet. The window has no scripts and no privileges and lives only for this call.
async function printHtmlToPdf(html: string): Promise<Uint8Array> {
  const pagePath = join(app.getPath('temp'), `property-accounting-labels-${randomUUID()}.html`);
  writeFileSync(pagePath, html, 'utf8');
  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      javascript: false,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  try {
    await printWindow.loadFile(pagePath);
    return await printWindow.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    printWindow.destroy();
    rmSync(pagePath, { force: true });
  }
}

// The native dialogs feature modules may open, each parented to the current main window.
function nativeDialogs(): ModuleContext['dialogs'] {
  return {
    chooseBackupDestination: async (suggestedDirectory) => {
      if (mainWindow === undefined) {
        return null;
      }
      const chosen = await dialog.showSaveDialog(mainWindow, {
        title: 'Створити резервну копію',
        defaultPath: backupDialogDefaultPath({
          suggestedDirectory,
          documentsDirectory: app.getPath('documents'),
          now: new Date(),
        }),
        filters: [{ name: 'Резервна копія обліку майна', extensions: [BACKUP_FILE_EXTENSION] }],
      });
      return chosen.canceled || !chosen.filePath ? null : chosen.filePath;
    },
    chooseExportDestination: async (suggestedFileName) => {
      if (mainWindow === undefined) {
        return null;
      }
      const chosen = await dialog.showSaveDialog(mainWindow, {
        title: 'Експортувати перелік майна',
        defaultPath: join(app.getPath('documents'), suggestedFileName),
        filters: [{ name: 'Книга Excel', extensions: ['xlsx'] }],
      });
      return chosen.canceled || !chosen.filePath ? null : chosen.filePath;
    },
    chooseBackupSource: async () => {
      if (mainWindow === undefined) {
        return null;
      }
      const chosen = await dialog.showOpenDialog(mainWindow, {
        title: 'Відновити з резервної копії',
        properties: ['openFile'],
        filters: [{ name: 'Резервна копія обліку майна', extensions: [BACKUP_FILE_EXTENSION] }],
      });
      return chosen.canceled || chosen.filePaths.length === 0 ? null : chosen.filePaths[0];
    },
    chooseMergeSources: async () => {
      if (mainWindow === undefined) {
        return null;
      }
      const chosen = await dialog.showOpenDialog(mainWindow, {
        title: 'Обрати копії для обʼєднання',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Резервна копія обліку майна', extensions: [BACKUP_FILE_EXTENSION] }],
      });
      return chosen.canceled || chosen.filePaths.length === 0 ? null : chosen.filePaths;
    },
    chooseTemplateSource: async () => {
      if (mainWindow === undefined) return null;
      const chosen = await dialog.showOpenDialog(mainWindow, {
        title: 'Імпортувати шаблон',
        properties: ['openFile'],
        filters: [{ name: 'Документ Word', extensions: ['docx', 'doc'] }],
      });
      if (chosen.canceled || chosen.filePaths.length === 0) return null;
      const filePath = chosen.filePaths[0];
      return { fileName: basename(filePath), bytes: readFileSync(filePath) };
    },
    chooseGeneratedDestination: async (suggestedFileName) => {
      if (mainWindow === undefined) return null;
      const chosen = await dialog.showSaveDialog(mainWindow, {
        title: 'Зберегти сформований документ',
        defaultPath: join(app.getPath('documents'), suggestedFileName),
        filters: [{ name: 'Документ Word', extensions: ['docx'] }],
      });
      return chosen.canceled || !chosen.filePath ? null : chosen.filePath;
    },
    chooseLabelsDestination: async (suggestedFileName) => {
      if (mainWindow === undefined) return null;
      const chosen = await dialog.showSaveDialog(mainWindow, {
        title: 'Зберегти етикетки',
        defaultPath: join(app.getPath('documents'), suggestedFileName),
        filters: [{ name: 'Документ PDF', extensions: ['pdf'] }],
      });
      return chosen.canceled || !chosen.filePath ? null : chosen.filePath;
    },
    chooseImportSource: async () => {
      if (mainWindow === undefined) return null;
      const chosen = await dialog.showOpenDialog(mainWindow, {
        title: 'Обрати відомість',
        properties: ['openFile'],
        filters: [{ name: 'Книга Excel', extensions: ['xlsx'] }],
      });
      return chosen.canceled || chosen.filePaths.length === 0
        ? null
        : (chosen.filePaths[0] ?? null);
    },
  };
}

function registerApplicationHandlers(context: DatabaseContext): void {
  if (handlersRegistered) {
    return;
  }
  const databasePath = getDatabasePath(app.getPath('userData'));
  const isTrustedSender = (event: IpcMainInvokeEvent) =>
    mainWindow !== undefined &&
    applicationUrl !== undefined &&
    isTrustedIpcSender({ event, mainWindow, applicationUrl });
  const diagnostics = createDiagnosticsLogger({ directory: app.getPath('logs') });
  const dialogs = nativeDialogs();
  const moduleContext: ModuleContext = {
    sqlite: context.sqlite,
    transactions: new SqliteTransactionRunner(context.sqlite),
    system: {
      createId: randomUUID,
      now: () => new Date().toISOString(),
      today: localCalendarDate,
    },
    dialogs,
    fileAccess: {
      openReadOnlyCopy: (source) => readOnlyCopies().open(source),
      writeFile: (filePath, bytes) => writeFileSync(filePath, bytes),
    },
    workingDatabase: {
      path: databasePath,
      temporaryDirectory: app.getPath('temp'),
      close: () => {
        databaseContext?.close();
        databaseContext = undefined;
      },
      reveal: () => shell.showItemInFolder(databasePath),
      relaunch: () => {
        app.relaunch();
        app.quit();
      },
    },
    exportedFiles: {
      rememberExportedFile: exportedFiles.remember,
      openExportedFile: exportedFiles.open,
    },
    printing: { printHtmlToPdf },
  };
  const handle = createHandle({ registrar: ipcMain, isTrustedSender, diagnostics });
  const operations = createOperationsModule(moduleContext);
  registerOperationsIpc(handle, operations);
  registerHomeIpc(handle, createHomeModule(moduleContext));
  registerDataIpc(handle, createDataModule(moduleContext, { operations: operations.commands }));
  registerDataMergeIpc(handle, createDataMergeModule(moduleContext));
  registerDocumentsIpc(handle, createDocumentsModule(moduleContext));
  const inventory = createInventoryModule(moduleContext);
  registerInventoryIpc(handle, inventory);
  registerDocumentTemplatesIpc(handle, createDocumentTemplatesModule(moduleContext));
  registerDocumentTypesIpc(handle, createDocumentTypesModule(moduleContext));
  registerOperationTypesIpc(handle, createOperationTypesModule(moduleContext));
  registerLocationsIpc(handle, createLocationsModule(moduleContext));
  registerResponsiblePeopleIpc(handle, createResponsiblePeopleModule(moduleContext));
  registerReferencesIpc(handle, createReferencesModule(moduleContext));
  registerDataQualityIpc(handle, createDataQualityModule(moduleContext));
  registerLabelsIpc(handle, createLabelsModule(moduleContext));
  registerExcelImportIpc(
    handle,
    createExcelImportModule(moduleContext, {
      inventory: inventory.commands,
      operations: operations.commands,
    }),
  );
  handlersRegistered = true;
}

export function startApplication(): BrowserWindow | undefined {
  readOnlyCopies().clearOnStartup(
    createDiagnosticsLogger({ directory: app.getPath('logs') }).error,
  );
  const databasePath = getDatabasePath(app.getPath('userData'));
  if (databaseContext === undefined) {
    databaseContext = openStartupDatabase(databasePath, {
      chooseRecovery: (message) => {
        const choice = dialog.showMessageBoxSync({
          type: 'warning',
          title: 'База даних недоступна',
          message: 'Створіть нову базу або відкрийте сумісну',
          detail: `${message}\n\nПеред заміною старі файли буде збережено окремо.`,
          buttons: ['Створити нову базу', 'Відкрити базу', 'Вийти'],
          defaultId: 1,
          cancelId: 2,
          noLink: true,
        });
        return choice === 0 ? 'CREATE' : choice === 1 ? 'OPEN' : 'EXIT';
      },
      chooseDatabase: () => {
        const paths = dialog.showOpenDialogSync({
          title: 'Відкрити сумісну базу або резервну копію',
          properties: ['openFile'],
          filters: [
            {
              name: 'База обліку майна або резервна копія',
              extensions: ['sqlite', 'db', BACKUP_FILE_EXTENSION],
            },
          ],
        });
        const path = paths?.[0];
        return path === undefined
          ? undefined
          : {
              kind: path.toLowerCase().endsWith(`.${BACKUP_FILE_EXTENSION}`)
                ? 'BACKUP_CONTAINER'
                : 'SQLITE_DATABASE',
              path,
            };
      },
      showPreservedDatabase: (path) => {
        dialog.showMessageBoxSync({
          type: 'info',
          title: 'Базу даних замінено',
          message: 'Стару базу збережено',
          detail: `Файл старої бази: ${path}`,
          buttons: ['Продовжити'],
        });
      },
    });
    if (databaseContext === undefined) {
      app.quit();
      return undefined;
    }
  }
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
