import { DocumentAttachPanel } from '../DocumentAttachPanel';
import { useInventoryDetachDocumentMutation } from '../../api/inventory-api';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { CheckCircleOutlined, FileTextOutlined, PaperClipOutlined } from '@ant-design/icons';
import {
  App as AntdApp,
  Button,
  Collapse,
  Empty,
  Flex,
  List,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import dayjs from 'dayjs';
import type {
  InventoryCardDto,
  InventoryDocumentDto,
  InventoryOperationDto,
} from '../../../../shared/inventory/contract';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import styles from './InventoryCardTabs.module.css';
import { formatDate } from '../../../../renderer/lib/format-date';
import { longTableProps } from '../../../../renderer/lib/long-list';

type InventoryDocumentsTabProps = {
  readonly inventoryItemId: string;
  readonly documents: InventoryCardDto['documents'];
  readonly operations: InventoryCardDto['operationHistory'];
  readonly unit: string;
};

const monthFormat = new Intl.DateTimeFormat('uk-UA', { month: 'long', year: 'numeric' });

function relatedOperations(
  documentId: string,
  operations: InventoryCardDto['operationHistory'],
): readonly InventoryOperationDto[] {
  return operations.filter((operation) =>
    operation.basisDocuments.some((basis) => basis.documentId === documentId),
  );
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

  const months = new Map<
    string,
    { key: string; label: string; documents: InventoryDocumentDto[] }
  >();
  const orderedDocuments = [...documents].sort((left, right) =>
    (right.documentDate ?? '').localeCompare(left.documentDate ?? ''),
  );
  for (const document of orderedDocuments) {
    const key = document.documentDate?.slice(0, 7) ?? 'undated';
    const group = months.get(key);
    if (group) {
      group.documents.push(document);
    } else {
      const label = document.documentDate
        ? monthFormat.format(dayjs(document.documentDate).toDate())
        : 'Без дати';
      months.set(key, {
        key,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        documents: [document],
      });
    }
  }
  const groupedDocuments = [...months.values()];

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
      render: (documentDate: string | null) => (documentDate ? formatDate(documentDate) : '—'),
    },
    {
      title: 'Статус',
      dataIndex: 'statusName',
      render: (statusName: string) => <Tag>{statusName}</Tag>,
    },
    {
      title: 'Підпис',
      dataIndex: 'isSigned',
      render: (isSigned: boolean) =>
        isSigned ? (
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
      render: (_: unknown, document) =>
        document.isManuallyLinked ? (
          <Button
            type="link"
            disabled={detach.isPending}
            onClick={() => void detachDocument(document.id)}
          >
            Відкріпити
          </Button>
        ) : null,
    },
  ];

  return (
    <div className={styles.tabPanel}>
      <DocumentAttachPanel
        inventoryItemId={inventoryItemId}
        attachedDocumentIds={documents
          .filter(({ isManuallyLinked }) => isManuallyLinked)
          .map(({ id }) => id)}
      />
      <Typography.Text type="secondary" className={styles.tabSummary}>
        {formatUkrainianCount(documents.length, {
          one: 'документ',
          few: 'документи',
          many: 'документів',
          other: 'документа',
        })}{' '}
        · {signedCount} підписано ·{' '}
        {formatUkrainianCount(operationCount, {
          one: 'пов’язана операція',
          few: 'пов’язані операції',
          many: 'пов’язаних операцій',
          other: 'пов’язаної операції',
        })}
      </Typography.Text>

      {groupedDocuments.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Документи відсутні" />
      ) : (
        <Collapse
          defaultActiveKey={groupedDocuments.length === 1 ? [groupedDocuments[0].key] : []}
          items={groupedDocuments.map((group) => ({
            key: group.key,
            label: group.label,
            extra: (
              <Typography.Text type="secondary">
                {formatUkrainianCount(group.documents.length, {
                  one: 'документ',
                  few: 'документи',
                  many: 'документів',
                  other: 'документа',
                })}
              </Typography.Text>
            ),
            children: (
              <Table
                rowKey="id"
                locale={{ emptyText: 'Документи відсутні' }}
                size="small"
                bordered
                pagination={false}
                columns={columns}
                dataSource={group.documents}
                {...longTableProps({ rowCount: group.documents.length })}
                expandable={{
                  expandRowByClick: false,
                  rowExpandable: (document) =>
                    document.note !== null || document.operationCount > 0,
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
                                      {formatDate(operation.operationDate)}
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
            ),
          }))}
        />
      )}
    </div>
  );
}
