import { Link } from '@tanstack/react-router';
import { Empty, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { formatQuantity } from '../../../../../renderer/lib/format-quantity';
import type { LinkedOperationDto, LinkedOperationLineDto } from '../../../../../shared/contracts';
import type { useDocumentCardQuery } from '../../../api/document-api';
import styles from './DocumentOperationsTab.module.css';
import { formatDate } from '../../../../../renderer/lib/format-date';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentOperationsTabProps {
  document: DocumentCardData;
}

/**
 * Один документ буває підставою кількох операцій: операція несе рівно одну пару
 * «звідки → куди», тож рух між кількома тримачами за одним папером — це кілька
 * операцій. Довший перелік скролить таблицю, а не сторінку.
 */
const SCROLLING_FROM_OPERATION_COUNT = 12;
const SCROLLING_BODY_HEIGHT = 420;

const lineColumns: ColumnsType<LinkedOperationLineDto> = [
  {
    title: 'Майно',
    key: 'inventory',
    render: (_: unknown, line) => (
      // §8: згадка майна веде на його картку. Інвентарний номер живе всередині
      // того самого посилання — один елемент керування на одну сутність у рядку.
      <Link to="/inventory/$inventoryId" params={{ inventoryId: line.inventoryItemId }}>
        {line.inventoryName}
        <Typography.Text type="secondary" className={styles.inventoryNumber}>
          {`· ${line.inventoryNumber}`}
        </Typography.Text>
      </Link>
    ),
  },
  {
    title: 'Кількість',
    dataIndex: 'quantityMilli',
    align: 'right',
    width: 148,
    render: (quantityMilli: number, line) => (
      <Typography.Text strong className={styles.numericValue}>
        {formatQuantity(quantityMilli, line.unit)}
      </Typography.Text>
    ),
  },
];

const operationColumns: ColumnsType<LinkedOperationDto> = [
  {
    title: 'Дата',
    dataIndex: 'operationDate',
    width: 116,
    render: (operationDate: string) => formatDate(operationDate),
  },
  {
    title: 'Тип операції',
    dataIndex: 'operationTypeName',
    render: (operationTypeName: string, operation) => (
      // §8.4: операція показується назвою свого типу, ніколи примітивом руху.
      // Примітка операції живе на її картці — сюди веде це саме посилання.
      <Link to="/operations/$operationId" params={{ operationId: operation.id }}>
        {operationTypeName}
      </Link>
    ),
  },
  {
    title: 'Стан',
    dataIndex: 'state',
    width: 132,
    render: (state: LinkedOperationDto['state']) => state === 'POSTED' ? (
      <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
    ) : (
      <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>
    ),
  },
  {
    title: 'Позицій',
    key: 'lineCount',
    align: 'right',
    width: 100,
    render: (_: unknown, operation) => operation.lines.length,
  },
];

export function DocumentOperationsTab({ document }: DocumentOperationsTabProps) {
  const operations = document.linkedOperations;

  if (operations.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Пов'язаних операцій немає" />;
  }

  return (
    <Table
      rowKey="id"
      size="small"
      bordered
      pagination={false}
      columns={operationColumns}
      dataSource={[...operations]}
      scroll={
        operations.length > SCROLLING_FROM_OPERATION_COUNT
          ? { y: SCROLLING_BODY_HEIGHT }
          : undefined
      }
      expandable={{
        expandRowByClick: false,
        expandedRowRender: (operation) => (
          <Table
            rowKey="inventoryItemId"
            size="small"
            pagination={false}
            columns={lineColumns}
            dataSource={[...operation.lines]}
          />
        ),
      }}
    />
  );
}
