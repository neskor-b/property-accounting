/**
 * Vocabulary of the backup merge: source rows, aggregate descriptors and the
 * shapes the planner and the resolver exchange. Pure types and one constant;
 * nothing here reads a database.
 *
 * A source is the working database or one backup copy, read into memory as
 * rows per table. An aggregate is a root row (always keyed by column `id`)
 * together with the child rows it owns; a version of an aggregate is chosen
 * as a whole, never field by field.
 */

export type SqlValue = string | number | null | Uint8Array;
export type MergeRow = Readonly<Record<string, SqlValue>>;
export type MergeRows = Readonly<Record<string, readonly MergeRow[]>>;

export type SourceId = string;
/** Source id of the working database; copies are identified by their file path. */
export const WORKING_SOURCE: SourceId = 'WORKING';

export type MergeSource = {
  readonly id: SourceId;
  readonly tables: MergeRows;
};

/** A child table and the columns by which it points at its owner (the root or another child). */
export type OwnerLink = {
  readonly table: string;
  readonly childColumns: readonly string[];
  readonly ownerTable: string;
  readonly ownerColumns: readonly string[];
};

/** A foreign-key column that points at the root of another aggregate. */
export type ReferenceDescriptor = {
  readonly table: string;
  readonly column: string;
  readonly targetRoot: string;
};

/** A unique key of a root table; a value containing `NULL` never collides. */
export type UniqueKeyDescriptor = {
  readonly name: string;
  readonly columns: readonly string[];
};

export type AggregateDescriptor = {
  readonly root: string;
  /** Owner before child, so a nested child can find its owner's rows. */
  readonly children: readonly OwnerLink[];
  readonly uniqueKeys: readonly UniqueKeyDescriptor[];
  readonly references: readonly ReferenceDescriptor[];
};

export type AggregateRef = { readonly root: string; readonly id: string };

/** One distinct content of an aggregate, with every source that holds exactly it. */
export type AggregateVersion = {
  readonly sourceIds: readonly SourceId[];
  readonly rows: MergeRows;
};
