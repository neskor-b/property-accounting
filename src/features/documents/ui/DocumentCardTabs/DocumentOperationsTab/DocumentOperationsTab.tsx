import { Link } from '@tanstack/react-router';
import { Card, Empty, Flex, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { formatQuantity } from '../../../../../renderer/lib/utils';
import type { useDocumentCardQuery } from '../../../api/document-api';
import styles from './DocumentOperationsTab.module.css';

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
          title={
            <Flex align="center" gap="small" wrap>
              <Link
                to="/operations/$operationId"
                params={{ operationId: operation.id }}
                className={styles.operationLink}
              >
                {operation.operationTypeName}
              </Link>
              {operation.state === 'POSTED' ? (
                <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
              ) : (
                <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>
              )}
            </Flex>
          }
          extra={
            <Typography.Text type="secondary">
              {dayjs(operation.operationDate).format('DD.MM.YYYY')}
            </Typography.Text>
          }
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
                  <Link
                    to="/inventory/$inventoryId"
                    params={{ inventoryId: line.inventoryItemId }}
                    className={styles.inventoryNumber}
                  >
                    Інв. № {line.inventoryNumber}
                  </Link>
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
