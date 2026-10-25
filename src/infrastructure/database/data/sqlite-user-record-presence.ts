import type BetterSqlite3 from 'better-sqlite3';
import type { DataFailure } from '../../../application/data/failures';
import type { UserRecordPresence } from '../../../application/data/ports';
import type { Result } from '../../../domain/result';
import { BUILT_IN_TEMPLATE_ID } from '../document-templates/seed-built-in-example-template';
import { readOrStorageFailure } from '../read-or-storage-failure';

/** Tables the application fills itself; every other table counts, so a new one is counted by default. */
const NOT_USER_RECORDS: ReadonlySet<string> = new Set(['app_metadata', 'balances']);

/**
 * Reads without writing. `false` means nothing but application-owned rows exist, so replacing
 * the database loses nothing; the seeded example template is ignored even after a rename.
 * A storage failure is returned, never thrown.
 */
export class SqliteUserRecordPresence implements UserRecordPresence {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async hasUserRecords(): Promise<Result<boolean, DataFailure>> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => this.userTables().some((table) => this.holdsRows(table)),
    });
  }

  private userTables(): string[] {
    const rows = this.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as { name: string }[];
    return rows.map((row) => row.name).filter((name) => !NOT_USER_RECORDS.has(name));
  }

  // The table name comes from sqlite_master, never from user input.
  private holdsRows(table: string): boolean {
    const exists =
      table === 'document_templates'
        ? this.sqlite
            .prepare('SELECT EXISTS (SELECT 1 FROM document_templates WHERE id <> ?) AS found')
            .get(BUILT_IN_TEMPLATE_ID)
        : this.sqlite.prepare(`SELECT EXISTS (SELECT 1 FROM "${table}" LIMIT 1) AS found`).get();
    return (exists as { found: number }).found === 1;
  }
}
