import { useEffect, useMemo, useState } from 'react';
import { App as AntdApp, Button, Card, Flex, Modal, Typography } from 'antd';
import { InfoHint } from '../../../../renderer/lib/components';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateDatabaseMutation } from '../../api/data-api';
import { replacementOutcomeOf, type ReplacementOutcome } from '../../model/replacement-outcome';

type FreshDatabaseSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function FreshDatabaseSection({ onReplacementFinished }: FreshDatabaseSectionProps) {
  const { notification } = AntdApp.useApp();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const createDatabase = useCreateDatabaseMutation();
  /**
   * `createDatabase.data`/`.error` are the only values TanStack Query keeps
   * referentially stable between renders; `replacementOutcomeOf` always
   * returns a new object, so building `outcome` straight from it on every
   * render would retrigger the effect below forever.
   */
  const outcome = useMemo(
    () =>
      replacementOutcomeOf({
        value: createDatabase.data,
        error: publicErrorOf(createDatabase.error, 'Не вдалося створити нову базу'),
      }),
    [createDatabase.data, createDatabase.error],
  );

  useEffect(() => {
    if (outcome) {
      onReplacementFinished(outcome);
    }
  }, [outcome, onReplacementFinished]);

  async function createFreshDatabase(createBackup: boolean): Promise<void> {
    try {
      await createDatabase.mutateAsync(createBackup);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити нову базу');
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
        open={confirmOpen && !outcome}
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
