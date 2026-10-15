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
const figureColumnWidth = 130;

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

// The quantity over its value in kopiykas-formatted hryvnias; an empty figure is one quiet dash
// so the numbers that moved stand out. A negative quantity is the contradiction the note names.
function FigureCell({
  quantityMilli,
  valueMinor,
  unit,
}: {
  readonly quantityMilli: number;
  readonly valueMinor: number | null;
  readonly unit: string;
}) {
  if (quantityMilli === 0 && (valueMinor === 0 || valueMinor === null)) {
    return <Typography.Text type="secondary">{missingValueLabel}</Typography.Text>;
  }
  return (
    <>
      <Typography.Text className={styles.figure} type={quantityMilli < 0 ? 'danger' : undefined}>
        {formatQuantity(quantityMilli, unit)}
      </Typography.Text>
      <Typography.Text className={styles.figure} type="secondary">
        {valueMinor === null ? missingValueLabel : formatHryvnia(valueMinor)}
      </Typography.Text>
    </>
  );
}

function CardCell({ row }: { readonly row: TurnoverTableRow }) {
  if (row.kind === 'HOLDER') {
    return null;
  }
  return (
    <>
      <span className={styles.line}>{row.name}</span>
      <Typography.Text className={styles.line} type="secondary">
        {row.inventoryNumber} · {row.unit}
      </Typography.Text>
    </>
  );
}

function HolderCell({ row }: { readonly row: TurnoverTableRow }) {
  return (
    <div className={row.kind === 'HOLDER' ? styles.holder : undefined}>
      {row.kind === 'CARD_TOTAL' ? (
        <Typography.Text type="secondary">Усього по номеру</Typography.Text>
      ) : (
        <>
          <span className={styles.line}>{row.locationName}</span>
          <Typography.Text className={styles.line} type="secondary">
            {row.personName}
          </Typography.Text>
        </>
      )}
      {row.hasContradiction ? <Tag color="warning">Суперечливі дати операцій</Tag> : null}
    </div>
  );
}

function buildColumns(): ColumnsType<TurnoverTableRow> {
  return [
    {
      title: 'Майно',
      key: 'card',
      width: 240,
      render: (_: unknown, row) => <CardCell row={row} />,
    },
    {
      title: 'Місце зберігання, відповідальна особа',
      key: 'holder',
      width: 220,
      render: (_: unknown, row) => <HolderCell row={row} />,
    },
    ...figureColumns.map((column) => ({
      title: column.title,
      key: column.title,
      width: figureColumnWidth,
      align: 'right' as const,
      render: (_: unknown, row: TurnoverTableRow) => (
        <FigureCell
          quantityMilli={column.quantity(row)}
          valueMinor={column.value(row)}
          unit={row.unit}
        />
      ),
    })),
  ];
}

// Renders the flattened statement: one two-line cell per period figure (quantity over value), the
// card and its holder on the left. The totals row counts positions and sums the four money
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
      loading={loading}
      dataSource={[...rows]}
      columns={buildColumns()}
      rowClassName={(row) => (row.kind === 'CARD_TOTAL' ? styles.cardTotalRow : '')}
      pagination={{ pageSize, showSizeChanger: false, hideOnSinglePage: true }}
      scroll={{ x: 240 + 220 + figureColumnWidth * figureColumns.length }}
      locale={{
        emptyText: (
          <Empty description="За цей період немає руху майна">
            {hasAppliedFilters ? <Button onClick={onClearFilters}>Скинути фільтри</Button> : null}
          </Empty>
        ),
      }}
      summary={() =>
        rows.length === 0 ? null : (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={2}>
              <Typography.Text strong>Разом: {totals.positionCount} поз.</Typography.Text>
            </Table.Summary.Cell>
            {[
              totals.openingValueMinor,
              totals.receivedValueMinor,
              totals.issuedValueMinor,
              totals.closingValueMinor,
            ].map((valueMinor, index) => (
              <Table.Summary.Cell key={figureColumns[index]?.title} index={index + 1} align="right">
                <Typography.Text className={styles.figure} strong>
                  {formatHryvnia(valueMinor)}
                </Typography.Text>
              </Table.Summary.Cell>
            ))}
          </Table.Summary.Row>
        )
      }
    />
  );
}
