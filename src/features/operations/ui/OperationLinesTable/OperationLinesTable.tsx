import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import type { OperationCardLineDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { formatQuantity } from '../../../../renderer/lib/utils';

type OperationLinesTableProps = {
  readonly lines: readonly OperationCardLineDto[];
  readonly primitive: MovementPrimitive;
};

function balanceCell(quantityMilli: number | null, unit: string): string {
  return quantityMilli === null ? '—' : formatQuantity(quantityMilli, unit);
}

export function OperationLinesTable({ lines, primitive }: OperationLinesTableProps) {
  const columns: ColumnsType<OperationCardLineDto> = [
    {
      title: 'Інвентарний номер',
      // §8: кожна згадка майна на екрані — посилання на його картку, і саме
      // тому читальний DTO несе `inventoryItemId` поруч із номером.
      render: (_: unknown, line) => (
        <Link to="/inventory/$inventoryId" params={{ inventoryId: line.inventoryItemId }}>
          {line.inventoryNumber}
        </Link>
      ),
    },
    { title: 'Найменування', dataIndex: 'inventoryName' },
    {
      title: 'Кількість',
      render: (_: unknown, line) => formatQuantity(line.quantityMilli, line.unit),
    },
    ...(primitive === 'INCOMING'
      ? []
      : [{
          title: 'Залишок у джерела',
          render: (_: unknown, line: OperationCardLineDto) =>
            balanceCell(line.sourceBalanceMilli, line.unit),
        }]),
    ...(primitive === 'OUTGOING'
      ? []
      : [{
          title: 'Залишок в отримувача',
          render: (_: unknown, line: OperationCardLineDto) =>
            balanceCell(line.destinationBalanceMilli, line.unit),
        }]),
  ];

  return (
    <>
      <Table
        rowKey="inventoryItemId"
        columns={columns}
        dataSource={[...lines]}
        pagination={false}
        size="small"
      />
      <Typography.Text type="secondary">
        Залишок показано поточний, без урахування дати операції (§4.6).
      </Typography.Text>
    </>
  );
}
