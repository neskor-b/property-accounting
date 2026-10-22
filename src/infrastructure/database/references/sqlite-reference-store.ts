import type BetterSqlite3 from 'better-sqlite3';
import type { ReferenceQuery } from '../../../application/references/reference-query';
import type { StorageFailure } from '../../../application/storage-failure';
import type { Result } from '../../../domain/result';
import type { ReferenceDto, ReferenceKind } from '../../../shared/references/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';

type ReferenceRow = Omit<ReferenceDto, 'isActive'> & { readonly isActive: number };

const referenceTables: Record<ReferenceKind, string> = {
  LOCATION: 'locations',
  RESPONSIBLE_PERSON: 'responsible_people',
  STATUS: 'statuses',
  ACCOUNTING_BOOK: 'accounting_books',
  DOCUMENT_REGISTER: 'document_registers',
  INVENTORY_CATEGORY: 'inventory_categories',
  INVENTORY_SOURCE: 'inventory_sources',
};

const referenceColumns = `id, name, is_active AS isActive,
  created_at AS createdAt, updated_at AS updatedAt`;

function toReference(row: ReferenceRow): ReferenceDto {
  return { ...row, isActive: row.isActive === 1 };
}

/**
 * The reference catalogs in SQLite, one table per kind. Tier 3 (`docs/rules/backend.md` §2):
 * `ReferenceCommands` and `ReferenceQueries` call it directly, without a port. Writes run in the
 * command's transaction and let a storage error reach its runner; `list` turns a storage error into
 * `StorageFailure`; `get` serves the `ReferenceQuery` port with the same failure boundary.
 */
export class SqliteReferenceStore implements ReferenceQuery {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: { readonly createId: () => string; readonly now: () => string },
  ) {}

  /** Ordered by name, then id. */
  public list(input: {
    readonly kind: ReferenceKind;
    readonly includeInactive: boolean;
  }): Result<readonly ReferenceDto[], StorageFailure> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () =>
        (
          this.sqlite
            .prepare(
              `SELECT ${referenceColumns}
               FROM ${referenceTables[input.kind]}
               ${input.includeInactive ? '' : 'WHERE is_active = 1'}
               ORDER BY name, id`,
            )
            .all() as ReferenceRow[]
        ).map(toReference),
    });
  }

  public async get(
    kind: ReferenceKind,
    id: string,
  ): Promise<Result<ReferenceDto | null, StorageFailure>> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const row = this.sqlite
          .prepare(`SELECT ${referenceColumns} FROM ${referenceTables[kind]} WHERE id = ?`)
          .get(id) as ReferenceRow | undefined;
        return row ? toReference(row) : null;
      },
    });
  }

  /** Inserts an active record with a new id. */
  public insert(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: ReferenceKind; readonly name: string },
  ): ReferenceDto {
    const timestamp = this.system.now();
    const row = transaction
      .prepare(
        `INSERT INTO ${referenceTables[input.kind]}
           (id, name, is_active, created_at, updated_at)
         VALUES (?, ?, 1, ?, ?)
         RETURNING ${referenceColumns}`,
      )
      .get(this.system.createId(), input.name, timestamp, timestamp) as ReferenceRow;
    return toReference(row);
  }

  /** `null` when no record `id` of `kind` exists. */
  public rename(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: ReferenceKind; readonly id: string; readonly name: string },
  ): ReferenceDto | null {
    const row = transaction
      .prepare(
        `UPDATE ${referenceTables[input.kind]}
         SET name = ?, updated_at = ?
         WHERE id = ?
         RETURNING ${referenceColumns}`,
      )
      .get(input.name, this.system.now(), input.id) as ReferenceRow | undefined;
    return row ? toReference(row) : null;
  }

  /** `false` when no record `id` of `kind` exists. */
  public deactivate(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: ReferenceKind; readonly id: string },
  ): boolean {
    const update = transaction
      .prepare(
        `UPDATE ${referenceTables[input.kind]}
         SET is_active = 0, updated_at = ?
         WHERE id = ?`,
      )
      .run(this.system.now(), input.id);
    return update.changes > 0;
  }
}
