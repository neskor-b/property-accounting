import { useState } from 'react';
import { App as AntdApp, Button, Card, Flex, Modal, Typography } from 'antd';
import { InfoHint } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateDatabaseMutation } from '../../api/data-api';
import { replacementOutcomeOf, type ReplacementOutcome } from '../../model/replacement-outcome';

type FreshDatabaseSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function FreshDatabaseSection({ onReplacementFinished }: FreshDatabaseSectionProps) {
  const { notification } = AntdApp.useApp();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const createDatabase = useCreateDatabaseMutation();

  function finishReplacement(outcome: ReplacementOutcome | null): void {
    if (!outcome) return;
    setConfirmOpen(false);
    onReplacementFinished(outcome);
  }

  async function createFreshDatabase(createBackup: boolean): Promise<void> {
    try {
      const result = await createDatabase.mutateAsync({ createBackup, suggestedDirectory: null });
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
        <Button danger onClick={() => setConfirmOpen(true)}>
          Створити нову базу
        </Button>
      </Flex>
      <Modal
        open={confirmOpen}
        title="Створити резервну копію перед новою базою?"
        onCancel={() => setConfirmOpen(false)}
        footer={
          <Flex justify="end" gap="small">
            <Button disabled={createDatabase.isPending} onClick={() => setConfirmOpen(false)}>
              Скасувати
            </Button>
            <Button
              loading={createDatabase.isPending}
              onClick={() => void createFreshDatabase(false)}
            >
              Ні, не потрібно
            </Button>
            <Button
              type="primary"
              loading={createDatabase.isPending}
              onClick={() => void createFreshDatabase(true)}
            >
              Так, обрати місце
            </Button>
          </Flex>
        }
      >
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Поточні дані буде замінено порожньою базою. Повернутись до них можна лише з резервної
          копії.
        </Typography.Paragraph>
      </Modal>
    </Card>
  );
}
