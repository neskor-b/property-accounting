import { useEffect, useMemo } from 'react';
import { Alert, Button, Card, Flex, Popconfirm, Typography } from 'antd';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateBackupMutation, useRestoreBackupMutation } from '../../api/data-api';
import { replacementOutcomeOf, type ReplacementOutcome } from '../../model/replacement-outcome';

function megabytes(byteLength: number): string {
  return `${(byteLength / (1024 * 1024)).toFixed(2)} МБ`;
}

type BackupSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function BackupSection({ onReplacementFinished }: BackupSectionProps) {
  const backup = useCreateBackupMutation();
  const failure = publicErrorOf(backup.error, 'Не вдалося створити резервну копію');
  const created = backup.data?.status === 'CREATED' ? backup.data : null;

  const restore = useRestoreBackupMutation();
  const restoreFailure = publicErrorOf(restore.error, 'Не вдалося відновити резервну копію');
  /**
   * `restore.data`/`restore.error` are the only values TanStack Query keeps
   * referentially stable between renders; `replacementOutcomeOf` always
   * returns a new object, so building `restoreOutcome` straight from it on
   * every render would retrigger the effect below forever.
   */
  const restoreOutcome = useMemo(
    () =>
      replacementOutcomeOf({
        value: restore.data,
        error: publicErrorOf(restore.error, 'Не вдалося відновити резервну копію'),
      }),
    [restore.data, restore.error],
  );

  useEffect(() => {
    if (restoreOutcome) {
      onReplacementFinished(restoreOutcome);
    }
  }, [restoreOutcome, onReplacementFinished]);

  return (
    <Card id="backup" title="Резервна копія">
      <Flex vertical gap="small" align="flex-start">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Копія містить і дані обліку, і всю конфігурацію: типи операцій, типи документів,
          статуси й довідники. Один файл, який відкривається на macOS і на Windows.
        </Typography.Paragraph>
        <Flex gap="small">
          <Button
            type="primary"
            loading={backup.isPending}
            onClick={() => backup.mutate()}
          >
            Створити резервну копію
          </Button>
          <Popconfirm
            title="Відновити базу з резервної копії?"
            description="Поточні дані буде замінено вмістом копії. Перед заміною застосунок збереже аварійну копію поточної бази поруч із робочою."
            okText="Відновити"
            cancelText="Скасувати"
            onConfirm={() => restore.mutate()}
          >
            <Button loading={restore.isPending}>Відновити з копії</Button>
          </Popconfirm>
        </Flex>
        {created && (
          <Alert
            type="success"
            showIcon
            title="Резервну копію створено"
            description={`${created.path} · ${megabytes(created.byteLength)}`}
          />
        )}
        {failure && (
          <Alert
            type="error"
            showIcon
            title={failure.message}
            description={
              failure.code === 'BACKUP_SNAPSHOT_CORRUPT'
                ? 'Поки цілісність бази порушена, копія не створюється: пошкоджена копія гірша за відсутню. Файл робочої бази можна зберегти вручну — його шлях і кнопка «Показати в теці» вище, у розділі «Робоча база».'
                : undefined
            }
          />
        )}
        {restoreFailure && restoreFailure.code !== 'REPLACEMENT_INTERRUPTED' && (
          <Alert
            type="error"
            showIcon
            title={restoreFailure.message}
            description={
              restoreFailure.code === 'RESTORE_SCHEMA_MISMATCH'
                ? 'Почати з порожньої бази можна в розділі «Нова база» нижче.'
                : undefined
            }
          />
        )}
      </Flex>
    </Card>
  );
}
