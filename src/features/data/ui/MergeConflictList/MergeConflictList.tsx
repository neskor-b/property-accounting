import { Button, Flex, Typography } from 'antd';
import type {
  MergeAnalysisDto,
  MergeConflictDto,
  MergeDecisionDto,
} from '../../../../shared/data-merge/contract';
import { mergeRootGroupLabel, mergeRootLabel } from '../../model/merge-copy';
import type { MergeChoices } from '../../model/merge-wizard';
import { MergeUniqueKeyConflict } from '../MergeUniqueKeyConflict';
import { MergeVersionsConflict } from '../MergeVersionsConflict';

type MergeConflictListProps = {
  readonly analysis: MergeAnalysisDto;
  readonly choices: MergeChoices;
  readonly moot: ReadonlySet<string>;
  readonly onChoose: (decision: MergeDecisionDto) => void;
  readonly onAcceptSuggestions: () => void;
};

function groupByRoot<Conflict extends MergeConflictDto>(
  conflicts: readonly Conflict[],
  rootOf: (conflict: Conflict) => string,
): ReadonlyMap<string, readonly Conflict[]> {
  const groups = new Map<string, Conflict[]>();
  for (const conflict of conflicts) {
    groups.set(rootOf(conflict), [...(groups.get(rootOf(conflict)) ?? []), conflict]);
  }
  return groups;
}

/**
 * Every conflict of the analysis, grouped by kind and by the kind of record. Each conflict is
 * answered explicitly; the suggestion button fills only the version conflicts that have one.
 */
export function MergeConflictList({
  analysis,
  choices,
  moot,
  onChoose,
  onAcceptSuggestions,
}: MergeConflictListProps) {
  const versions = analysis.conflicts.filter(
    (conflict): conflict is Extract<MergeConflictDto, { readonly kind: 'VERSIONS' }> =>
      conflict.kind === 'VERSIONS',
  );
  const collisions = analysis.conflicts.filter(
    (conflict): conflict is Extract<MergeConflictDto, { readonly kind: 'UNIQUE_KEY' }> =>
      conflict.kind === 'UNIQUE_KEY',
  );
  const suggestible = versions.filter(
    (conflict) =>
      conflict.suggestedSourceId !== null && !choices.has(conflict.id) && !moot.has(conflict.id),
  ).length;

  return (
    <Flex vertical gap="middle">
      {versions.length > 0 && (
        <Flex vertical gap="small">
          <Flex justify="space-between" align="center" wrap gap="small">
            <Typography.Title level={5} style={{ margin: 0 }}>
              Розбіжності версій ({versions.length})
            </Typography.Title>
            <Button disabled={suggestible === 0} onClick={onAcceptSuggestions}>
              Прийняти запропоновані версії ({suggestible})
            </Button>
          </Flex>
          {[...groupByRoot(versions, (conflict) => conflict.ref.root)].map(([root, group]) => (
            <Flex
              key={root}
              vertical
              gap="small"
              role="group"
              aria-label={mergeRootGroupLabel(root)}
            >
              <Typography.Text type="secondary">{mergeRootGroupLabel(root)}</Typography.Text>
              {group.map((conflict) => (
                <MergeVersionsConflict
                  key={conflict.id}
                  conflict={conflict}
                  analysis={analysis}
                  choice={choices.get(conflict.id)}
                  moot={moot.has(conflict.id)}
                  onChoose={onChoose}
                />
              ))}
            </Flex>
          ))}
        </Flex>
      )}

      {collisions.length > 0 && (
        <Flex vertical gap="small">
          <Typography.Title level={5} style={{ margin: 0 }}>
            Колізії ключів ({collisions.length})
          </Typography.Title>
          {[...groupByRoot(collisions, (conflict) => conflict.root)].map(([root, group]) => (
            <Flex key={root} vertical gap="small" role="group" aria-label={mergeRootLabel(root)}>
              <Typography.Text type="secondary">{mergeRootGroupLabel(root)}</Typography.Text>
              {group.map((conflict) => (
                <MergeUniqueKeyConflict
                  key={conflict.id}
                  conflict={conflict}
                  analysis={analysis}
                  choice={choices.get(conflict.id)}
                  moot={moot.has(conflict.id)}
                  onChoose={onChoose}
                />
              ))}
            </Flex>
          ))}
        </Flex>
      )}
    </Flex>
  );
}
