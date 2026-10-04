import { DocumentAttachPanel } from '../DocumentAttachPanel';
import { useInventoryDetachDocumentMutation } from '../../api/inventory-api';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { CheckCircleOutlined, FileTextOutlined, PaperClipOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Flex, List, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import dayjs from 'dayjs';
import type {
  InventoryCardDto,
  InventoryDocumentDto,
  InventoryOperationDto,
} from '../../../../shared/contracts';
import { formatQuantity } from '../../../../renderer/lib/utils';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import styles from './InventoryCardTabs.module.css';

type InventoryDocumentsTabProps = {
  readonly inventoryItemId: string;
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
  inventoryItemId,
  documents,
  operations,
  unit,
}: InventoryDocumentsTabProps) {
  const { notification } = AntdApp.useApp();
  const detach = useInventoryDetachDocumentMutation(inventoryItemId);

  async function detachDocument(documentId: string): Promise<void> {
    try {
      await detach.mutateAsync(documentId);
      notification.success({ message: 'Ручне прикріплення документа знято' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відкріпити документ'));
    }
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
          {document.isManuallyLinked ? (
            <Tag icon={<PaperClipOutlined aria-hidden="true" />}>Прикріплено вручну</Tag>
          ) : null}
        </div>
      ),
    },
    {
      title: 'Дата',
      dataIndex: 'documentDate',
      sorter: (left, right) => (left.documentDate ?? '').localeCompare(right.documentDate ?? ''),
      render: (documentDate: string | null) => documentDate ? dayjs(documentDate).format('DD.MM.YYYY') : '—',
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
      title: 'Дії',
      key: 'actions',
      render: (_: unknown, document) => document.isManuallyLinked ? (
        <Button type="link" disabled={detach.isPending} onClick={() => void detachDocument(document.id)}>
          Відкріпити
        </Button>
      ) : null,
    },
  ];

  return (
    <div className={styles.tabPanel}>
      <DocumentAttachPanel
        inventoryItemIds={[inventoryItemId]}
        attachedDocumentIds={documents.filter(({ isManuallyLinked }) => isManuallyLinked).map(({ id }) => id)}
      />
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
        locale={{ emptyText: 'Документи відсутні' }}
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
