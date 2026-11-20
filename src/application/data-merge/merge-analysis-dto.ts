import type {
  AggregateDescriptor,
  AggregateVersion,
  MergeRow,
  SqlValue,
} from '../../domain/data-merge/merge-model';
import type { MergePlan, MergeWarning } from '../../domain/data-merge/plan-merge';
import type {
  MergeAnalysisDto,
  MergeConflictDto,
  MergeRowDto,
  MergeValueDto,
  MergeVersionDto,
  MergeWarningDto,
} from '../../shared/data-merge/contract';
import type { LoadedMergeSource } from './ports';

/**
 * Describes a merge plan for the screen. A BLOB becomes the text «файл, N байт»
 * and never leaves as bytes. A conflict's versions carry the root row only; the
 * child rows stay on the main side and are signalled by `childrenDiffer`.
 */
export function toMergeAnalysisDto(input: {
  readonly plan: MergePlan;
  readonly copies: readonly LoadedMergeSource[];
  readonly descriptors: readonly AggregateDescriptor[];
}): MergeAnalysisDto {
  const tallies = new Map(input.plan.perSource.map((tally) => [tally.sourceId, tally]));
  const sources = input.copies.map((copy) => {
    const tally = tallies.get(copy.source.id)!;
    return {
      path: copy.source.id,
      fileName: fileNameOf(copy.source.id),
      checksum: copy.checksum,
      byteLength: copy.byteLength,
      createdAt: copy.createdAt,
      fresh: tally.fresh,
      identical: tally.identical,
      conflicting: tally.conflicting,
    };
  });

  return {
    sources,
    conflicts: input.plan.conflicts.map((conflict): MergeConflictDto => {
      if (conflict.kind === 'VERSIONS') {
        return {
          kind: 'VERSIONS',
          id: conflict.id,
          ref: conflict.ref,
          versions: conflict.versions.map((version) => versionDto(version, conflict.ref.root)),
          differingColumns: conflict.differingColumns,
          childrenDiffer: conflict.childrenDiffer,
          suggestedSourceId: conflict.suggestedSourceId,
        };
      }
      return {
        kind: 'UNIQUE_KEY',
        id: conflict.id,
        root: conflict.root,
        keyName: conflict.keyName,
        keyColumns: keyColumnsOf(input.descriptors, conflict.root, conflict.keyName),
        values: conflict.values.map(valueDto),
        members: conflict.members.map((member) => ({
          ref: member.ref,
          versions: member.versions.map((version) => versionDto(version, conflict.root)),
        })),
      };
    }),
    warnings: input.plan.warnings.map(toMergeWarningDto),
    nothingNew:
      input.plan.conflicts.length === 0 &&
      input.plan.perSource.every((tally) => tally.fresh === 0 && tally.conflicting === 0),
  };
}

export function toMergeWarningDto(warning: MergeWarning): MergeWarningDto {
  return { kind: warning.kind, refs: warning.refs };
}

function fileNameOf(path: string): string {
  return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
}

function keyColumnsOf(
  descriptors: readonly AggregateDescriptor[],
  root: string,
  keyName: string,
): readonly string[] {
  return (
    descriptors
      .find((descriptor) => descriptor.root === root)
      ?.uniqueKeys.find((key) => key.name === keyName)?.columns ?? []
  );
}

function versionDto(version: AggregateVersion, root: string): MergeVersionDto {
  return { sourceIds: version.sourceIds, rootRow: rowDto(version.rows[root]![0]!) };
}

function rowDto(row: MergeRow): MergeRowDto {
  return Object.fromEntries(
    Object.entries(row).map(([column, value]) => [column, valueDto(value)]),
  );
}

function valueDto(value: SqlValue): MergeValueDto {
  return value instanceof Uint8Array ? `файл, ${value.byteLength} байт` : value;
}
