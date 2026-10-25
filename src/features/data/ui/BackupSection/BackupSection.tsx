import { App as AntdApp, Button, Card, Flex, Popconfirm, Typography } from 'antd';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateBackupMutation, useRestoreBackupMutation } from '../../api/data-api';
import { replacementOutcomeOf, type ReplacementOutcome } from '../../model/replacement-outcome';

function megabytes(byteLength: number): string {
  return `${(byteLength / (1024 * 1024)).toFixed(2)} МБ`;
}

type BackupSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function BackupSection({ onReplacementFinished }: BackupSectionProps) {
  const { notification } = AntdApp.useApp();
  const backup = useCreateBackupMutation();
  const restore = useRestoreBackupMutation();

  async function createBackup(): Promise<void> {
    try {
      const outcome = await backup.mutateAsync(null);
      if (outcome.status === 'CREATED') {
        notification.success({
          message: 'Резервну копію створено',
          description: `${outcome.path} · ${megabytes(outcome.byteLength)}`,
        });
      }
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити резервну копію');
      notification.error({
        ...failureNotification(error, 'Не вдалося створити резервну копію'),
        description:
          failure?.code === 'BACKUP_SNAPSHOT_CORRUPT'
            ? 'Поки цілісність бази порушена, копія не створюється. Файл робочої бази можна зберегти вручну через розділ «Робоча база».'
            : failure?.message,
      });
    }
  }

  async function restoreBackup(): Promise<void> {
    try {
      const result = await restore.mutateAsync({ createBackup: false, suggestedDirectory: null });
      const outcome = replacementOutcomeOf({ value: result, error: null });
      if (outcome) onReplacementFinished(outcome);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося відновити резервну копію');
      const outcome = replacementOutcomeOf({ value: undefined, error: failure });
      if (outcome) onReplacementFinished(outcome);
      if (failure?.code === 'REPLACEMENT_INTERRUPTED') return;
      notification.error({
        ...failureNotification(error, 'Не вдалося відновити резервну копію'),
        description:
          failure?.code === 'RESTORE_SCHEMA_MISMATCH'
            ? `${failure.message} Почати з порожньої бази можна в розділі «Нова база».`
            : failure?.message,
      });
    }
  }

  return (
    <Card id="backup" title="Резервна копія">
      <Flex vertical gap="small" align="flex-start">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Копія містить і дані обліку, і всю конфігурацію: типи операцій, типи документів, статуси й
          довідники. Один файл, який відкривається на macOS і на Windows.
        </Typography.Paragraph>
        <Flex gap="small">
          <Button type="primary" loading={backup.isPending} onClick={() => void createBackup()}>
            Створити резервну копію
          </Button>
          <Popconfirm
            title="Відновити базу з резервної копії?"
            description="Поточні дані буде замінено вмістом копії. Перед заміною застосунок збереже аварійну копію поточної бази поруч із робочою."
            okText="Відновити"
            cancelText="Скасувати"
            onConfirm={() => void restoreBackup()}
          >
            <Button loading={restore.isPending}>Відновити з копії</Button>
          </Popconfirm>
        </Flex>
      </Flex>
    </Card>
  );
}
