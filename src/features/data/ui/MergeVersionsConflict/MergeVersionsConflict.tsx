import { Card, Flex, Radio, Tag, Typography } from 'antd';
import type {
  MergeAnalysisDto,
  MergeConflictDto,
  MergeDecisionDto,
} from '../../../../shared/data-merge/contract';
import {
  mergeColumnLabel,
  mergeConflictTitle,
  mergeRootLabel,
  mergeSourcesLabel,
  mergeValueText,
} from '../../model/merge-copy';

type VersionsConflict = Extract<MergeConflictDto, { readonly kind: 'VERSIONS' }>;

type MergeVersionsConflictProps = {
  readonly conflict: VersionsConflict;
  readonly analysis: MergeAnalysisDto;
  readonly choice: MergeDecisionDto | undefined;
  /** The record was merged into another by a «same record» answer: nothing to choose. */
  readonly moot: boolean;
  readonly onChoose: (decision: MergeDecisionDto) => void;
};

/** The source that stands for a version when it is chosen: the working database if it holds it. */
function representativeSource(sourceIds: readonly string[]): string {
  return sourceIds.includes('WORKING') ? 'WORKING' : sourceIds[0]!;
}

/** One record that exists in several versions: the user picks the version to keep, whole. */
export function MergeVersionsConflict({
  conflict,
  analysis,
  choice,
  moot,
  onChoose,
}: MergeVersionsConflictProps) {
  const title = mergeConflictTitle(conflict);
  const selected =
    choice?.kind === 'VERSION'
      ? conflict.versions.findIndex((version) => version.sourceIds.includes(choice.sourceId))
      : -1;

  return (
    <Card
      size="small"
      title={
        <Flex gap="small" align="center" wrap>
          <Typography.Text strong>{title}</Typography.Text>
          <Tag>{mergeRootLabel(conflict.ref.root)}</Tag>
        </Flex>
      }
    >
      {moot ? (
        <Typography.Text type="secondary">
          Вирішувати не потрібно: цей запис обʼєднано з іншим.
        </Typography.Text>
      ) : (
        <Radio.Group
          aria-label={`Версія для «${title}»`}
          value={selected === -1 ? undefined : selected}
          onChange={(event) =>
            onChoose({
              kind: 'VERSION',
              conflictId: conflict.id,
              sourceId: representativeSource(
                conflict.versions[event.target.value as number]!.sourceIds,
              ),
            })
          }
        >
          <Flex vertical gap="small">
            {conflict.versions.map((version, position) => (
              <Radio key={version.sourceIds.join('|')} value={position}>
                <Flex vertical>
                  <Flex gap="small" align="center" wrap>
                    <Typography.Text>
                      {mergeSourcesLabel(analysis, version.sourceIds)}
                    </Typography.Text>
                    {conflict.suggestedSourceId !== null &&
                      version.sourceIds.includes(conflict.suggestedSourceId) && (
                        <Tag color="blue">Запропоновано: новіша дата зміни</Tag>
                      )}
                  </Flex>
                  <Typography.Text type="secondary">
                    {conflict.differingColumns
                      .map(
                        (column) =>
                          `${mergeColumnLabel(column)}: ${mergeValueText(version.rootRow[column])}`,
                      )
                      .join(' · ')}
                    {conflict.childrenDiffer && ' · відрізняються звʼязані рядки'}
                  </Typography.Text>
                </Flex>
              </Radio>
            ))}
          </Flex>
        </Radio.Group>
      )}
    </Card>
  );
}
