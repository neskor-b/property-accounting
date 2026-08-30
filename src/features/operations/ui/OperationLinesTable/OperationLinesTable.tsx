import { Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import type { OperationCardLineDto } from '../../../../shared/contracts';
import { formatQuantity } from '../../../../renderer/lib/utils';

type OperationLinesTableProps = {
  readonly lines: readonly OperationCardLineDto[];
};

export function OperationLinesTable({ lines }: OperationLinesTableProps) {
  const columns: ColumnsType<OperationCardLineDto> = [
    {
      title: 'Майно',
      render: (_: unknown, line) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{line.inventoryName}</Typography.Text>
          {/* §8: кожна згадка майна веде на його картку. */}
          <Link to="/inventory/$inventoryId" params={{ inventoryId: line.inventoryItemId }}>
            {`Інвентарний номер ${line.inventoryNumber}`}
          </Link>
        </Space>
      ),
    },
    {
      title: 'Кількість в операції',
      align: 'right',
      width: 220,
      render: (_: unknown, line) => formatQuantity(line.quantityMilli, line.unit),
    },
  ];

  return (
    <Table
      rowKey="inventoryItemId"
      columns={columns}
      dataSource={[...lines]}
      pagination={false}
      size="middle"
    />
  );
}
