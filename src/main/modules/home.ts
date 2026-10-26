import { BalanceAnalyticsExport } from '../../application/home/balance-analytics-export';
import { HomeQueries } from '../../application/home/home-queries';
import { XlsxSpreadsheetWriter } from '../../infrastructure/export/xlsx-spreadsheet-writer';
import { SqliteHomeReader } from '../../infrastructure/database/home/sqlite-home-reader';
import { SqliteOperationReader } from '../../infrastructure/database/operations/sqlite-operation-reader';
import { homeChannels } from '../../shared/home/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** The home screen reads, the analytics export and the exported-file allowlist it feeds. */
export type HomeModule = {
  readonly queries: Pick<
    HomeQueries,
    'getOverview' | 'getRelationships' | 'getReminders' | 'getRecentOperations' | 'getBalanceHealth'
  >;
  readonly analyticsExport: Pick<BalanceAnalyticsExport, 'execute'>;
  readonly files: Pick<
    ModuleContext['dialogs'] & ModuleContext['exportedFiles'],
    'chooseExportDestination' | 'rememberExportedFile'
  >;
};

/** Wires home content, journal health and the analytics export to their adapters. */
export function createHomeModule(context: {
  readonly sqlite: ModuleContext['sqlite'];
  readonly dialogs: Pick<ModuleContext['dialogs'], 'chooseExportDestination'>;
  readonly exportedFiles: Pick<ModuleContext['exportedFiles'], 'rememberExportedFile'>;
}): HomeModule {
  const reader = new SqliteHomeReader(context.sqlite);
  const operationReader = new SqliteOperationReader(context.sqlite);
  return {
    queries: new HomeQueries(reader, operationReader),
    analyticsExport: new BalanceAnalyticsExport(
      reader,
      operationReader,
      new XlsxSpreadsheetWriter(),
    ),
    files: {
      chooseExportDestination: context.dialogs.chooseExportDestination,
      rememberExportedFile: context.exportedFiles.rememberExportedFile,
    },
  };
}

/** Registers independently validated home reads and the analytics export. */
export function registerHomeIpc(handle: Handle, module: HomeModule): void {
  handle(homeChannels.getOverview, () => module.queries.getOverview());
  handle(homeChannels.getRelationships, (request) => module.queries.getRelationships(request));
  handle(homeChannels.getReminders, () => module.queries.getReminders());
  handle(homeChannels.getRecentOperations, () => module.queries.getRecentOperations());
  handle(homeChannels.exportAnalytics, async (request) => {
    const exported = await module.analyticsExport.execute({
      request,
      chooseDestination: module.files.chooseExportDestination,
    });
    if (exported.ok && exported.value.status === 'CREATED') {
      module.files.rememberExportedFile(exported.value.filePath);
    }
    return exported;
  });
  handle(homeChannels.getBalanceHealth, () => module.queries.getBalanceHealth());
}
