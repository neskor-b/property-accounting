import type BetterSqlite3 from 'better-sqlite3';
import type { StorageFailure } from '../../../application/storage-failure';
import type { Result } from '../../../domain/result';
import type {
  CatalogRecordKind,
  ReferenceLinkDto,
  ReferenceUsageDto,
} from '../../../shared/references/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';

type LinkQuery = {
  /** Selects `record_id`, `count` and `sub_count` per linked record; `:id` narrows to one record. */
  readonly sql: string;
  readonly toLink: (count: number, subCount: number) => ReferenceLinkDto;
};

const inventoryItemQuery = (table: string, column: string): LinkQuery => ({
  sql: `SELECT link.${column} AS record_id, COUNT(*) AS count,
               COALESCE(SUM(item.is_active = 0), 0) AS sub_count
        FROM ${table} link
        JOIN inventory_items item ON item.id = link.inventory_item_id
        WHERE (:id IS NULL OR link.${column} = :id)
        GROUP BY link.${column}`,
  toLink: (count, archivedCount) => ({ code: 'INVENTORY_ITEM', count, archivedCount }),
});

const operationQuery = (columns: readonly [string, string]): LinkQuery => ({
  sql: `SELECT record_id, COUNT(*) AS count, COALESCE(SUM(state = 'DRAFT'), 0) AS sub_count
        FROM (
          SELECT ${columns[0]} AS record_id, id, state FROM operations WHERE ${columns[0]} IS NOT NULL
          UNION
          SELECT ${columns[1]} AS record_id, id, state FROM operations WHERE ${columns[1]} IS NOT NULL
        )
        WHERE (:id IS NULL OR record_id = :id)
        GROUP BY record_id`,
  toLink: (count, draftCount) => ({ code: 'OPERATION', count, draftCount }),
});

const countQuery = (input: {
  readonly table: string;
  readonly column: string;
  readonly code:
    'DOCUMENT' | 'DOCUMENT_TYPE_ROUTE' | 'LOCATION_ASSIGNMENT' | 'ALLOWED_OPERATION_TYPE';
}): LinkQuery => ({
  sql: `SELECT ${input.column} AS record_id, COUNT(*) AS count, 0 AS sub_count
        FROM ${input.table}
        WHERE ${input.column} IS NOT NULL AND (:id IS NULL OR ${input.column} = :id)
        GROUP BY ${input.column}`,
  toLink: (count) => ({ code: input.code, count }),
});

