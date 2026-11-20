import type BetterSqlite3 from 'better-sqlite3';
import type { MergeStore } from '../../../application/data-merge/ports';
import {
  WORKING_SOURCE,
  type AggregateDescriptor,
  type AggregateRef,
  type MergeRow,
  type MergeRows,
  type MergeSource,
  type SqlValue,
} from '../../../domain/data-merge/merge-model';
import type { ResolvedMerge } from '../../../domain/data-merge/resolve-merge';
import { mergeRegistry } from './merge-registry';
import { quoteIdentifier, readMergeSource } from './read-merge-source';

/**
 * SQLite `MergeStore` over the working database. `apply` runs on the caller's
 * transaction: references are redirected first, losing records are deleted,
 * then aggregates are written (existing roots before new ones, so a new row
 * can take a unique value that a changed row has just freed). Foreign keys are
 * deferred until commit, so the order of aggregates does not matter. Two
 * rows that exchange unique values inside one merge are not supported and
 * surface as a storage exception. Timestamps are written as given.
 */
export class SqliteMergeStore implements MergeStore<BetterSqlite3.Database> {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public descriptors(): readonly AggregateDescriptor[] {
    return mergeRegistry.aggregates;
  }

  public readWorking(): MergeSource {
    return readMergeSource(this.sqlite, WORKING_SOURCE);
  }

  public apply(transaction: BetterSqlite3.Database, resolved: ResolvedMerge): void {
    transaction.pragma('defer_foreign_keys = ON');
    const descriptors = new Map(
      mergeRegistry.aggregates.map((descriptor) => [descriptor.root, descriptor]),
    );

    for (const alias of resolved.aliases) {
      redirectReferences(transaction, alias);
    }
    for (const ref of resolved.deletes) {
      deleteAggregate(transaction, descriptors.get(ref.root)!, ref.id);
    }

    const aliasesByRoot = new Map<string, Map<string, string>>();
    for (const alias of resolved.aliases) {
      const targets = aliasesByRoot.get(alias.root) ?? new Map<string, string>();
      targets.set(alias.from, alias.to);
      aliasesByRoot.set(alias.root, targets);
    }
    const writes = resolved.writes.map((write) => ({
      ref: write.ref,
      descriptor: descriptors.get(write.ref.root)!,
      rows: redirectRows(descriptors.get(write.ref.root)!, write.rows, aliasesByRoot),
      exists: rootExists(transaction, write.ref),
    }));
    for (const write of [
      ...writes.filter((entry) => entry.exists),
      ...writes.filter((entry) => !entry.exists),
    ]) {
      writeAggregate(transaction, write);
    }
  }

  public checkReferences(transaction: BetterSqlite3.Database): readonly string[] {
    const problems = transaction.pragma('foreign_key_check') as {
      table: string;
      rowid: number | null;
      parent: string;
    }[];
    return problems.map(
      (problem) => `${problem.table} (rowid ${problem.rowid ?? '-'}) → ${problem.parent}`,
    );
  }
}

/** Points every working row that references `alias.from` at `alias.to`; a row that would duplicate an existing link is dropped. */
function redirectReferences(
  transaction: BetterSqlite3.Database,
  alias: { readonly root: string; readonly from: string; readonly to: string },
): void {
  for (const descriptor of mergeRegistry.aggregates) {
    for (const reference of descriptor.references.filter(
      (candidate) => candidate.targetRoot === alias.root,
    )) {
      const table = quoteIdentifier(reference.table);
      const column = quoteIdentifier(reference.column);
      transaction
        .prepare(`UPDATE OR IGNORE ${table} SET ${column} = ? WHERE ${column} = ?`)
        .run(alias.to, alias.from);
      transaction.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(alias.from);
    }
  }
}

