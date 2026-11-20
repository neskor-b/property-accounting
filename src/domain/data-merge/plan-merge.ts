import { fingerprintAggregate, fingerprintValue } from './aggregate-fingerprint';
import {
  WORKING_SOURCE,
  type AggregateDescriptor,
  type AggregateRef,
  type AggregateVersion,
  type MergeRow,
  type MergeRows,
  type MergeSource,
  type SourceId,
  type SqlValue,
} from './merge-model';

/**
 * Same `id`, different content: every distinct version is listed once with
 * the sources that hold exactly it. `suggestedSourceId` names a source of the
 * version with the strictly newest root `updated_at`; it is `null` when that
 * date is shared by several different versions or absent. A suggestion is
 * never a decision.
 */
export type VersionsConflict = {
  readonly kind: 'VERSIONS';
  /** `VERSIONS:<root>:<id>` */
  readonly id: string;
  readonly ref: AggregateRef;
  /** At least two; ordered by the first (sorted) source id of each version. */
  readonly versions: readonly AggregateVersion[];
  readonly differingColumns: readonly string[];
  readonly childrenDiffer: boolean;
  readonly suggestedSourceId: SourceId | null;
};

/**
 * Different `id`s that carry the same unique-key value in some version. The
 * search covers every version of every `id` (a conservative superset: a
 * collision may disappear once versions are chosen). Values with `NULL` are
 * skipped. The id embeds `JSON.stringify(values)`, so key columns hold text
 * or integers.
 */
export type UniqueKeyConflict = {
  readonly kind: 'UNIQUE_KEY';
  /** `UNIQUE_KEY:<root>:<name>:<json values>` */
  readonly id: string;
  readonly root: string;
  readonly keyName: string;
  readonly values: readonly SqlValue[];
  /** At least two different ids, sorted by id. */
  readonly members: readonly {
    readonly ref: AggregateRef;
    readonly versions: readonly AggregateVersion[];
  }[];
};

export type MergeConflict = VersionsConflict | UniqueKeyConflict;

/** Does not block the merge; shown in the report. */
export type MergeWarning = {
  readonly kind: 'POSSIBLE_DUPLICATE_DOCUMENT';
  /** Documents of one type with the same number and date under different ids, sorted by id. */
  readonly refs: readonly AggregateRef[];
};

export type SourceTally = {
  readonly sourceId: SourceId;
  readonly fresh: number;
  readonly identical: number;
  readonly conflicting: number;
};

export type MergePlan = {
  /** The backup copies, sorted; the working database is the implicit base. */
  readonly sourceIds: readonly SourceId[];
  readonly conflicts: readonly MergeConflict[];
  readonly perSource: readonly SourceTally[];
  readonly warnings: readonly MergeWarning[];
};

/**
 * Compares the working database with every copy, aggregate by aggregate.
 * `sources` holds exactly one `WORKING_SOURCE` and any number of copies; a
 * repeated source id is dropped after its first occurrence. The plan does not
 * depend on the order of `sources`.
 */
