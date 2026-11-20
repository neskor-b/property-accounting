import { Alert, Button, Card, Flex, Table, Typography } from 'antd';
import type { MergeSourceDto } from '../../../../shared/data-merge/contract';
import { formatDateTime } from '../../../../renderer/lib/format-date';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { MERGE_DELETIONS_NOTE } from '../../model/merge-copy';
import { useBackupGuard } from '../../model/backup-guard';
import { useMergeWizard } from '../../model/merge-wizard';
import { MergeConflictList } from '../MergeConflictList';
import { MergeResultModal } from '../MergeResultModal';

const sourceColumns = [
  {
    title: 'Файл',
    dataIndex: 'fileName',
    key: 'fileName',
    render: (fileName: string, source: MergeSourceDto) => (
      <Typography.Text title={source.path}>{fileName}</Typography.Text>
    ),
  },
  {
    title: 'Створена',
    dataIndex: 'createdAt',
    key: 'createdAt',
    render: (createdAt: string) => formatDateTime(createdAt),
  },
  { title: 'Нове', dataIndex: 'fresh', key: 'fresh' },
  { title: 'Ідентичне', dataIndex: 'identical', key: 'identical' },
  { title: 'Конфліктів', dataIndex: 'conflicting', key: 'conflicting' },
];

/**
 * Merging backup copies into the working database: choose files, see what is new and what
 * conflicts, answer every conflict, apply after the backup question. The deletion limit is stated
 * wherever the user decides.
 */
export function MergeSection() {
  const wizard = useMergeWizard();
  const { guard } = useBackupGuard();
  const { state } = wizard;

  return (
    <Card id="merge" title="Обʼєднання копій">
      <Flex vertical gap="middle" align="flex-start">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Вносить у робочу базу вміст кількох резервних копій, наприклад від різних діловодів: нові
          записи додаються, а де копії розходяться, ви самі обираєте версію.
        </Typography.Paragraph>
        <Typography.Text type="secondary">{MERGE_DELETIONS_NOTE}</Typography.Text>

        {state.status !== 'ANALYSED' && (
          <Button type="primary" loading={wizard.isBusy} onClick={() => void wizard.pickSources()}>
            Обрати копії…
          </Button>
        )}

        {state.status === 'ANALYSED' && (
          <Flex vertical gap="middle" style={{ width: '100%' }}>
            <Table
              size="small"
              pagination={false}
              rowKey="path"
              columns={sourceColumns}
              dataSource={[...state.analysis.sources]}
              aria-label="Обрані копії"
            />

            {state.analysis.warnings.map((warning) => (
              <Alert
                key={warning.refs.map((ref) => ref.id).join('|')}
                type="warning"
                showIcon
                title={`Можливий дубль документа: ${formatUkrainianCount(warning.refs.length, {
                  one: 'запис',
                  few: 'записи',
                  many: 'записів',
                  other: 'запису',
                })} з однаковим типом, номером і датою`}
              />
            ))}

            {state.analysis.nothingNew ? (
              <Alert type="info" showIcon title="У вибраних копіях немає нічого нового" />
            ) : (
              <MergeConflictList
                analysis={state.analysis}
                choices={state.choices}
                moot={wizard.moot}
                onChoose={wizard.choose}
                onAcceptSuggestions={wizard.acceptSuggestions}
              />
            )}

            <Flex gap="small" align="center" wrap>
              {!state.analysis.nothingNew && (
                <Button
                  type="primary"
                  loading={wizard.isBusy}
                  disabled={wizard.unresolved.length > 0}
                  onClick={() => void guard({ reason: 'BACKUP_MERGE', run: () => wizard.apply() })}
                >
                  Обʼєднати
                </Button>
              )}
              <Button disabled={wizard.isBusy} onClick={() => void wizard.pickSources()}>
                Обрати інші копії…
              </Button>
              <Button disabled={wizard.isBusy} onClick={wizard.reset}>
                Скасувати
              </Button>
              {wizard.unresolved.length > 0 && (
                <Typography.Text type="secondary">
                  Лишилось вирішити: {wizard.unresolved.length}
                </Typography.Text>
              )}
            </Flex>
          </Flex>
        )}

        {state.status === 'MERGED' && (
          <MergeResultModal receipt={state.receipt} onClose={wizard.reset} />
        )}
      </Flex>
    </Card>
  );
}
