import { Link } from '@tanstack/react-router';
import { Empty, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { formatQuantity } from '../../../../../renderer/lib/format-quantity';
import type {
  DocumentCardDto,
  LinkedOperationDto,
  LinkedOperationLineDto,
} from '../../../../../shared/documents/contract';
import styles from './DocumentOperationsTab.module.css';
import { formatDate } from '../../../../../renderer/lib/format-date';
import { longTableProps } from '../../../../../renderer/lib/long-list';

interface DocumentOperationsTabProps {
  document: DocumentCardDto;
}

/**
 * One document can be the basis of several operations: an operation carries exactly one
 * «from → to» pair, so movement between several holders under one paper is several
 * operations. A longer list scrolls the table, not the page.
 */
const SCROLLING_FROM_OPERATION_COUNT = 12;

const lineColumns: ColumnsType<LinkedOperationLineDto> = [
  {
    title: 'Майно',
    key: 'inventory',
    render: (_: unknown, line) => (
      // §8: a mention of property leads to its card. The nomenclature number lives inside
      // the same link: one control per entity in a row.
      <Link to="/inventory/$inventoryId" params={{ inventoryId: line.inventoryItemId }}>
        {line.inventoryName}
        <Typography.Text type="secondary" className={styles.nomenclatureNumber}>
          {`· ${line.nomenclatureNumber}`}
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
      // §8.4: an operation is shown by the name of its type, never by a movement primitive.
      // The operation note lives on its card, which this same link leads to.
      <Link to="/operations/$operationId" params={{ operationId: operation.id }}>
        {operationTypeName}
      </Link>
    ),
  },
  {
    title: 'Стан',
    dataIndex: 'state',
    width: 132,
    render: (state: LinkedOperationDto['state']) =>
      state === 'POSTED' ? (
        <Tag color="green" aria-label="Операцію проведено">
          Проведено
        </Tag>
      ) : (
        <Tag color="orange" aria-label="Чернетка операції">
          Чернетка
        </Tag>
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
      {...longTableProps({
        rowCount: operations.length,
        scrollFromRowCount: SCROLLING_FROM_OPERATION_COUNT,
      })}
      expandable={{
        expandRowByClick: false,
        expandedRowRender: (operation) => (
          <Table
            rowKey="inventoryItemId"
            size="small"
            pagination={false}
            columns={lineColumns}
            dataSource={[...operation.lines]}
            {...longTableProps({ rowCount: operation.lines.length })}
          />
        ),
      }}
    />
  );
}
