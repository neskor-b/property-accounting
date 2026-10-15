import { Button, Empty, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { InventoryTurnoverDto } from '../../../../shared/inventory/contract';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';
import type { TurnoverTableRow } from '../../model/turnover-table-rows';
import styles from './InventoryTurnoverTable.module.css';

type InventoryTurnoverTableProps = {
  readonly rows: readonly TurnoverTableRow[];
  readonly totals: InventoryTurnoverDto['totals'];
  readonly loading: boolean;
  readonly hasAppliedFilters: boolean;
  readonly onClearFilters: () => void;
};

const pageSize = 50;
const missingValueLabel = '—';

const valueText = (minor: number | null): string =>
  minor === null ? missingValueLabel : formatHryvnia(minor);

type FigureColumn = {
  readonly title: string;
  readonly quantity: (row: TurnoverTableRow) => number;
  readonly value: (row: TurnoverTableRow) => number | null;
};

const figureColumns: readonly FigureColumn[] = [
  {
    title: 'Залишок на початок',
    quantity: (row) => row.figures.openingMilli,
    value: (row) => row.figures.openingValueMinor,
  },
  {
    title: 'Надійшло',
    quantity: (row) => row.figures.receivedMilli,
    value: (row) => row.figures.receivedValueMinor,
  },
  {
    title: 'Вибуло',
    quantity: (row) => row.figures.issuedMilli,
    value: (row) => row.figures.issuedValueMinor,
  },
  {
    title: 'Залишок на кінець',
    quantity: (row) => row.figures.closingMilli,
    value: (row) => row.figures.closingValueMinor,
  },
];

function buildColumns(): ColumnsType<TurnoverTableRow> {
  return [
    { title: 'Найменування', key: 'name', render: (_: unknown, row) => row.name },
    {
      title: 'Інвентарний номер',
      key: 'inventoryNumber',
      render: (_: unknown, row) => row.inventoryNumber,
    },
    { title: 'Місце зберігання', key: 'location', render: (_: unknown, row) => row.locationName },
    { title: 'Відповідальна особа', key: 'person', render: (_: unknown, row) => row.personName },
    ...figureColumns.map((column) => ({
      title: column.title,
      key: column.title,
      children: [
        {
          title: 'Кількість',
          key: `${column.title}:quantity`,
          align: 'right' as const,
          render: (_: unknown, row: TurnoverTableRow) =>
            formatQuantity(column.quantity(row), row.unit),
        },
        {
          title: 'Сума',
          key: `${column.title}:value`,
          align: 'right' as const,
          render: (_: unknown, row: TurnoverTableRow) => valueText(column.value(row)),
        },
      ],
    })),
    {
      title: 'Примітка',
      key: 'note',
      render: (_: unknown, row) =>
        row.hasContradiction ? <Tag color="warning">Суперечливі дати операцій</Tag> : null,
    },
  ];
}

// Renders the flattened statement; the totals row counts positions and sums the four money
// columns, never a quantity across cards.
export function InventoryTurnoverTable({
  rows,
  totals,
  loading,
  hasAppliedFilters,
  onClearFilters,
}: InventoryTurnoverTableProps) {
  return (
    <Table<TurnoverTableRow>
      rowKey="key"
      size="small"
      bordered
      loading={loading}
      dataSource={[...rows]}
      columns={buildColumns()}
      rowClassName={(row) => (row.kind === 'CARD_TOTAL' ? styles.cardTotalRow : '')}
      pagination={{ pageSize, showSizeChanger: false, hideOnSinglePage: true }}
      scroll={{ x: 'max-content' }}
      locale={{
        emptyText: (
          <Empty description="За цей період немає руху майна">
            {hasAppliedFilters ? <Button onClick={onClearFilters}>Скинути фільтри</Button> : null}
          </Empty>
        ),
      }}
      summary={() =>
        rows.length === 0 ? null : (
          <Table.Summary fixed>
            <Table.Summary.Row>
              <Table.Summary.Cell index={0} colSpan={4}>
                <Typography.Text strong>Разом: {totals.positionCount} поз.</Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={1} />
              <Table.Summary.Cell index={2} align="right">
                <Typography.Text strong>{formatHryvnia(totals.openingValueMinor)}</Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} />
              <Table.Summary.Cell index={4} align="right">
                <Typography.Text strong>{formatHryvnia(totals.receivedValueMinor)}</Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={5} />
              <Table.Summary.Cell index={6} align="right">
                <Typography.Text strong>{formatHryvnia(totals.issuedValueMinor)}</Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={7} />
              <Table.Summary.Cell index={8} align="right">
                <Typography.Text strong>{formatHryvnia(totals.closingValueMinor)}</Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={9} />
            </Table.Summary.Row>
          </Table.Summary>
        )
      }
    />
  );
}
