import type BetterSqlite3 from 'better-sqlite3';
import { schema5Baseline } from '../../src/infrastructure/database/schema-5-baseline';

/** Creates a database exactly as the build with schema stamp 5 left it: the frozen DDL and stamp 5. */
export function createSchema5Database(sqlite: BetterSqlite3.Database): void {
  sqlite.exec(`
    CREATE TABLE app_metadata (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);
  sqlite.exec(schema5Baseline);
  sqlite.prepare('INSERT INTO app_metadata (key, value) VALUES (?, ?)').run('schema_stamp', '5');
}
