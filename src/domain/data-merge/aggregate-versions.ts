import { fingerprintAggregate, fingerprintValue } from './aggregate-fingerprint';
import {
  WORKING_SOURCE,
  type AggregateDescriptor,
  type AggregateVersion,
  type MergeRow,
  type MergeRows,
  type MergeSource,
  type SourceId,
} from './merge-model';

/** Distinct versions per root `id`, ids sorted; a version lists its sources sorted, versions follow their first source. */
export type VersionsById = ReadonlyMap<string, readonly AggregateVersion[]>;

/** Plain code-point order: independent of locale, so plans are reproducible. */
export function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Separates the working database from the copies. A repeated source id is
 * dropped after its first occurrence; copies come back sorted by id. Throws
 * when the working source is missing: that is a programming error.
 */
export function splitSources(sources: readonly MergeSource[]): {
  readonly working: MergeSource;
  readonly copies: readonly MergeSource[];
} {
  const unique = new Map<SourceId, MergeSource>();
  for (const source of sources) {
    if (!unique.has(source.id)) {
      unique.set(source.id, source);
    }
  }
  const working = unique.get(WORKING_SOURCE);
  if (working === undefined) {
    throw new Error('A merge requires the working source');
  }
  unique.delete(WORKING_SOURCE);
  return {
    working,
    copies: [...unique.values()].sort((left, right) => compareText(left.id, right.id)),
  };
}

/** Groups the aggregates of one root across the working database and the copies by identical content. */
export function collectVersions(
  descriptor: AggregateDescriptor,
  sources: readonly MergeSource[],
): VersionsById {
  const held = [...sources]
    .sort((left, right) => compareText(left.id, right.id))
    .map((source) => ({ sourceId: source.id, aggregates: collectAggregates(descriptor, source) }));
  const ids = [...new Set(held.flatMap((entry) => [...entry.aggregates.keys()]))].sort(compareText);

  const versionsById = new Map<string, readonly AggregateVersion[]>();
  for (const id of ids) {
    const groups = new Map<string, { sourceIds: SourceId[]; rows: MergeRows }>();
    for (const entry of held) {
      const rows = entry.aggregates.get(id);
      if (rows === undefined) {
        continue;
      }
      const fingerprint = fingerprintAggregate(rows);
      const group = groups.get(fingerprint);
      if (group === undefined) {
        groups.set(fingerprint, { sourceIds: [entry.sourceId], rows });
      } else {
        group.sourceIds.push(entry.sourceId);
      }
    }
    versionsById.set(id, [...groups.values()]);
  }
  return versionsById;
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
