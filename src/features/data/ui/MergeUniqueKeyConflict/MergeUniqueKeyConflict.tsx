import { Card, Flex, Input, Radio, Select, Tag, Typography } from 'antd';
import type {
  MergeAnalysisDto,
  MergeConflictDto,
  MergeDecisionDto,
} from '../../../../shared/data-merge/contract';
import {
  mergeColumnLabel,
  mergeEntityTitle,
  mergeRootLabel,
  mergeSourcesLabel,
  mergeValueText,
} from '../../model/merge-copy';

type UniqueKeyConflict = Extract<MergeConflictDto, { readonly kind: 'UNIQUE_KEY' }>;
type Member = UniqueKeyConflict['members'][number];

type MergeUniqueKeyConflictProps = {
  readonly conflict: UniqueKeyConflict;
  readonly analysis: MergeAnalysisDto;
  readonly choice: MergeDecisionDto | undefined;
  /** An earlier «same record» answer left a single record: nothing to choose. */
  readonly moot: boolean;
  readonly onChoose: (decision: MergeDecisionDto) => void;
};

function memberTitle(member: Member): string {
  return mergeEntityTitle(member.versions[0]!.rootRow);
}

function memberSources(member: Member, analysis: MergeAnalysisDto): string {
  return mergeSourcesLabel(analysis, [
    ...new Set(member.versions.flatMap((version) => version.sourceIds)),
  ]);
}

/** The record kept when the user says «same record» without picking: the one the working database has. */
function defaultWinner(conflict: UniqueKeyConflict): Member['ref'] {
  const inWorking = conflict.members.find((member) =>
    member.versions.some((version) => version.sourceIds.includes('WORKING')),
  );
  return (inWorking ?? conflict.members[0]!).ref;
}

/**
 * Different records that carry the same unique key. «Same record» keeps one of them and redirects
 * the references to the other; «different records» gives one of them a new key value.
 */
export function MergeUniqueKeyConflict({
  conflict,
  analysis,
  choice,
  moot,
  onChoose,
}: MergeUniqueKeyConflictProps) {
  const key = conflict.keyColumns.map(mergeColumnLabel).join(', ');
  const title = `${mergeRootLabel(conflict.root)}: ${key} = ${conflict.values.map(mergeValueText).join(', ')}`;
  const changed = choice?.kind === 'DISTINCT' ? choice.newKeyValues[0] : undefined;

  function chooseKind(kind: 'SAME_RECORD' | 'DISTINCT'): void {
    onChoose(
      kind === 'SAME_RECORD'
        ? { kind, conflictId: conflict.id, winner: defaultWinner(conflict) }
        : { kind, conflictId: conflict.id, newKeyValues: [] },
    );
  }

  return (
    <Card
      size="small"
      title={
        <Flex gap="small" align="center" wrap>
          <Typography.Text strong>{title}</Typography.Text>
          <Tag color="orange">Колізія ключа</Tag>
        </Flex>
      }
    >
      {moot ? (
        <Typography.Text type="secondary">
          Вирішувати не потрібно: ці записи вже обʼєднано.
        </Typography.Text>
      ) : (
        <Flex vertical gap="small">
          <Flex vertical>
            {conflict.members.map((member) => (
              <Typography.Text key={member.ref.id} type="secondary">
                {memberTitle(member)} · {memberSources(member, analysis)}
              </Typography.Text>
            ))}
          </Flex>
          <Radio.Group
            aria-label={`Що це за записи: «${title}»`}
            value={choice?.kind}
            onChange={(event) => chooseKind(event.target.value as 'SAME_RECORD' | 'DISTINCT')}
          >
            <Flex vertical gap={4}>
              <Radio value="SAME_RECORD">Це той самий запис</Radio>
              <Radio value="DISTINCT">Різні записи</Radio>
            </Flex>
          </Radio.Group>

          {choice?.kind === 'SAME_RECORD' && (
            <Radio.Group
              aria-label="Який запис лишити"
              value={choice.winner.id}
              onChange={(event) =>
                onChoose({
                  kind: 'SAME_RECORD',
                  conflictId: conflict.id,
                  winner: { root: conflict.root, id: event.target.value as string },
                })
              }
            >
              <Flex vertical gap={4}>
                {conflict.members.map((member) => (
                  <Radio key={member.ref.id} value={member.ref.id}>
                    Лишити: {memberTitle(member)} ({memberSources(member, analysis)})
                  </Radio>
                ))}
              </Flex>
            </Radio.Group>
          )}

          {choice?.kind === 'DISTINCT' && (
            <Flex gap="small" wrap align="center">
              <Select
                aria-label="Якому запису дати нове значення"
                placeholder="Якому запису змінити ключ"
                style={{ minWidth: 260 }}
                value={changed?.ref.id}
                options={conflict.members.map((member) => ({
                  value: member.ref.id,
                  label: `${memberTitle(member)} (${memberSources(member, analysis)})`,
                }))}
                onChange={(id) =>
                  onChoose({
                    kind: 'DISTINCT',
                    conflictId: conflict.id,
                    newKeyValues: [
                      {
                        ref: { root: conflict.root, id },
                        values: conflict.keyColumns.map(() => ''),
                      },
                    ],
                  })
                }
              />
              {changed !== undefined &&
                conflict.keyColumns.map((column, position) => (
                  <Input
                    key={column}
                    aria-label={`Нове значення: ${mergeColumnLabel(column)}`}
                    placeholder={`Нове значення: ${mergeColumnLabel(column).toLowerCase()}`}
                    style={{ width: 240 }}
                    value={String(changed.values[position] ?? '')}
                    onChange={(event) =>
                      onChoose({
                        kind: 'DISTINCT',
                        conflictId: conflict.id,
                        newKeyValues: [
                          {
                            ref: changed.ref,
                            values: changed.values.map((value, index) =>
                              index === position ? event.target.value : value,
                            ),
                          },
                        ],
                      })
                    }
                  />
                ))}
            </Flex>
          )}
        </Flex>
      )}
    </Card>
  );
}