function redirectRows(
  descriptor: AggregateDescriptor,
  rows: MergeRows,
  aliasesByRoot: ReadonlyMap<string, ReadonlyMap<string, string>>,
): MergeRows {
  const redirected: Record<string, readonly MergeRow[]> = { ...rows };
  for (const reference of descriptor.references) {
    const targets = aliasesByRoot.get(reference.targetRoot);
    if (targets === undefined || redirected[reference.table] === undefined) {
      continue;
    }
    redirected[reference.table] = redirected[reference.table]!.map((row) => {
      const current = row[reference.column];
      const target = typeof current === 'string' ? targets.get(current) : undefined;
      return target === undefined ? row : { ...row, [reference.column]: target };
    });
  }
  return redirected;
}

function rootExists(transaction: BetterSqlite3.Database, ref: AggregateRef): boolean {
  return (
    transaction.prepare(`SELECT 1 FROM ${quoteIdentifier(ref.root)} WHERE id = ?`).get(ref.id) !==
    undefined
  );
}

/** SQL listing the rowids of the rows of `table` that the root `@id` owns, directly or through other children. */
function ownedRowids(descriptor: AggregateDescriptor, table: string): string {
  if (table === descriptor.root) {
    return `SELECT rowid FROM ${quoteIdentifier(table)} WHERE id = @id`;
  }
  const link = descriptor.children.find((candidate) => candidate.table === table)!;
  const childColumns = link.childColumns.map(quoteIdentifier).join(', ');
  const ownerColumns = link.ownerColumns.map(quoteIdentifier).join(', ');
  return (
    `SELECT rowid FROM ${quoteIdentifier(table)} WHERE (${childColumns}) IN (` +
    `SELECT ${ownerColumns} FROM ${quoteIdentifier(link.ownerTable)} ` +
    `WHERE rowid IN (${ownedRowids(descriptor, link.ownerTable)}))`
  );
}

/** Children deepest first, so an owner is still present while its children are selected. */
function deleteChildren(
  transaction: BetterSqlite3.Database,
  descriptor: AggregateDescriptor,
  id: string,
): void {
  for (const link of [...descriptor.children].reverse()) {
    transaction
      .prepare(
        `DELETE FROM ${quoteIdentifier(link.table)} WHERE rowid IN (${ownedRowids(descriptor, link.table)})`,
      )
      .run({ id });
  }
}

function deleteAggregate(
  transaction: BetterSqlite3.Database,
  descriptor: AggregateDescriptor,
  id: string,
): void {
  deleteChildren(transaction, descriptor, id);
  transaction.prepare(`DELETE FROM ${quoteIdentifier(descriptor.root)} WHERE id = ?`).run(id);
}

function writeAggregate(
  transaction: BetterSqlite3.Database,
  write: { ref: AggregateRef; descriptor: AggregateDescriptor; rows: MergeRows; exists: boolean },
): void {
  const { ref, descriptor, rows } = write;
  const [root] = rows[descriptor.root]!;
  if (write.exists) {
    deleteChildren(transaction, descriptor, ref.id);
    updateRoot(transaction, descriptor.root, root!);
  } else {
    insertRow(transaction, descriptor.root, root!);
  }
  for (const link of descriptor.children) {
    for (const row of rows[link.table] ?? []) {
      insertRow(transaction, link.table, row);
    }
  }
}

function bindable(value: SqlValue): string | number | null | Buffer {
  return value instanceof Uint8Array ? Buffer.from(value) : value;
}

function insertRow(transaction: BetterSqlite3.Database, table: string, row: MergeRow): void {
  const columns = Object.keys(row);
  transaction
    .prepare(
      `INSERT INTO ${quoteIdentifier(table)} (${columns.map(quoteIdentifier).join(', ')}) ` +
        `VALUES (${columns.map(() => '?').join(', ')})`,
    )
    .run(...columns.map((column) => bindable(row[column]!)));
}

function updateRoot(transaction: BetterSqlite3.Database, table: string, row: MergeRow): void {
  const columns = Object.keys(row).filter((column) => column !== 'id');
  transaction
    .prepare(
      `UPDATE ${quoteIdentifier(table)} SET ${columns.map((column) => `${quoteIdentifier(column)} = ?`).join(', ')} ` +
        'WHERE id = ?',
    )
    .run(...columns.map((column) => bindable(row[column]!)), row['id'] as string);
}
