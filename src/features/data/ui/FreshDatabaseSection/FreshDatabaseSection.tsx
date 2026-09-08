import { useEffect, useMemo } from 'react';
import { Alert, Button, Card, Flex, Popconfirm, Typography } from 'antd';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateDatabaseMutation } from '../../api/data-api';
import { replacementOutcomeOf, type ReplacementOutcome } from '../../model/replacement-outcome';

type FreshDatabaseSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function FreshDatabaseSection({ onReplacementFinished }: FreshDatabaseSectionProps) {
  const createDatabase = useCreateDatabaseMutation();
  const failure = publicErrorOf(createDatabase.error, 'Не вдалося створити нову базу');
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

  return (
    <Card id="fresh-database" title="Нова база">
      <Flex vertical gap="small" align="flex-start">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Нова база починається порожньою: без майна, документів і операцій. Перед заміною
          застосунок збереже аварійну копію поточної бази поруч із робочою.
        </Typography.Paragraph>
        <Popconfirm
          title="Почати з нової бази?"
          description="Поточні дані буде замінено порожньою базою. Повернутись до них можна лише відновленням аварійної копії."
          okText="Створити нову базу"
          cancelText="Скасувати"
          onConfirm={() => createDatabase.mutate()}
        >
          <Button danger loading={createDatabase.isPending}>
            Створити нову базу
          </Button>
        </Popconfirm>
        {failure && failure.code !== 'REPLACEMENT_INTERRUPTED' && (
          <Alert type="error" showIcon title={failure.message} />
        )}
      </Flex>
    </Card>
  );
}
