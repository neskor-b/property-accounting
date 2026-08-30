import { CheckCircleOutlined, FileTextOutlined } from '@ant-design/icons';
import { Empty, Flex, List, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import dayjs from 'dayjs';
import type {
  InventoryCardDto,
  InventoryDocumentDto,
  InventoryOperationDto,
} from '../../../../shared/contracts';
import { formatQuantity } from '../../../../renderer/lib/utils';
import { formatUkrainianCount } from '../../lib/formatUkrainianCount';
import styles from '../InventoryCardTabs.module.css';

type InventoryDocumentsTabProps = {
  readonly documents: InventoryCardDto['documents'];
  readonly operations: InventoryCardDto['operationHistory'];
  readonly unit: string;
};

function relatedOperations(
  documentId: string,
  operations: InventoryCardDto['operationHistory'],
): readonly InventoryOperationDto[] {
  return operations.filter((operation) => operation.documentId === documentId);
}

export function InventoryDocumentsTab({
  documents,
  operations,
  unit,
}: InventoryDocumentsTabProps) {
  if (documents.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Документи відсутні" />;
  }

  const signedCount = documents.filter(({ isSigned }) => isSigned).length;
  const operationCount = documents.reduce((total, document) => total + document.operationCount, 0);
  const columns: ColumnsType<InventoryDocumentDto> = [
    {
      title: 'Документ',
      render: (_: unknown, document) => (
        <div className={styles.documentIdentity}>
          <Typography.Text type="secondary">{document.documentTypeName}</Typography.Text>
          <Link
            to="/documents/$documentId"
            params={{ documentId: document.id }}
            className={styles.entityLink}
          >
            № {document.number || 'без номера'}
          </Link>
        </div>
      ),
    },
    {
      title: 'Дата',
      dataIndex: 'documentDate',
      sorter: (left, right) => left.documentDate.localeCompare(right.documentDate),
      render: (documentDate: string) => dayjs(documentDate).format('DD.MM.YYYY'),
    },
    {
      title: 'Статус',
      dataIndex: 'statusName',
      render: (statusName: string) => <Tag>{statusName}</Tag>,
    },
    {
      title: 'Підпис',
      dataIndex: 'isSigned',
      render: (isSigned: boolean) => isSigned ? (
        <Tag color="green" icon={<CheckCircleOutlined aria-hidden="true" />}>
          Підписано
        </Tag>
      ) : (
        <Tag color="orange">Не підписано</Tag>
      ),
    },
    {
      title: 'Операцій',
      dataIndex: 'operationCount',
      align: 'right',
      sorter: (left, right) => left.operationCount - right.operationCount,
    },
    {
      title: 'Дія',
      align: 'right',
      render: (_: unknown, document) => (
        <Link to="/documents/$documentId" params={{ documentId: document.id }}>
          Відкрити
        </Link>
      ),
    },
  ];

  return (
    <div className={styles.tabPanel}>
      <Typography.Text type="secondary" className={styles.tabSummary}>
        {formatUkrainianCount(documents.length, {
          one: 'документ',
          few: 'документи',
          many: 'документів',
          other: 'документа',
        })} · {signedCount} підписано · {' '}
        {formatUkrainianCount(operationCount, {
          one: 'пов’язана операція',
          few: 'пов’язані операції',
          many: 'пов’язаних операцій',
          other: 'пов’язаної операції',
        })}
      </Typography.Text>

      <Table
        rowKey="id"
        size="small"
        bordered
        pagination={false}
        columns={columns}
        dataSource={[...documents]}
        expandable={{
          expandRowByClick: false,
          rowExpandable: (document) => document.note !== null || document.operationCount > 0,
          expandedRowRender: (document) => {
            const documentOperations = relatedOperations(document.id, operations);
            return (
              <div className={styles.documentDetails}>
                <div>
                  <Typography.Text strong>Примітка</Typography.Text>
                  <Typography.Paragraph type={document.note ? undefined : 'secondary'}>
                    {document.note ?? 'Примітку не додано'}
                  </Typography.Paragraph>
                </div>
                <div>
                  <Typography.Text strong>Пов’язані операції</Typography.Text>
                  <List
                    size="small"
                    dataSource={[...documentOperations]}
                    locale={{ emptyText: 'Пов’язаних операцій немає' }}
                    renderItem={(operation) => (
                      <List.Item>
                        <Flex justify="space-between" align="center" gap="small" wrap>
                          <Space size="small" wrap>
                            <FileTextOutlined aria-hidden="true" />
                            <Link
                              to="/operations/$operationId"
                              params={{ operationId: operation.id }}
                            >
                              {operation.operationTypeName}
                            </Link>
                            <Typography.Text type="secondary">
                              {dayjs(operation.operationDate).format('DD.MM.YYYY')}
                            </Typography.Text>
                          </Space>
                          <Typography.Text strong>
                            {formatQuantity(operation.quantityMilli, unit)}
                          </Typography.Text>
                        </Flex>
                      </List.Item>
                    )}
                  />
                </div>
              </div>
            );
          },
        }}
      />
    </div>
  );
}
