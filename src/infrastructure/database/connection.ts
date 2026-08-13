import BetterSqlite3 from 'better-sqlite3';
import {
  drizzle,
  type BetterSQLite3Database,
} from 'drizzle-orm/better-sqlite3';
import { migrateDatabase } from './migrate';
import { schema } from './schema';

const DATABASE_BUSY_TIMEOUT_MILLISECONDS = 5_000;

export interface DatabaseContext {
  sqlite: BetterSqlite3.Database;
  db: BetterSQLite3Database<typeof schema>;
  close(): void;
}

function configureConnection(sqlite: BetterSqlite3.Database): void {
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = FULL');
  sqlite.pragma(
    `busy_timeout = ${DATABASE_BUSY_TIMEOUT_MILLISECONDS}`,
  );
}

export function openDatabase(path: string): DatabaseContext {
  const sqlite = new BetterSqlite3(path);

  try {
    configureConnection(sqlite);
    migrateDatabase(sqlite);
    const db = drizzle(sqlite, { schema });

    return {
      sqlite,
      db,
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
