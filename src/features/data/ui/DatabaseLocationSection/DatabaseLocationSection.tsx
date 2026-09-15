import { App as AntdApp, Button, Card, Flex, Typography } from 'antd';
import { AlertState } from '../../../../renderer/lib/components/AlertState';
import { LoadingState } from '../../../../renderer/lib/components/LoadingState';
import {
  useDatabaseLocationQuery,
  useRevealDatabaseMutation,
} from '../../api/data-api';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';

export function DatabaseLocationSection() {
  const { notification } = AntdApp.useApp();
  const location = useDatabaseLocationQuery();
  const reveal = useRevealDatabaseMutation();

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
              void navigator.clipboard.writeText(path).then(
                () => notification.success({ message: 'Шлях скопійовано' }),
                (error: unknown) =>
                  notification.error(failureNotification(error, 'Не вдалося скопіювати шлях')),
              );
            }}
          >
            Копіювати шлях
          </Button>
          <Button
            loading={reveal.isPending}
            onClick={() =>
              void reveal
                .mutateAsync()
                .catch((error: unknown) =>
                  notification.error(
                    failureNotification(error, 'Не вдалося показати файл бази в теці'),
                  ),
                )
            }
          >
            Показати в теці
          </Button>
        </Flex>
      </Flex>
    </Card>
  );
}
