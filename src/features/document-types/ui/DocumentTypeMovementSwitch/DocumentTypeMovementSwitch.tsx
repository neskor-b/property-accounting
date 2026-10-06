import { App as AntdApp, Card, Flex, Space, Switch, Typography } from 'antd';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { InfoHint } from '../../../../renderer/lib/components';
import { documentTypeBasisHint } from '../../model/document-type-basis';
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
          Підстава операції
          <InfoHint text={documentTypeBasisHint} />
        </Flex>
      }
    >
      <Space direction="vertical" size="small">
        <Space>
          <Switch
            aria-label="Може бути підставою операції"
            checked={documentType.causesMovement}
            loading={movement.isPending}
            onChange={(causesMovement) =>
              void movement
                .mutateAsync({ documentTypeId: documentType.id, causesMovement })
                .catch((error: unknown) =>
                  notification.error(
                    failureNotification(error, 'Не вдалося змінити можливість використання як підстави операції'),
                  ),
                )
            }
          />
          <Typography.Text>Може бути підставою операції</Typography.Text>
        </Space>
        <Typography.Text type="secondary">
          Вимкнути цю можливість не можна, якщо документ цього типу вже є підставою проведеної операції.
        </Typography.Text>
      </Space>
    </Card>
  );
}
