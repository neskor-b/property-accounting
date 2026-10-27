import type BetterSqlite3 from 'better-sqlite3';
import { DocumentQueries } from '../../application/documents/document-queries';
import {
  InventoryAsOfExport,
  InventoryAsOfQueries,
} from '../../application/inventory/inventory-as-of';
import {
  InventoryTurnoverExport,
  InventoryTurnoverQueries,
} from '../../application/inventory/inventory-turnover';
import { InventoryCommands } from '../../application/inventory/inventory-commands';
import { InventoryDeletionCommands } from '../../application/inventory/inventory-deletion-commands';
import { InventoryDocumentCommands } from '../../application/inventory/inventory-document-commands';
import { InventoryExport } from '../../application/inventory/inventory-export';
import { InventoryQueries } from '../../application/inventory/inventory-queries';
import { err, ok } from '../../domain/result';
import { SqliteDocumentReader } from '../../infrastructure/database/documents/sqlite-document-reader';
import { SqliteInventoryAsOfReader } from '../../infrastructure/database/inventory/sqlite-inventory-as-of-reader';
import { SqliteInventoryTurnoverReader } from '../../infrastructure/database/inventory/sqlite-inventory-turnover-reader';
import { SqliteInventoryCardWriter } from '../../infrastructure/database/inventory/sqlite-inventory-card-writer';
import { SqliteInventoryDocumentWriter } from '../../infrastructure/database/inventory/sqlite-inventory-document-writer';
import { SqliteInventoryUsageReader } from '../../infrastructure/database/inventory/sqlite-inventory-usage-reader';
import { SqliteInventoryReader } from '../../infrastructure/database/inventory/sqlite-inventory-reader';
import { SqliteReferenceStore } from '../../infrastructure/database/references/sqlite-reference-store';
import { XlsxSpreadsheetWriter } from '../../infrastructure/export/xlsx-spreadsheet-writer';
import { inventoryChannels } from '../../shared/inventory/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `inventory` channels call: commands, reads, the export and the exported-file allowlist. */
export type InventoryModule = {
  readonly commands: Pick<
    InventoryCommands<BetterSqlite3.Database>,
    'create' | 'update' | 'archive' | 'createInTransaction' | 'enrichInTransaction'
  >;
  readonly deletion: Pick<InventoryDeletionCommands<BetterSqlite3.Database>, 'delete'>;
  readonly usage: Pick<SqliteInventoryUsageReader, 'usage'>;
  readonly documents: Pick<InventoryDocumentCommands<BetterSqlite3.Database>, 'attach' | 'detach'>;
  readonly queries: Pick<InventoryQueries, 'search' | 'getCard' | 'getShares' | 'filterOptions'>;
  readonly export: Pick<InventoryExport, 'execute'>;
  readonly asOfQueries: Pick<InventoryAsOfQueries, 'search' | 'filterOptions'>;
  readonly asOfExport: Pick<InventoryAsOfExport, 'execute'>;
  readonly turnoverQueries: Pick<InventoryTurnoverQueries, 'search' | 'filterOptions'>;
  readonly turnoverExport: Pick<InventoryTurnoverExport, 'execute'>;
  readonly files: Pick<
    ModuleContext['dialogs'] & ModuleContext['exportedFiles'],
    'chooseExportDestination' | 'rememberExportedFile' | 'openExportedFile'
  >;
};

