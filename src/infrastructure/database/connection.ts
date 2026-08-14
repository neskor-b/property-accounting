import BetterSqlite3 from 'better-sqlite3';
import { createSchema } from './create-schema';

const DATABASE_BUSY_TIMEOUT_MILLISECONDS = 5_000;

export interface DatabaseContext {
  sqlite: BetterSqlite3.Database;
  close(): void;
}

function configureConnection(sqlite: BetterSqlite3.Database): void {
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = FULL');
  sqlite.pragma(`busy_timeout = ${DATABASE_BUSY_TIMEOUT_MILLISECONDS}`);
}

export function openDatabase(path: string): DatabaseContext {
  const sqlite = new BetterSqlite3(path);

  try {
    configureConnection(sqlite);
    createSchema(sqlite);

    return {
      sqlite,
      close: () => {
        if (sqlite.open) {
          sqlite.close();
        }
      },
    };
  } catch (error) {
    sqlite.close();
    throw error;
  }
}
