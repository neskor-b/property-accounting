import { collectVersions, compareText, splitSources } from './aggregate-versions';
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
import {
  versionsConflictId,
  type MergeConflict,
  type MergePlan,
  type MergeWarning,
  type UniqueKeyConflict,
} from './plan-merge';
import { err, ok, type Result } from '../result';

export type MergeDecision =
  | { readonly kind: 'VERSION'; readonly conflictId: string; readonly sourceId: SourceId }
  | { readonly kind: 'SAME_RECORD'; readonly conflictId: string; readonly winner: AggregateRef }
  | {
      readonly kind: 'DISTINCT';
      readonly conflictId: string;
      readonly newKeyValues: readonly {
        readonly ref: AggregateRef;
        readonly values: readonly SqlValue[];
      }[];
    };

/**
 * What the store must do. `writes` replace or insert whole aggregates;
 * `deletes` are the losing ids that exist in the working database; `aliases`
 * redirect references from a losing id to the surviving one (already
 * transitive). In `summary`, `identical` counts aggregates left as the working
 * database has them, `aliased` the redirected ids.
 */
export type ResolvedMerge = {
  readonly writes: readonly { readonly ref: AggregateRef; readonly rows: MergeRows }[];
  readonly deletes: readonly AggregateRef[];
  readonly aliases: readonly {
    readonly root: string;
    readonly from: string;
    readonly to: string;
  }[];
  readonly summary: {
    readonly added: number;
    readonly replaced: number;
    readonly aliased: number;
    readonly identical: number;
  };
  readonly warnings: readonly MergeWarning[];
};

export type MergeDecisionFailure =
  | { readonly code: 'MERGE_DECISIONS_INCOMPLETE'; readonly conflictIds: readonly string[] }
  | { readonly code: 'MERGE_DECISIONS_INVALID'; readonly conflictIds: readonly string[] };

type Alias = {
  readonly root: string;
  readonly from: string;
  readonly to: string;
  readonly conflictId: string;
};
type Aliases = ReadonlyMap<string, Alias>;

/**
 * Turns the user's decisions into the writes of one merge. Every conflict that
 * still matters needs an explicit decision (a suggestion is not one). A
 * conflict stops mattering when «same record» removes one of its ids or leaves
 * a collision with a single id; its decision, if any, is ignored. Invalid
 * decisions are reported before missing ones. Pure: nothing is written.
 */
