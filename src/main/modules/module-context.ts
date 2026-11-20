import type BetterSqlite3 from 'better-sqlite3';
import type { SqliteTransactionRunner } from '../../infrastructure/database/sqlite-transaction-runner';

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
  readonly dialogs: {
    /** `suggestedDirectory` is the folder the dialog opens in; `null` means the documents folder. */
    readonly chooseBackupDestination: (suggestedDirectory: string | null) => Promise<string | null>;
    readonly chooseBackupSource: () => Promise<string | null>;
    /** The `.pabak` files the user picked to merge, or `null` when the dialog was dismissed. */
    readonly chooseMergeSources: () => Promise<readonly string[] | null>;
    readonly chooseExportDestination: (suggestedFileName: string) => Promise<string | null>;
    readonly chooseTemplateSource: () => Promise<{ fileName: string; bytes: Uint8Array } | null>;
    readonly chooseGeneratedDestination: (suggestedFileName: string) => Promise<string | null>;
    readonly chooseLabelsDestination: (suggestedFileName: string) => Promise<string | null>;
    /** The path of the statement the user picked, or `null` when the dialog was dismissed. */
    readonly chooseImportSource: () => Promise<string | null>;
  };
  readonly fileAccess: {
    readonly openReadOnlyCopy: (input: {
      fileName: string;
      bytes: Uint8Array;
    }) => Promise<{ status: 'OPENED' | 'REVEALED' }>;
    readonly writeFile: (path: string, bytes: Uint8Array) => void;
  };
  readonly workingDatabase: {
    readonly path: string;
    readonly temporaryDirectory: string;
    readonly close: () => void;
    readonly reveal: () => void;
    readonly relaunch: () => void;
  };
  readonly exportedFiles: {
    readonly rememberExportedFile: (filePath: string) => void;
    readonly openExportedFile: (
      filePath: string,
    ) => Promise<import('../exported-files').OpenExportedFileOutcome>;
  };
  /** Prints a self-contained HTML page to PDF bytes with the embedded Chromium; no network, no scripts. */
  readonly printing: {
    readonly printHtmlToPdf: (html: string) => Promise<Uint8Array>;
  };
};
