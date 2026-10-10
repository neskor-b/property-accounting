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

/** Opens and initializes SQLite; a failed initialization closes the connection before propagating. */
export function openDatabase(path: string): DatabaseContext {
  const sqlite = new BetterSqlite3(path);

  let configured = false;
  try {
    configureConnection(sqlite);
    createSchema(sqlite);

    configured = true;
    return {
      sqlite,
      close: () => {
        if (sqlite.open) {
          sqlite.close();
        }
      },
    };
  } finally {
    if (!configured) sqlite.close();
  }
}
