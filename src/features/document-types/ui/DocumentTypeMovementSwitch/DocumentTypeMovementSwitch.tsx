import { App as AntdApp, Card, Flex, Space, Switch, Typography } from 'antd';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { InfoHint } from '../../../../renderer/lib/components';
import { useSetDocumentTypeCausesMovement } from '../../api/document-type-api';

type DocumentTypeMovementSwitchProps = {
  readonly documentType: DocumentTypeDto;
};

export function DocumentTypeMovementSwitch({ documentType }: DocumentTypeMovementSwitchProps) {
  const { notification } = AntdApp.useApp();
  const movement = useSetDocumentTypeCausesMovement();

  return (
    <Card
      title={
        <Flex align="center" gap={6}>
          Рух майна
          <InfoHint text="Позначає, що документ цього типу може бути підставою операції, яка змінює залишки. Заявка, наприклад, ініціює процес, але руху не спричиняє." />
        </Flex>
      }
    >
      <Space direction="vertical" size="small">
        <Space>
          <Switch
            checked={documentType.causesMovement}
            loading={movement.isPending}
            onChange={(causesMovement) =>
              void movement
                .mutateAsync({ documentTypeId: documentType.id, causesMovement })
                .catch((error: unknown) =>
                  notification.error(
                    failureNotification(error, 'Не вдалося змінити ознаку руху'),
                  ),
                )
            }
          />
          <Typography.Text>Документ цього типу спричиняє рух майна</Typography.Text>
        </Space>
        <Typography.Text type="secondary">
          Лише тип, що спричиняє рух, можна вибрати підставою операції. Зняти ознаку в типу, який
          уже був підставою проведеної операції, не можна.
        </Typography.Text>
      </Space>
    </Card>
  );
}