export function resolveMerge(input: {
  readonly descriptors: readonly AggregateDescriptor[];
  readonly sources: readonly MergeSource[];
  readonly plan: MergePlan;
  readonly decisions: readonly MergeDecision[];
}): Result<ResolvedMerge, MergeDecisionFailure> {
  const { working, copies } = splitSources(input.sources);
  const conflictsById = new Map(input.plan.conflicts.map((conflict) => [conflict.id, conflict]));

  const invalid = new Set<string>();
  const decisions = new Map<string, MergeDecision>();
  for (const decision of input.decisions) {
    const conflict = conflictsById.get(decision.conflictId);
    if (
      conflict === undefined ||
      decisions.has(decision.conflictId) ||
      !matchesKind(decision, conflict)
    ) {
      invalid.add(decision.conflictId);
    } else {
      decisions.set(decision.conflictId, decision);
    }
  }

  const aliases = collectAliases(decisions, conflictsById, invalid);
  if (invalid.size > 0) {
    return failInvalid(invalid);
  }

  const alive = (ref: AggregateRef): boolean => !aliases.has(refKey(ref));
  const mattering = input.plan.conflicts.filter((conflict) =>
    matters(conflict, decisions, aliases),
  );
  for (const conflict of mattering) {
    const decision = decisions.get(conflict.id);
    if (decision?.kind === 'VERSION' && conflict.kind === 'VERSIONS') {
      if (!conflict.versions.some((version) => version.sourceIds.includes(decision.sourceId))) {
        invalid.add(conflict.id);
      }
    } else if (decision?.kind === 'DISTINCT' && conflict.kind === 'UNIQUE_KEY') {
      if (!validDistinct(decision, conflict, input.descriptors, alive)) {
        invalid.add(conflict.id);
      }
    }
  }
  if (invalid.size > 0) {
    return failInvalid(invalid);
  }

  const missing = mattering
    .filter((conflict) => !decisions.has(conflict.id))
    .map((conflict) => conflict.id);
  if (missing.length > 0) {
    return err({ code: 'MERGE_DECISIONS_INCOMPLETE', conflictIds: missing.sort(compareText) });
  }

  const overrides = keyOverrides(mattering, decisions, input.descriptors);
  const writes: { ref: AggregateRef; rows: MergeRows }[] = [];
  const finalRoots = new Map<string, MergeRow>();
  const summary = { added: 0, replaced: 0, aliased: aliases.size, identical: 0 };

  for (const descriptor of input.descriptors) {
    for (const [id, versions] of collectVersions(descriptor, [working, ...copies])) {
      const ref = { root: descriptor.root, id };
      if (!alive(ref)) {
        continue;
      }
      const chosen = chooseVersion(versions, decisions.get(versionsConflictId(ref)));
      const inWorking = versions.some((version) => version.sourceIds.includes(WORKING_SOURCE));
      const heldByCopy = versions.some((version) =>
        version.sourceIds.some((sourceId) => sourceId !== WORKING_SOURCE),
      );
      const override = overrides.get(refKey(ref));
      const rows =
        override === undefined
          ? chosen.rows
          : withKeyValues(chosen.rows, descriptor.root, override);
      finalRoots.set(refKey(ref), rows[descriptor.root]![0]!);

      if (override === undefined && chosen.sourceIds.includes(WORKING_SOURCE)) {
        summary.identical += heldByCopy ? 1 : 0;
      } else {
        writes.push({ ref, rows });
        summary[inWorking ? 'replaced' : 'added'] += 1;
      }
    }
  }

  for (const conflict of mattering) {
    if (
      decisions.get(conflict.id)?.kind === 'DISTINCT' &&
      conflict.kind === 'UNIQUE_KEY' &&
      collides(conflict, input.descriptors, finalRoots, alive)
    ) {
      invalid.add(conflict.id);
    }
  }
  if (invalid.size > 0) {
    return failInvalid(invalid);
  }

  const sortedAliases = [...aliases.values()].sort((left, right) =>
    compareText(
      refKey({ root: left.root, id: left.from }),
      refKey({ root: right.root, id: right.from }),
    ),
  );
  const workingIds = new Map(
    input.descriptors.map((descriptor) => [
      descriptor.root,
      new Set((working.tables[descriptor.root] ?? []).map((row) => String(row['id']))),
    ]),
  );
  return ok({
    writes,
    deletes: sortedAliases
      .filter((alias) => workingIds.get(alias.root)?.has(alias.from) === true)
      .map((alias) => ({ root: alias.root, id: alias.from })),
    aliases: sortedAliases.map((alias) => ({
      root: alias.root,
      from: alias.from,
      to: terminalOf(aliases, alias.root, alias.to)!,
    })),
    summary,
    warnings: input.plan.warnings,
  });
}

function failInvalid(conflictIds: ReadonlySet<string>): Result<never, MergeDecisionFailure> {
  return err({ code: 'MERGE_DECISIONS_INVALID', conflictIds: [...conflictIds].sort(compareText) });
}

function matchesKind(decision: MergeDecision, conflict: MergeConflict): boolean {
  return decision.kind === 'VERSION'
    ? conflict.kind === 'VERSIONS'
    : conflict.kind === 'UNIQUE_KEY';
}

function refKey(ref: AggregateRef): string {
  return JSON.stringify([ref.root, ref.id]);
}

/** Losing ids of every «same record» decision; a loser sent to two winners, or a cycle, makes the decisions invalid. */
function collectAliases(
  decisions: ReadonlyMap<string, MergeDecision>,
  conflictsById: ReadonlyMap<string, MergeConflict>,
  invalid: Set<string>,
): Aliases {
  const aliases = new Map<string, Alias>();
  for (const decision of decisions.values()) {
    const conflict = conflictsById.get(decision.conflictId);
    if (decision.kind !== 'SAME_RECORD' || conflict?.kind !== 'UNIQUE_KEY') {
      continue;
    }
    const { winner } = decision;
    if (!conflict.members.some((member) => refKey(member.ref) === refKey(winner))) {
      invalid.add(conflict.id);
      continue;
    }
    for (const { ref } of conflict.members) {
      if (ref.id === winner.id) {
        continue;
      }
      const existing = aliases.get(refKey(ref));
      if (existing !== undefined && existing.to !== winner.id) {
        invalid.add(conflict.id);
        invalid.add(existing.conflictId);
      } else {
        aliases.set(refKey(ref), {
          root: ref.root,
          from: ref.id,
          to: winner.id,
          conflictId: conflict.id,
        });
      }
    }
  }
  for (const alias of aliases.values()) {
    if (terminalOf(aliases, alias.root, alias.from) === null) {
      invalid.add(alias.conflictId);
    }
  }
  return aliases;
}

