import { app, type BrowserWindow } from 'electron';
import {
  openDatabase,
  type DatabaseContext,
} from '../infrastructure/database/connection';
import { getDatabasePath } from '../infrastructure/paths';
import { createMainWindow } from './create-main-window';

let databaseContext: DatabaseContext | undefined;

export function startApplication(): BrowserWindow {
  databaseContext ??= openDatabase(getDatabasePath(app.getPath('userData')));
  return createMainWindow();
}

export function disposeApplication(): void {
  databaseContext?.close();
  databaseContext = undefined;
}