export function planMerge(input: {
  readonly descriptors: readonly AggregateDescriptor[];
  readonly sources: readonly MergeSource[];
}): MergePlan {
  const { working, copies } = splitSources(input.sources);
  const tallies = new Map<SourceId, { fresh: number; identical: number; conflicting: number }>(
    copies.map((copy) => [copy.id, { fresh: 0, identical: 0, conflicting: 0 }]),
  );
  const conflicts: MergeConflict[] = [];
  const warnings: MergeWarning[] = [];

  for (const descriptor of input.descriptors) {
    const held = [working, ...copies].map((source) => ({
      sourceId: source.id,
      aggregates: collectAggregates(descriptor, source),
    }));
    const ids = [...new Set(held.flatMap((entry) => [...entry.aggregates.keys()]))].sort(
      compareText,
    );
    const versionsById = new Map<string, readonly AggregateVersion[]>();

    for (const id of ids) {
      const holders = held
        .filter((entry) => entry.aggregates.has(id))
        .map((entry) => {
          const rows = entry.aggregates.get(id)!;
          return { sourceId: entry.sourceId, rows, fingerprint: fingerprintAggregate(rows) };
        })
        .sort((left, right) => compareText(left.sourceId, right.sourceId));
      const versions = groupVersions(holders);
      versionsById.set(id, versions);
      const workingFingerprint = holders.find(
        (holder) => holder.sourceId === WORKING_SOURCE,
      )?.fingerprint;

      for (const holder of holders) {
        const tally = tallies.get(holder.sourceId);
        if (tally === undefined) {
          continue;
        }
        if (workingFingerprint !== undefined && holder.fingerprint === workingFingerprint) {
          tally.identical += 1;
        } else if (versions.length === 1) {
          tally.fresh += 1;
        } else {
          tally.conflicting += 1;
        }
      }

      if (versions.length > 1) {
        conflicts.push(versionsConflict(descriptor.root, id, versions));
      }
    }

    conflicts.push(...uniqueKeyConflicts(descriptor, versionsById));
    if (descriptor.root === 'documents') {
      warnings.push(...duplicateDocumentWarnings(versionsById));
    }
  }

  return {
    sourceIds: copies.map((copy) => copy.id),
    conflicts: conflicts.sort((left, right) => compareText(left.id, right.id)),
    perSource: copies.map((copy) => ({ sourceId: copy.id, ...tallies.get(copy.id)! })),
    warnings: warnings.sort((left, right) => compareText(left.refs[0]!.id, right.refs[0]!.id)),
  };
}