/** The id that survives after following aliases from `id`; `null` on a cycle. */
function terminalOf(aliases: Aliases, root: string, id: string): string | null {
  const seen = new Set<string>();
  let current = id;
  for (let alias = aliases.get(refKey({ root, id: current })); alias !== undefined;) {
    if (seen.has(current)) {
      return null;
    }
    seen.add(current);
    current = alias.to;
    alias = aliases.get(refKey({ root, id: current }));
  }
  return current;
}

function matters(
  conflict: MergeConflict,
  decisions: ReadonlyMap<string, MergeDecision>,
  aliases: Aliases,
): boolean {
  if (conflict.kind === 'VERSIONS') {
    return !aliases.has(refKey(conflict.ref));
  }
  if (decisions.get(conflict.id)?.kind === 'SAME_RECORD') {
    return true;
  }
  const survivors = new Set(
    conflict.members.map((member) => terminalOf(aliases, member.ref.root, member.ref.id)),
  );
  return survivors.size >= 2;
}

function keyColumns(
  conflict: UniqueKeyConflict,
  descriptors: readonly AggregateDescriptor[],
): readonly string[] {
  const key = descriptors
    .find((descriptor) => descriptor.root === conflict.root)
    ?.uniqueKeys.find((candidate) => candidate.name === conflict.keyName);
  return key?.columns ?? [];
}

function validDistinct(
  decision: Extract<MergeDecision, { kind: 'DISTINCT' }>,
  conflict: UniqueKeyConflict,
  descriptors: readonly AggregateDescriptor[],
  alive: (ref: AggregateRef) => boolean,
): boolean {
  const columns = keyColumns(conflict, descriptors);
  const seen = new Set<string>();
  return decision.newKeyValues.every(({ ref, values }) => {
    const known =
      conflict.members.some((member) => refKey(member.ref) === refKey(ref)) && alive(ref);
    const fresh = !seen.has(refKey(ref));
    seen.add(refKey(ref));
    return known && fresh && values.length === columns.length;
  });
}

/** New key columns per aggregate, taken from the «different records» decisions that matter. */
function keyOverrides(
  mattering: readonly MergeConflict[],
  decisions: ReadonlyMap<string, MergeDecision>,
  descriptors: readonly AggregateDescriptor[],
): ReadonlyMap<string, Readonly<Record<string, SqlValue>>> {
  const overrides = new Map<string, Record<string, SqlValue>>();
  for (const conflict of mattering) {
    const decision = decisions.get(conflict.id);
    if (decision?.kind !== 'DISTINCT' || conflict.kind !== 'UNIQUE_KEY') {
      continue;
    }
    const columns = keyColumns(conflict, descriptors);
    for (const { ref, values } of decision.newKeyValues) {
      const columnsToValues = overrides.get(refKey(ref)) ?? {};
      columns.forEach((column, position) => {
        columnsToValues[column] = values[position]!;
      });
      overrides.set(refKey(ref), columnsToValues);
    }
  }
  return overrides;
}

function withKeyValues(
  rows: MergeRows,
  root: string,
  values: Readonly<Record<string, SqlValue>>,
): MergeRows {
  return { ...rows, [root]: [{ ...rows[root]![0]!, ...values }] };
}

function chooseVersion(
  versions: readonly AggregateVersion[],
  decision: MergeDecision | undefined,
): AggregateVersion {
  if (versions.length === 1 || decision?.kind !== 'VERSION') {
    return versions[0]!;
  }
  return versions.find((version) => version.sourceIds.includes(decision.sourceId))!;
}

/** Whether the surviving members of a collision still share a key value after the chosen versions and new values. */
function collides(
  conflict: UniqueKeyConflict,
  descriptors: readonly AggregateDescriptor[],
  finalRoots: ReadonlyMap<string, MergeRow>,
  alive: (ref: AggregateRef) => boolean,
): boolean {
  const columns = keyColumns(conflict, descriptors);
  const seen = new Set<string>();
  for (const { ref } of conflict.members) {
    const row = finalRoots.get(refKey(ref));
    if (row === undefined || !alive(ref)) {
      continue;
    }
    const values = columns.map((column) => row[column] ?? null);
    if (values.some((value) => value === null)) {
      continue;
    }
    const text = JSON.stringify(values);
    if (seen.has(text)) {
      return true;
    }
    seen.add(text);
  }
  return false;
}
