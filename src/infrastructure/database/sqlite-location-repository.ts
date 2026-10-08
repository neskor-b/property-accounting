import type BetterSqlite3 from 'better-sqlite3';
import type { LocationRepository } from '../../application/ports/location-repository';

type RepositorySystem = { readonly now: () => string };
const defaultSystem: RepositorySystem = { now: () => new Date().toISOString() };

export class SqliteLocationRepository implements LocationRepository<BetterSqlite3.Database> {
  public constructor(private readonly system: RepositorySystem = defaultSystem) {}

  public rename(input: { transaction: BetterSqlite3.Database; id: string; name: string }): void {
    input.transaction
      .prepare('UPDATE locations SET name = ?, updated_at = ? WHERE id = ?')
      .run(input.name, this.system.now(), input.id);
  }
}
