import { ManageInventoryDocuments } from '../application/use-cases/documents/manage-inventory-documents';
import { SqliteInventoryCardWriter } from '../infrastructure/database/sqlite-inventory-card-writer';
import { SqliteInventoryDocumentRepository } from '../infrastructure/database/sqlite-inventory-document-repository';
import { localCalendarDate } from '../infrastructure/local-calendar-date';
import type BetterSqlite3 from 'better-sqlite3';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { app, dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { ManageDocuments } from '../application/use-cases/documents/manage-documents';
import { ManageDocumentTypes } from '../application/use-cases/documents/manage-document-types';
import { ManageInventory } from '../application/use-cases/inventory/manage-inventory';
import { PostOperation } from '../application/use-cases/operations/post-operation';
import { RebuildBalances } from '../application/use-cases/operations/rebuild-balances';
import { ManageOperationTypes } from '../application/use-cases/operations/manage-operation-types';
import { ViewOperations } from '../application/use-cases/operations/view-operations';
import { ViewHome } from '../application/use-cases/home/view-home';
import { ManageReferences } from '../application/use-cases/references/manage-references';
import { ManageRecordTags } from '../application/use-cases/tags/manage-record-tags';
import { CreateBackup } from '../application/use-cases/data/create-backup';
import { CheckDataIntegrity } from '../application/use-cases/data/check-data-integrity';
import { ReplaceWorkingDatabase } from '../application/use-cases/data/replace-working-database';
import { ExportInventoryList } from '../application/use-cases/export/export-inventory-list';
import { ManageResponsiblePeople } from '../application/use-cases/responsible-people/manage-responsible-people';
import { ManageResponsiblePersonAttributes } from '../application/use-cases/responsible-people/manage-responsible-person-attributes';
import { SqliteResponsiblePeopleQueries } from '../infrastructure/database/sqlite-responsible-people-queries';
import { SqliteLocationAssignmentWriter } from '../infrastructure/database/locations/sqlite-location-assignment-writer';
import { SqliteResponsiblePersonRepository } from '../infrastructure/database/sqlite-responsible-person-repository';
import { InflectTemplateValues } from '../application/use-cases/document-templates/inflect-template-values';
import { ShevchenkoInflector } from '../infrastructure/inflection/shevchenko-inflector';
import { ManageDocumentTemplates } from '../application/use-cases/document-templates/manage-document-templates';
import { ManageTemplateRoles } from '../application/use-cases/document-templates/manage-template-roles';
import { GenerateDocument } from '../application/use-cases/document-templates/generate-document';
import { ManageGeneratedDocuments } from '../application/use-cases/document-templates/manage-generated-documents';
import { SqliteDocumentTemplateRepository } from '../infrastructure/database/sqlite-document-template-repository';
import { SqliteGeneratedDocumentRepository } from '../infrastructure/database/sqlite-generated-document-repository';
import { DocxtemplaterTemplateEngine } from '../infrastructure/docx/docxtemplater-template-engine';
import { createReadOnlyCopies } from './read-only-copies';
import { createExportedFiles } from './exported-files';
import type { DatabaseContext } from '../infrastructure/database/connection';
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
import { SqliteIntegrityChecks } from '../infrastructure/database/sqlite-integrity-checks';
import { SqliteRecordTagRepository } from '../infrastructure/database/sqlite-record-tag-repository';
import { SqliteTransactionRunner } from '../infrastructure/database/sqlite-transaction-runner';
import { SCHEMA_STAMP } from '../infrastructure/database/create-schema';
import { SqliteDatabaseSnapshotGateway } from '../infrastructure/backup/sqlite-database-snapshot-gateway';
import { SqliteWorkingDatabaseReplacement } from '../infrastructure/backup/sqlite-working-database-replacement';
import {
  BACKUP_FILE_EXTENSION,
  defaultBackupFileName,
} from '../infrastructure/backup/backup-container';
import { XlsxSpreadsheetWriter } from '../infrastructure/export/xlsx-spreadsheet-writer';
import { createDiagnosticsLogger } from '../infrastructure/logging';
import { getDatabasePath } from '../infrastructure/paths';
import { ipcChannels } from '../shared/ipc/channels';
import { accountingChannelNames } from '../shared/ipc/registry';
import { openStartupDatabase } from './startup-database';
import {
  createMainWindow,
  isExpectedApplicationUrl,
  resolveApplicationUrl,
} from './create-main-window';
import { registerHandlers, type IpcServices } from './register-ipc';
import { createHandle } from './ipc/handle';
import type { ModuleContext } from './modules/module-context';
import { createLocationsModule, registerLocationsIpc } from './modules/locations';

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

export function createIpcServices(input: {
  readonly sqlite: BetterSqlite3.Database;
  readonly databasePath: string;
  readonly temporaryDirectory: string;
  readonly closeWorkingDatabase: () => void;
}): IpcServices {
  const operationRepository = new SqliteOperationRepository(input.sqlite);
  const operationTypeRepository = new SqliteOperationTypeRepository(input.sqlite);
  const operationTypes = new ManageOperationTypes(operationTypeRepository);
  const documentTypeRepository = new SqliteDocumentTypeRepository(input.sqlite);
  const operationCommands = new PostOperation(
    operationRepository,
    operationTypeRepository,
    documentTypeRepository,
    { createId: randomUUID, today: localCalendarDate },
  );
  const referenceRepository = new SqliteReferenceRepository(input.sqlite);
  const documentRepository = new SqliteDocumentRepository(input.sqlite);
  const rebuildBalances = new RebuildBalances(operationRepository);
  const recordTags = new ManageRecordTags(
    new SqliteTransactionRunner(input.sqlite),
    new SqliteRecordTagRepository(),
  );
  const snapshotGateway = new SqliteDatabaseSnapshotGateway(
    input.sqlite,
    input.temporaryDirectory,
    SCHEMA_STAMP,
  );
  const createBackup = new CreateBackup(snapshotGateway);
  const checkDataIntegrity = new CheckDataIntegrity(
    new SqliteIntegrityChecks(input.sqlite),
    operationRepository,
  );
  const replaceWorkingDatabase = new ReplaceWorkingDatabase(
    new SqliteWorkingDatabaseReplacement(
      input.databasePath,
      SCHEMA_STAMP,
      input.closeWorkingDatabase,
    ),
    snapshotGateway,
  );
  const inventoryRepository = new SqliteInventoryRepository(input.sqlite);
  const exportInventoryList = new ExportInventoryList(
    inventoryRepository,
    referenceRepository,
    new XlsxSpreadsheetWriter(),
    documentRepository,
  );
  const templateTransactions = new SqliteTransactionRunner(input.sqlite);
  const templateRepository = new SqliteDocumentTemplateRepository();
  const generatedRepository = new SqliteGeneratedDocumentRepository();
  const responsiblePersonRepository = new SqliteResponsiblePersonRepository();
  const locationAssignmentWriter = new SqliteLocationAssignmentWriter();
  const templateEngine = new DocxtemplaterTemplateEngine();
  return {
    documentTemplates: new ManageDocumentTemplates(
      templateTransactions,
      templateRepository,
      templateEngine,
      {
        createId: randomUUID,
        sha256: (bytes) => createHash('sha256').update(bytes).digest('hex'),
      },
    ),
    templateRoles: new ManageTemplateRoles(
      templateTransactions,
      templateRepository,
      templateEngine,
    ),
    inflectTemplateValues: new InflectTemplateValues(new ShevchenkoInflector()),
    responsiblePersonAttributes: new ManageResponsiblePersonAttributes(
      templateTransactions,
      responsiblePersonRepository,
      randomUUID,
    ),
    responsiblePeople: new ManageResponsiblePeople(
      templateTransactions,
      responsiblePersonRepository,
      locationAssignmentWriter,
      new SqliteResponsiblePeopleQueries(input.sqlite),
      randomUUID,
    ),
    generateDocument: new GenerateDocument(
      templateTransactions,
      templateRepository,
      generatedRepository,
      templateEngine,
    ),
    generatedDocuments: new ManageGeneratedDocuments(
      templateTransactions,
      templateRepository,
      generatedRepository,
      templateEngine,
    ),
    inventory: new ManageInventory(
      new SqliteTransactionRunner(input.sqlite),
      new SqliteInventoryCardWriter(),
      inventoryRepository,
      referenceRepository,
      { createId: randomUUID, now: () => new Date().toISOString() },
      new SqliteInventoryDocumentRepository(),
    ),
    inventoryExport: {
      describe: exportInventoryList.describe.bind(exportInventoryList),
      execute: exportInventoryList.execute.bind(exportInventoryList),
    },
    operations: {
      execute: operationCommands.execute.bind(operationCommands),
      update: operationCommands.update.bind(operationCommands),
      deleteDraft: operationCommands.deleteDraft.bind(operationCommands),
      deletePosted: operationCommands.deletePosted.bind(operationCommands),
      setBasisDocument: operationCommands.setBasisDocument.bind(operationCommands),
    },
    operationQueries: new ViewOperations(new SqliteOperationQueries(input.sqlite)),
    operationTypes: {
      list: operationTypes.list.bind(operationTypes),
      create: operationTypes.create.bind(operationTypes),
      rename: operationTypes.rename.bind(operationTypes),
      setBasisDocumentRequired: operationTypes.setBasisDocumentRequired.bind(operationTypes),
      setAllowedDocumentTypes: operationTypes.setAllowedDocumentTypes.bind(operationTypes),
      deactivate: operationTypes.deactivate.bind(operationTypes),
    },
    documents: new ManageDocuments(documentRepository, documentTypeRepository, referenceRepository),
    documentTypes: new ManageDocumentTypes(documentTypeRepository),
    references: new ManageReferences(referenceRepository),
    inventoryDocuments: new ManageInventoryDocuments(
      new SqliteTransactionRunner(input.sqlite),
      new SqliteInventoryDocumentRepository(),
    ),
    recordTags,
    data: {
      rebuildBalances: rebuildBalances.execute.bind(rebuildBalances),
      createBackup: createBackup.execute.bind(createBackup),
      checkIntegrity: checkDataIntegrity.execute.bind(checkDataIntegrity),
      databaseLocation: () => ({ path: input.databasePath }),
      replaceWorkingDatabase: replaceWorkingDatabase.execute.bind(replaceWorkingDatabase),
    },
    home: new ViewHome(new SqliteHomeQueries(input.sqlite), operationRepository),
  };
}

export function removeRegisteredHandlers(registrar: Pick<typeof ipcMain, 'removeHandler'>): void {
  for (const channel of [...Object.values(ipcChannels), ...accountingChannelNames()]) {
    registrar.removeHandler(channel);
  }
}

// The native dialogs feature modules may open, each parented to the current main window.
function nativeDialogs(): ModuleContext['dialogs'] {
  return {
    chooseBackupDestination: async () => {
      if (mainWindow === undefined) {
        return null;
      }
      const chosen = await dialog.showSaveDialog(mainWindow, {
        title: 'Створити резервну копію',
        defaultPath: join(app.getPath('documents'), defaultBackupFileName(new Date())),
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
  registerHandlers({
    registrar: ipcMain,
    services: createIpcServices({
      sqlite: context.sqlite,
      databasePath,
      temporaryDirectory: app.getPath('temp'),
      closeWorkingDatabase: () => {
        databaseContext?.close();
        databaseContext = undefined;
      },
    }),
    isTrustedSender,
    diagnostics,
    ...dialogs,
    revealDatabase: () => shell.showItemInFolder(databasePath),
    rememberExportedFile: exportedFiles.remember,
    openExportedFile: exportedFiles.open,
    relaunchApplication: () => {
      app.relaunch();
      app.quit();
    },
    writeFile: (filePath, bytes) => writeFileSync(filePath, bytes),
    openReadOnlyCopy: (source) => readOnlyCopies().open(source),
  });
  const moduleContext: ModuleContext = {
    sqlite: context.sqlite,
    transactions: new SqliteTransactionRunner(context.sqlite),
    system: {
      createId: randomUUID,
      now: () => new Date().toISOString(),
      today: localCalendarDate,
    },
    dialogs,
  };
  const handle = createHandle({ registrar: ipcMain, isTrustedSender, diagnostics });
  registerLocationsIpc(handle, createLocationsModule(moduleContext));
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
