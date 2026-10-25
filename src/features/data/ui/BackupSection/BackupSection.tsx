import { App as AntdApp, Button, Card, Flex, Typography } from 'antd';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useRestoreBackupMutation } from '../../api/data-api';
import { useBackupGuard } from '../../model/backup-guard';
import { replacementOutcomeOf, type ReplacementOutcome } from '../../model/replacement-outcome';
import { useCreateBackupAction } from '../../model/use-create-backup-action';
import { BackupReminderTermField } from '../BackupReminderTermField';

type BackupSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function BackupSection({ onReplacementFinished }: BackupSectionProps) {
  const { notification } = AntdApp.useApp();
  const backup = useCreateBackupAction();
  const restore = useRestoreBackupMutation();
  const { guard } = useBackupGuard();

  async function restoreBackup(createBackup: boolean): Promise<void> {
    try {
      const result = await restore.mutateAsync({ createBackup });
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
          <Button type="primary" loading={backup.isPending} onClick={() => void backup.create()}>
            Створити резервну копію
          </Button>
          <Button
            loading={restore.isPending}
            onClick={() =>
              void guard({
                reason: 'RESTORE',
                run: ({ createBackup }) => restoreBackup(createBackup),
              })
            }
          >
            Відновити з копії
          </Button>
        </Flex>
        <BackupReminderTermField />
      </Flex>
    </Card>
  );
}
