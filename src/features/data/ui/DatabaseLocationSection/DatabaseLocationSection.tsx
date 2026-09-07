import { useState } from 'react';
import { Button, Card, Flex, Typography } from 'antd';
import { AlertState } from '../../../../renderer/lib/components/AlertState';
import { LoadingState } from '../../../../renderer/lib/components/LoadingState';
import {
  useDatabaseLocationQuery,
  useRevealDatabaseMutation,
} from '../../api/data-api';

export function DatabaseLocationSection() {
  const location = useDatabaseLocationQuery();
  const reveal = useRevealDatabaseMutation();
  const [copied, setCopied] = useState(false);

  if (location.isPending) {
    return <LoadingState description="Визначаємо розташування бази…" />;
  }
  if (location.isError || !location.data) {
    return <AlertState description="Не вдалося визначити розташування бази даних" />;
  }

  const path = location.data.path;

  return (
    <Card id="database-location" title="Робоча база">
      <Flex vertical gap="small" align="flex-start">
        <Typography.Text code copyable={false}>
          {path}
        </Typography.Text>
        <Flex gap="small" wrap>
          <Button
            onClick={() => {
              void navigator.clipboard.writeText(path).then(() => setCopied(true));
            }}
          >
            Копіювати шлях
          </Button>
          <Button loading={reveal.isPending} onClick={() => reveal.mutate()}>
            Показати в теці
          </Button>
        </Flex>
        {copied && <Typography.Text type="success">Шлях скопійовано</Typography.Text>}
        {reveal.isError && (
          <Typography.Text type="danger">Не вдалося показати файл бази в теці</Typography.Text>
        )}
      </Flex>
    </Card>
  );
}