function splitSources(sources: readonly MergeSource[]): {
  working: MergeSource;
  copies: readonly MergeSource[];
} {
  const unique = new Map<SourceId, MergeSource>();
  for (const source of sources) {
    if (!unique.has(source.id)) {
      unique.set(source.id, source);
    }
  }
  const working = unique.get(WORKING_SOURCE);
  if (working === undefined) {
    throw new Error('planMerge requires the working source');
  }
  unique.delete(WORKING_SOURCE);
  const copies = [...unique.values()].sort((left, right) => compareText(left.id, right.id));
  return { working, copies };
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Root rows of one source, each gathered with the child rows it owns, keyed by root `id`. */
function collectAggregates(
  descriptor: AggregateDescriptor,
  source: MergeSource,
): ReadonlyMap<string, MergeRows> {
  const childIndexes = descriptor.children.map((link) => {
    const index = new Map<string, MergeRow[]>();
    for (const row of source.tables[link.table] ?? []) {
      const key = rowKey(row, link.childColumns);
      if (key !== null) {
        index.set(key, [...(index.get(key) ?? []), row]);
      }
    }
    return index;
  });

  const aggregates = new Map<string, MergeRows>();
  for (const root of source.tables[descriptor.root] ?? []) {
    const rows: Record<string, readonly MergeRow[]> = { [descriptor.root]: [root] };
    descriptor.children.forEach((link, position) => {
      const found = (rows[link.ownerTable] ?? []).flatMap((owner) => {
        const key = rowKey(owner, link.ownerColumns);
        return key === null ? [] : (childIndexes[position]!.get(key) ?? []);
      });
      rows[link.table] = [...(rows[link.table] ?? []), ...found];
    });
    aggregates.set(String(root['id']), rows);
  }
  return aggregates;
}

/** `null` when any column is `NULL`: such a row points at no owner. */
function rowKey(row: MergeRow, columns: readonly string[]): string | null {
  const values = columns.map((column) => row[column] ?? null);
  if (values.some((value) => value === null)) {
    return null;
  }
  return values.map((value) => fingerprintValue(value!)).join('|');
}

function groupVersions(
  holders: readonly { sourceId: SourceId; rows: MergeRows; fingerprint: string }[],
): AggregateVersion[] {
  const groups = new Map<string, { sourceIds: SourceId[]; rows: MergeRows }>();
  for (const holder of holders) {
    const group = groups.get(holder.fingerprint);
    if (group === undefined) {
      groups.set(holder.fingerprint, { sourceIds: [holder.sourceId], rows: holder.rows });
    } else {
      group.sourceIds.push(holder.sourceId);
    }
  }
  return [...groups.values()];
}

function versionsConflict(
  root: string,
  id: string,
  versions: readonly AggregateVersion[],
): VersionsConflict {
  const rootRows = versions.map((version) => version.rows[root]![0]!);
  const columns = [...new Set(rootRows.flatMap((row) => Object.keys(row)))].sort();
  const differingColumns = columns.filter(
    (column) =>
      new Set(rootRows.map((row) => (column in row ? fingerprintValue(row[column]!) : 'missing')))
        .size > 1,
  );
  const childrenDiffer =
    new Set(versions.map((version) => fingerprintAggregate(withoutRoot(version.rows, root)))).size >
    1;

  return {
    kind: 'VERSIONS',
    id: `VERSIONS:${root}:${id}`,
    ref: { root, id },
    versions,
    differingColumns,
    childrenDiffer,
    suggestedSourceId: suggestSource(versions, rootRows),
  };
}

function withoutRoot(rows: MergeRows, root: string): MergeRows {
  return Object.fromEntries(Object.entries(rows).filter(([table]) => table !== root));
}

function suggestSource(
  versions: readonly AggregateVersion[],
  rootRows: readonly MergeRow[],
): SourceId | null {
  const dates = rootRows.map((row) => row['updated_at']);
  if (!dates.every((date): date is string => typeof date === 'string')) {
    return null;
  }
  const newest = dates.reduce((best, date) => (date > best ? date : best));
  const newestVersions = versions.filter((_, position) => dates[position] === newest);
  if (newestVersions.length !== 1) {
    return null;
  }
  const sourceIds = newestVersions[0]!.sourceIds;
  return sourceIds.includes(WORKING_SOURCE) ? WORKING_SOURCE : sourceIds[0]!;
}

/** Every version of every id contributes its key values; two different ids on one value collide. */
function uniqueKeyConflicts(
  descriptor: AggregateDescriptor,
  versionsById: ReadonlyMap<string, readonly AggregateVersion[]>,
): UniqueKeyConflict[] {
  const conflicts: UniqueKeyConflict[] = [];
  for (const key of descriptor.uniqueKeys) {
    const idsByValues = new Map<string, { values: SqlValue[]; ids: Set<string> }>();
    for (const [id, versions] of versionsById) {
      for (const version of versions) {
        const row = version.rows[descriptor.root]![0]!;
        const values = key.columns.map((column) => row[column] ?? null);
        if (values.some((value) => value === null)) {
          continue;
        }
        const text = JSON.stringify(values);
        const entry = idsByValues.get(text) ?? { values, ids: new Set<string>() };
        entry.ids.add(id);
        idsByValues.set(text, entry);
      }
    }
    for (const [text, { values, ids }] of idsByValues) {
      if (ids.size < 2) {
        continue;
      }
      conflicts.push({
        kind: 'UNIQUE_KEY',
        id: `UNIQUE_KEY:${descriptor.root}:${key.name}:${text}`,
        root: descriptor.root,
        keyName: key.name,
        values,
        members: [...ids].sort(compareText).map((id) => ({
          ref: { root: descriptor.root, id },
          versions: versionsById.get(id)!,
        })),
      });
    }
  }
  return conflicts;
}

/** Only groups touched by a copy are reported: duplicates already in the working database are not the merge's doing. */
function duplicateDocumentWarnings(
  versionsById: ReadonlyMap<string, readonly AggregateVersion[]>,
): MergeWarning[] {
  const idsByIdentity = new Map<string, Set<string>>();
  for (const [id, versions] of versionsById) {
    for (const version of versions) {
      const row = version.rows['documents']![0]!;
      if (row['number'] === null || row['number'] === undefined) {
        continue;
      }
      const identity = JSON.stringify([
        row['document_type_id'],
        row['number'],
        row['document_date'],
      ]);
      const ids = idsByIdentity.get(identity) ?? new Set<string>();
      ids.add(id);
      idsByIdentity.set(identity, ids);
    }
  }
  const warnings: MergeWarning[] = [];
  for (const ids of idsByIdentity.values()) {
    const touchedByCopy = [...ids].some((id) =>
      versionsById
        .get(id)!
        .some((version) => version.sourceIds.some((sourceId) => sourceId !== WORKING_SOURCE)),
    );
    if (ids.size > 1 && touchedByCopy) {
      warnings.push({
        kind: 'POSSIBLE_DUPLICATE_DOCUMENT',
        refs: [...ids].sort(compareText).map((id) => ({ root: 'documents', id })),
      });
    }
  }
  return warnings;
}
