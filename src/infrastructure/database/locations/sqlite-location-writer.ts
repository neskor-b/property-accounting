import type BetterSqlite3 from 'better-sqlite3';
import type { LocationWriter } from '../../../application/locations/ports';

/** SQLite `LocationWriter`; stamps `updated_at` from the injected clock. */
export class SqliteLocationWriter implements LocationWriter<BetterSqlite3.Database> {
  public constructor(private readonly clock: { readonly now: () => string }) {}

  public rename(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly name: string },
  ): void {
    transaction
      .prepare('UPDATE locations SET name = ?, updated_at = ? WHERE id = ?')
      .run(input.name, this.clock.now(), input.id);
  }
}
