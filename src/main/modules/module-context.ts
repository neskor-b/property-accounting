import type BetterSqlite3 from 'better-sqlite3';
import type { SqliteTransactionRunner } from '../../infrastructure/database/sqlite-transaction-runner';
import type { RegisterIpcHandlersInput } from '../register-ipc';

/**
 * What the composition root hands every feature module: the open database, the transaction runner
 * use cases own their transactions through, the clock and id source, and the native dialogs.
 * `today` is the local calendar date (`YYYY-MM-DD`), `now` an ISO timestamp.
 */
export type ModuleContext = {
  readonly sqlite: BetterSqlite3.Database;
  readonly transactions: SqliteTransactionRunner;
  readonly system: {
    readonly createId: () => string;
    readonly now: () => string;
    readonly today: () => string;
  };
  readonly dialogs: Pick<
    RegisterIpcHandlersInput,
    | 'chooseBackupDestination'
    | 'chooseBackupSource'
    | 'chooseExportDestination'
    | 'chooseTemplateSource'
    | 'chooseGeneratedDestination'
  >;
  /** Desktop file access the document-template channels need to open and save generated files. */
  readonly fileAccess: Pick<RegisterIpcHandlersInput, 'openReadOnlyCopy' | 'writeFile'>;
  /** The files this session exported: what was written, and the only ones that may be opened. */
  readonly workingDatabase: {
    readonly path: string;
    readonly temporaryDirectory: string;
    readonly close: () => void;
    readonly reveal: () => void;
    readonly relaunch: () => void;
  };
  readonly exportedFiles: Pick<
    RegisterIpcHandlersInput,
    'rememberExportedFile' | 'openExportedFile'
  >;
};