/** The link kinds of each catalog kind, in the order a record's `links` lists them. */
const linkQueries: Readonly<Record<CatalogRecordKind, readonly LinkQuery[]>> = {
  ACCOUNTING_BOOK: [
    {
      sql: `SELECT book_id AS record_id, COUNT(*) AS count,
                   COALESCE(SUM(is_active = 0), 0) AS sub_count
            FROM inventory_items
            WHERE book_id IS NOT NULL AND (:id IS NULL OR book_id = :id)
            GROUP BY book_id`,
      toLink: (count, archivedCount) => ({ code: 'INVENTORY_ITEM', count, archivedCount }),
    },
  ],
  INVENTORY_CATEGORY: [inventoryItemQuery('inventory_item_categories', 'category_id')],
  INVENTORY_SOURCE: [inventoryItemQuery('inventory_item_sources', 'source_id')],
  DOCUMENT_REGISTER: [countQuery({ table: 'documents', column: 'register_id', code: 'DOCUMENT' })],
  STATUS: [
    countQuery({
      table: 'document_type_statuses',
      column: 'status_id',
      code: 'DOCUMENT_TYPE_ROUTE',
    }),
    countQuery({ table: 'documents', column: 'status_id', code: 'DOCUMENT' }),
  ],
  LOCATION: [
    operationQuery(['source_location_id', 'destination_location_id']),
    countQuery({
      table: 'location_person_assignments',
      column: 'location_id',
      code: 'LOCATION_ASSIGNMENT',
    }),
  ],
  RESPONSIBLE_PERSON: [
    operationQuery(['source_person_id', 'destination_person_id']),
    countQuery({
      table: 'location_person_assignments',
      column: 'person_id',
      code: 'LOCATION_ASSIGNMENT',
    }),
  ],
  DOCUMENT_TYPE: [
    countQuery({ table: 'documents', column: 'document_type_id', code: 'DOCUMENT' }),
    {
      sql: `SELECT document_type_id AS record_id, COUNT(*) AS count, 0 AS sub_count FROM (
        SELECT document_type_id, operation_type_id FROM operation_type_document_types
        UNION SELECT document_type_id, operation_type_id FROM operation_type_basis_group_types
      ) WHERE (:id IS NULL OR document_type_id = :id) GROUP BY document_type_id`,
      toLink: (count) => ({ code: 'ALLOWED_OPERATION_TYPE', count }),
    },
  ],
  OPERATION_TYPE: [
    {
      sql: `SELECT operation_type_id AS record_id, COUNT(*) AS count,
                   COALESCE(SUM(state = 'DRAFT'), 0) AS sub_count
            FROM operations
            WHERE (:id IS NULL OR operation_type_id = :id)
            GROUP BY operation_type_id`,
      toLink: (count, draftCount) => ({ code: 'OPERATION', count, draftCount }),
    },
    {
      // A template counts once however many roles and fields of it name the type.
      sql: `SELECT record_id, COUNT(*) AS count, 0 AS sub_count
            FROM (
              SELECT side.operation_type_id AS record_id, role.template_id AS template_id
              FROM document_template_role_sides side
              JOIN document_template_roles role ON role.id = side.role_id
              UNION
              SELECT operation_type_id AS record_id, template_id FROM document_template_field_sources
            )
            WHERE (:id IS NULL OR record_id = :id)
            GROUP BY record_id`,
      toLink: (count) => ({ code: 'TEMPLATE_SETTING', count }),
    },
  ],
};

type LinkRow = { readonly record_id: string; readonly count: number; readonly sub_count: number };

/**
 * The single definition of "a catalog record is in use": which rows link to it, counted per kind of
 * link (`docs/superpowers/specs/2026-10-26-reference-deletion-design.md`, D1). The settings screen,
 * the deletion use case and the data-quality check all read it, so they cannot disagree.
 * `usage` and `usedIds` turn a storage error into a result or let it reach the caller's own
 * boundary; `linksOf` runs inside a command's transaction and lets it reach the runner.
 */
export class SqliteReferenceUsageReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  /** Every used record of `kind`, ordered by record id. */
  public usage(kind: CatalogRecordKind): Result<readonly ReferenceUsageDto[], StorageFailure> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => this.collect(this.sqlite, kind, null),
    });
  }

  /** The links of one record; an empty array means it is unused. */
  public linksOf(
    transaction: BetterSqlite3.Database,
    input: { readonly kind: CatalogRecordKind; readonly id: string },
  ): readonly ReferenceLinkDto[] {
    return this.collect(transaction, input.kind, input.id).flatMap(({ links }) => links);
  }

  /** Ids of the used records of `kind`, for a reader already inside `readOrStorageFailure`. */
  public usedIds(kind: CatalogRecordKind): ReadonlySet<string> {
    return new Set(this.collect(this.sqlite, kind, null).map(({ recordId }) => recordId));
  }

  private collect(
    database: BetterSqlite3.Database,
    kind: CatalogRecordKind,
    id: string | null,
  ): readonly ReferenceUsageDto[] {
    const links = new Map<string, ReferenceLinkDto[]>();
    for (const query of linkQueries[kind]) {
      const rows = database.prepare(query.sql).all({ id }) as LinkRow[];
      for (const row of rows) {
        if (row.count === 0) continue;
        const recordLinks = links.get(row.record_id) ?? [];
        recordLinks.push(query.toLink(row.count, row.sub_count));
        links.set(row.record_id, recordLinks);
      }
    }
    return [...links]
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([recordId, recordLinks]) => ({ recordId, links: recordLinks }));
  }
}
