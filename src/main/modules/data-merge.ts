import type BetterSqlite3 from 'better-sqlite3';
import { AnalyzeBackupMerge } from '../../application/data-merge/analyze-backup-merge';
import { MergeBackups } from '../../application/data-merge/merge-backups';
import { ok } from '../../domain/result';
import { SqliteMergeSourceReader } from '../../infrastructure/backup/sqlite-merge-source-reader';
import { SqliteMergeStore } from '../../infrastructure/database/data-merge/sqlite-merge-store';
import { SqliteBalanceProjection } from '../../infrastructure/database/operations/sqlite-balance-projection';
import { SqliteOperationJournal } from '../../infrastructure/database/operations/sqlite-operation-journal';
import { isSupportedSchemaStamp } from '../../infrastructure/database/schema-migrations';
import { dataMergeChannels } from '../../shared/data-merge/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** The merge use cases and the one desktop capability their channels need: choosing copy files. */
export type DataMergeModule = {
  readonly analyze: Pick<AnalyzeBackupMerge, 'execute'>;
  readonly merge: Pick<MergeBackups<BetterSqlite3.Database>, 'execute'>;
  readonly desktop: Pick<ModuleContext['dialogs'], 'chooseMergeSources'>;
};

/** Wires the backup merge around the working database. */
export function createDataMergeModule(
  context: Pick<
    ModuleContext,
    'sqlite' | 'transactions' | 'system' | 'dialogs' | 'workingDatabase'
  >,
): DataMergeModule {
  const reader = new SqliteMergeSourceReader({
    temporaryDirectory: context.workingDatabase.temporaryDirectory,
    supportsSchemaStamp: isSupportedSchemaStamp,
  });
  const store = new SqliteMergeStore(context.sqlite);
  return {
    analyze: new AnalyzeBackupMerge({ reader, store }),
    merge: new MergeBackups({
      transactions: context.transactions,
      reader,
      store,
      journal: new SqliteOperationJournal(context.system),
      balances: new SqliteBalanceProjection(),
      system: context.system,
    }),
    desktop: { chooseMergeSources: context.dialogs.chooseMergeSources },
  };
}

/** Registers the two merge channels; the copy files come only from the native dialog. */
export function registerDataMergeIpc(handle: Handle, module: DataMergeModule): void {
  handle(dataMergeChannels.pickSources, async () => {
    const paths = await module.desktop.chooseMergeSources();
    if (paths === null) {
      return ok({ status: 'CANCELLED' as const });
    }
    const analysis = await module.analyze.execute({ paths });
    return analysis.ok ? ok({ status: 'ANALYSED' as const, analysis: analysis.value }) : analysis;
  });
  handle(dataMergeChannels.apply, async (request) => {
    const receipt = await module.merge.execute(request);
    return receipt.ok ? ok({ status: 'MERGED' as const, receipt: receipt.value }) : receipt;
  });
}
