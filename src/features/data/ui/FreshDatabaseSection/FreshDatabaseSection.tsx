import { App as AntdApp, Button, Card, Flex, Typography } from 'antd';
import { InfoHint } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateDatabaseMutation } from '../../api/data-api';
import { useBackupGuard } from '../../model/backup-guard';
import { replacementOutcomeOf, type ReplacementOutcome } from '../../model/replacement-outcome';

type FreshDatabaseSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function FreshDatabaseSection({ onReplacementFinished }: FreshDatabaseSectionProps) {
  const { notification } = AntdApp.useApp();
  const createDatabase = useCreateDatabaseMutation();
  const { guard } = useBackupGuard();

  function finishReplacement(outcome: ReplacementOutcome | null): void {
    if (outcome) onReplacementFinished(outcome);
  }

  async function createFreshDatabase(createBackup: boolean): Promise<void> {
    try {
      const result = await createDatabase.mutateAsync({ createBackup });
      finishReplacement(replacementOutcomeOf({ value: result, error: null }));
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити нову базу');
      finishReplacement(replacementOutcomeOf({ value: undefined, error: failure }));
      if (failure?.code !== 'REPLACEMENT_INTERRUPTED') {
        notification.error(failureNotification(error, 'Не вдалося створити нову базу'));
      }
    }
  }

  return (
    <Card
      id="fresh-database"
      title={
        <Flex align="center" gap={6}>
          Нова база
          <InfoHint text="Замінює робочу базу порожньою. Поточні дані лишаються тільки в резервній копії, тому копію варто зробити до заміни." />
        </Flex>
      }
    >
      <Flex vertical gap="small" align="flex-start">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Нова база починається порожньою: без майна, документів і операцій. Поточні дані буде
          видалено.
        </Typography.Paragraph>
        <Button
          danger
          loading={createDatabase.isPending}
          onClick={() =>
            void guard({
              reason: 'NEW_DATABASE',
              run: ({ createBackup }) => createFreshDatabase(createBackup),
            })
          }
        >
          Створити нову базу
        </Button>
      </Flex>
    </Card>
  );
}
