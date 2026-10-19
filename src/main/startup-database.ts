import { openDatabase, type DatabaseContext } from '../infrastructure/database/connection';
import {
  recoverStartupDatabase,
  type StartupDatabaseSource,
} from '../infrastructure/backup/startup-database-recovery';
import { preserveBeforeSchemaMigration } from '../infrastructure/database/schema-migration-copy';
import { databaseOpenFailureMessage } from './database-open-failure';

export interface StartupDatabaseDialogs {
  chooseRecovery(message: string): 'CREATE' | 'OPEN' | 'EXIT';
  chooseDatabase(): Exclude<StartupDatabaseSource, { kind: 'EMPTY_DATABASE' }> | undefined;
  showPreservedDatabase(path: string): void;
}

export function openStartupDatabase(
  path: string,
  dialogs: StartupDatabaseDialogs,
): DatabaseContext | undefined {
  let failureMessage: string;
  try {
    preserveBeforeSchemaMigration({ databasePath: path, now: new Date() });
    return openDatabase(path);
  } catch (error) {
    failureMessage = databaseOpenFailureMessage(error, path);
  }
  for (;;) {
    const choice = dialogs.chooseRecovery(failureMessage);
    if (choice === 'EXIT') return undefined;
    const source =
      choice === 'CREATE' ? { kind: 'EMPTY_DATABASE' as const } : dialogs.chooseDatabase();
    if (source === undefined) {
      failureMessage = `Відкриття скасовано. Поточні дані не змінено.\n\nФайл бази: ${path}`;
      continue;
    }
    const replacement = recoverStartupDatabase({ databasePath: path, source });
    if (!replacement.ok) {
      failureMessage = `${replacement.error.message}\n\nФайл бази: ${path}`;
      continue;
    }
    dialogs.showPreservedDatabase(replacement.value.preservedPath);
    try {
      return openDatabase(path);
    } catch (error) {
      failureMessage = databaseOpenFailureMessage(error, path);
    }
  }
}
