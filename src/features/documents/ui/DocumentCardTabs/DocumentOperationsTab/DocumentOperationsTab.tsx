import { Card, Empty, Flex, Typography } from 'antd';
import { formatQuantity } from '../../../../../renderer/lib/utils';
import type { useDocumentCardQuery } from '../../../api/document-api';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentOperationsTabProps {
  document: DocumentCardData;
}

export function DocumentOperationsTab({ document }: DocumentOperationsTabProps) {
  if (document.linkedOperations.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Пов'язаних операцій немає" />;
  }

  return (
    <Flex vertical gap="middle">
      {document.linkedOperations.map((operation) => (
        <Card
          key={operation.id}
          type="inner"
          size="small"
          title={operation.operationTypeName}
          extra={<Typography.Text type="secondary">{operation.operationDate}</Typography.Text>}
        >
          <Flex vertical gap="small">
            {operation.lines.map((line) => (
              <Flex
                key={line.inventoryItemId}
                justify="space-between"
                align="center"
                gap="middle"
                wrap
              >
                <div>
                  <Typography.Text strong>{line.inventoryName}</Typography.Text>
                  <Typography.Text type="secondary" style={{ display: 'block' }}>
                    Інв. № {line.inventoryNumber}
                  </Typography.Text>
                </div>

                <Typography.Text>{formatQuantity(line.quantityMilli, line.unit)}</Typography.Text>
              </Flex>
            ))}
          </Flex>
        </Card>
      ))}
    </Flex>
  );
}
