import type BetterSqlite3 from 'better-sqlite3';
import { CreateBackup } from '../../application/data/create-backup';
import { CheckDataIntegrity } from '../../application/data/check-data-integrity';
import { ReplaceWorkingDatabase } from '../../application/data/replace-working-database';
import type { OperationCommands } from '../../application/operations/operation-commands';
import { SqliteUserRecordPresence } from '../../infrastructure/database/data/sqlite-user-record-presence';
import { SqliteIntegrityChecks } from '../../infrastructure/database/data/sqlite-integrity-checks';
import { SqliteOperationReader } from '../../infrastructure/database/operations/sqlite-operation-reader';
import { SqliteDatabaseSnapshotGateway } from '../../infrastructure/backup/sqlite-database-snapshot-gateway';
import { SqliteWorkingDatabaseReplacement } from '../../infrastructure/backup/sqlite-working-database-replacement';
import { SCHEMA_STAMP } from '../../infrastructure/database/create-schema';
import { isSupportedSchemaStamp } from '../../infrastructure/database/schema-migrations';
import { ok, type Result } from '../../domain/result';
import type { DataFailure } from '../../application/data/failures';
import { dataChannels, type UserRecordPresenceDto } from '../../shared/data/contract';
import type { ApplicationResult } from '../ipc/secure-handler';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** The ready maintenance use cases and the desktop capabilities their channels need. */
export type DataModule = {
  readonly commands: {
    readonly rebuildBalances: OperationCommands<BetterSqlite3.Database>['rebuildBalances'];
    readonly createBackup: CreateBackup['execute'];
    readonly replaceWorkingDatabase: ReplaceWorkingDatabase['execute'];
  };
  readonly queries: {
    readonly checkIntegrity: CheckDataIntegrity['execute'];
    readonly databaseLocation: () => { readonly path: string };
    readonly userRecordPresence: () => Promise<Result<UserRecordPresenceDto, DataFailure>>;
  };
  readonly desktop: Pick<
    ModuleContext['dialogs'],
    'chooseBackupSource' | 'chooseBackupDestination'
  > &
    ModuleContext['workingDatabase'];
};

/** Wires maintenance around the working database; reuses the caller's operation commands. */
export function createDataModule(
  context: Pick<ModuleContext, 'sqlite' | 'dialogs' | 'workingDatabase'>,
  dependencies: {
    readonly operations: Pick<OperationCommands<BetterSqlite3.Database>, 'rebuildBalances'>;
  },
): DataModule {
  const working = context.workingDatabase;
  const snapshots = new SqliteDatabaseSnapshotGateway(
    context.sqlite,
    working.temporaryDirectory,
    SCHEMA_STAMP,
  );
  const backup = new CreateBackup(snapshots);
  const integrity = new CheckDataIntegrity(
    new SqliteIntegrityChecks(context.sqlite),
    new SqliteOperationReader(context.sqlite),
  );
  const replacement = new ReplaceWorkingDatabase(
    new SqliteWorkingDatabaseReplacement(working.path, isSupportedSchemaStamp, working.close),
    snapshots,
  );
  const userRecords = new SqliteUserRecordPresence(context.sqlite);
  return {
    commands: {
      rebuildBalances: dependencies.operations.rebuildBalances.bind(dependencies.operations),
      createBackup: backup.execute.bind(backup),
      replaceWorkingDatabase: replacement.execute.bind(replacement),
    },
    queries: {
      checkIntegrity: integrity.execute.bind(integrity),
      databaseLocation: () => ({ path: working.path }),
      userRecordPresence: async () => {
        const presence = await userRecords.hasUserRecords();
        return presence.ok ? ok({ hasUserRecords: presence.value }) : presence;
      },
    },
    desktop: { ...context.dialogs, ...working },
  };
}

async function withChosenPath<Value>(input: {
  readonly choose: () => Promise<string | null>;
  readonly run: (path: string) => Promise<ApplicationResult<Value>>;
}): Promise<ApplicationResult<Value | { readonly status: 'CANCELLED' }>> {
  const path = await input.choose();
  return path === null ? ok({ status: 'CANCELLED' as const }) : input.run(path);
}

/** Registers the typed data channels; path selection is the only desktop orchestration here. */
export function registerDataIpc(handle: Handle, module: DataModule): void {
  const { commands, queries, desktop } = module;
  handle(dataChannels.rebuildBalances, () => commands.rebuildBalances());
  handle(dataChannels.getLocation, async () => ok(queries.databaseLocation()));
  handle(dataChannels.revealDatabase, async () => {
    desktop.reveal();
    return ok(null);
  });
  handle(dataChannels.getUserRecordPresence, () => queries.userRecordPresence());
  handle(dataChannels.checkIntegrity, () => queries.checkIntegrity());
  handle(dataChannels.createBackup, ({ suggestedDirectory }) =>
    withChosenPath({
      choose: () => desktop.chooseBackupDestination(suggestedDirectory),
      run: async (destinationPath) => {
        const result = await commands.createBackup({ destinationPath });
        return result.ok ? ok({ status: 'CREATED' as const, ...result.value }) : result;
      },
    }),
  );
  const replace = async (
    source: Parameters<DataModule['commands']['replaceWorkingDatabase']>[0]['source'],
  ) => {
    const result = await commands.replaceWorkingDatabase({ source });
    return result.ok
      ? ok({ status: 'REPLACED' as const, emergencyCopy: result.value.emergencyCopy })
      : result;
  };
  handle(dataChannels.restoreBackup, ({ createBackup, suggestedDirectory }) =>
    withChosenPath({
      choose: desktop.chooseBackupSource,
      run: (containerPath) =>
        createBackup
          ? withChosenPath({
              choose: () => desktop.chooseBackupDestination(suggestedDirectory),
              run: (emergencyCopyDestinationPath) =>
                replace({ kind: 'BACKUP_CONTAINER', containerPath, emergencyCopyDestinationPath }),
            })
          : replace({
              kind: 'BACKUP_CONTAINER',
              containerPath,
              emergencyCopyDestinationPath: null,
            }),
    }),
  );
  handle(dataChannels.createDatabase, ({ createBackup, suggestedDirectory }) =>
    createBackup
      ? withChosenPath({
          choose: () => desktop.chooseBackupDestination(suggestedDirectory),
          run: (emergencyCopyDestinationPath) =>
            replace({ kind: 'EMPTY_DATABASE', emergencyCopyDestinationPath }),
        })
      : replace({ kind: 'EMPTY_DATABASE', emergencyCopyDestinationPath: null }),
  );
  handle(dataChannels.relaunch, async () => {
    desktop.relaunch();
    return ok(null);
  });
}