/** Wires the `inventory` commands, reads and export to the SQLite adapters of the given database. */
export function createInventoryModule(
  context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system' | 'dialogs' | 'exportedFiles'>,
): InventoryModule {
  const reader = new SqliteInventoryReader(context.sqlite);
  const cardWriter = new SqliteInventoryCardWriter();
  const usageReader = new SqliteInventoryUsageReader(context.sqlite);
  const documentWriter = new SqliteInventoryDocumentWriter();
  const asOfReader = new SqliteInventoryAsOfReader(context.sqlite);
  const turnoverReader = new SqliteInventoryTurnoverReader(context.sqlite);
  return {
    commands: new InventoryCommands(
      context.transactions,
      cardWriter,
      documentWriter,
      reader,
      context.system,
    ),
    deletion: new InventoryDeletionCommands(context.transactions, usageReader, cardWriter),
    usage: usageReader,
    documents: new InventoryDocumentCommands(context.transactions, documentWriter),
    queries: new InventoryQueries(reader),
    export: new InventoryExport(
      reader,
      new SqliteReferenceStore(context.sqlite, context.system),
      new XlsxSpreadsheetWriter(),
      new DocumentQueries(new SqliteDocumentReader(context.sqlite)),
    ),
    asOfQueries: new InventoryAsOfQueries(asOfReader, context.system.today),
    asOfExport: new InventoryAsOfExport(
      asOfReader,
      new SqliteReferenceStore(context.sqlite, context.system),
      new XlsxSpreadsheetWriter(),
      new DocumentQueries(new SqliteDocumentReader(context.sqlite)),
      context.system.today,
    ),
    turnoverQueries: new InventoryTurnoverQueries(turnoverReader, context.system.today),
    turnoverExport: new InventoryTurnoverExport(
      turnoverReader,
      new SqliteReferenceStore(context.sqlite, context.system),
      new XlsxSpreadsheetWriter(),
      new DocumentQueries(new SqliteDocumentReader(context.sqlite)),
      context.system.today,
    ),
    files: {
      chooseExportDestination: context.dialogs.chooseExportDestination,
      rememberExportedFile: context.exportedFiles.rememberExportedFile,
      openExportedFile: context.exportedFiles.openExportedFile,
    },
  };
}

/** Registers every channel of the `inventory` namespace. */
export function registerInventoryIpc(handle: Handle, module: InventoryModule): void {
  handle(inventoryChannels.attachDocument, (request) => module.documents.attach(request));
  handle(inventoryChannels.detachDocument, (request) => module.documents.detach(request));
  handle(inventoryChannels.search, (request) => module.queries.search(request));
  handle(inventoryChannels.getCard, ({ id }) => module.queries.getCard(id));
  handle(inventoryChannels.getShares, (request) => module.queries.getShares(request));
  handle(inventoryChannels.create, (request) => module.commands.create(request));
  handle(inventoryChannels.update, (request) => module.commands.update(request));
  handle(inventoryChannels.usage, async (request) => module.usage.usage(request));
  handle(inventoryChannels.delete, (request) => module.deletion.delete(request));
  handle(inventoryChannels.archive, (request) => module.commands.archive(request));
  handle(inventoryChannels.exportList, async ({ holderScope, ...filters }) => {
    const exported = await module.export.execute({
      filters,
      holderScope,
      chooseDestination: module.files.chooseExportDestination,
    });
    if (exported.ok && exported.value.status === 'CREATED') {
      module.files.rememberExportedFile(exported.value.filePath);
    }
    return exported;
  });
  handle(inventoryChannels.filterOptions, (request) => module.queries.filterOptions(request));
  handle(inventoryChannels.searchAsOf, (request) => module.asOfQueries.search(request));
  handle(inventoryChannels.exportAsOf, async ({ asOf, holderScope, ...filters }) => {
    const exported = await module.asOfExport.execute({
      asOf,
      filters,
      holderScope,
      chooseDestination: module.files.chooseExportDestination,
    });
    if (exported.ok && exported.value.status === 'CREATED') {
      module.files.rememberExportedFile(exported.value.filePath);
    }
    return exported;
  });
  handle(inventoryChannels.filterOptionsAsOf, (request) =>
    module.asOfQueries.filterOptions(request),
  );
  handle(inventoryChannels.searchTurnover, (request) => module.turnoverQueries.search(request));
  handle(inventoryChannels.exportTurnover, async (request) => {
    const exported = await module.turnoverExport.execute({
      request,
      chooseDestination: module.files.chooseExportDestination,
    });
    if (exported.ok && exported.value.status === 'CREATED') {
      module.files.rememberExportedFile(exported.value.filePath);
    }
    return exported;
  });
  handle(inventoryChannels.filterOptionsTurnover, (request) =>
    module.turnoverQueries.filterOptions(request),
  );
  handle(inventoryChannels.openExport, async ({ filePath }) => {
    const opened = await module.files.openExportedFile(filePath);
    return opened.status === 'REFUSED'
      ? err({ code: 'EXPORT_OPEN_FAILURE', message: opened.message })
      : ok({ status: opened.status });
  });
}
