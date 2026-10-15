import { DownOutlined, RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Button, Empty, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import type { InventoryTurnoverDto } from '../../../../shared/inventory/contract';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import type { TurnoverTreeRow } from '../../model/turnover-table-rows';
import styles from './InventoryTurnoverTable.module.css';

type InventoryTurnoverTableProps = {
  readonly rows: readonly TurnoverTreeRow[];
  readonly totals: InventoryTurnoverDto['totals'];
  readonly loading: boolean;
  readonly hasAppliedFilters: boolean;
  readonly onClearFilters: () => void;
};

const pageSize = 50;
const missingValueLabel = '—';
const figureColumnWidth = 150;

type FigureColumn = {
  readonly title: string;
  readonly quantity: (row: TurnoverTreeRow) => number;
  readonly value: (row: TurnoverTreeRow) => number | null;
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

// The quantity over its value in hryvnias; an empty figure is one quiet dash so the numbers that
// moved stand out. A negative quantity is the contradiction the row's tag names.
function FigureCell({
  quantityMilli,
  valueMinor,
}: {
  readonly quantityMilli: number;
  readonly valueMinor: number | null;
}) {
  if (quantityMilli === 0 && (valueMinor === 0 || valueMinor === null)) {
    return <span className={`${styles.figure} ${styles.mutedFigure}`}>{missingValueLabel}</span>;
  }
  return (
    <>
      <span className={`${styles.figure} ${quantityMilli < 0 ? styles.negative : ''}`}>
        {formatQuantityNumber(quantityMilli)}
      </span>
      <span className={`${styles.figure} ${styles.value}`}>
        {valueMinor === null ? missingValueLabel : formatHryvnia(valueMinor)}
      </span>
    </>
  );
}

function IdentityCell({ row }: { readonly row: TurnoverTreeRow }) {
  const isCard = row.kind === 'CARD';
  const holderCount = row.children?.length ?? 0;
  return (
    <span className={styles.identity}>
      <span className={styles.name}>
        {isCard ? (
          <Link to="/inventory/$inventoryId" params={{ inventoryId: row.inventoryItemId }}>
            {row.label}
          </Link>
        ) : (
          row.label
        )}
      </span>
      <span className={styles.meta}>
        {isCard ? `${row.inventoryNumber} · ${row.unit}` : row.holderLabel}
      </span>
      {isCard && row.holderLabel !== null ? (
        <span className={styles.meta}>{row.holderLabel}</span>
      ) : null}
      {isCard && holderCount > 0 ? (
        <span className={styles.meta}>Тримачів: {holderCount}</span>
      ) : null}
      {row.hasContradiction ? <Tag color="warning">Суперечливі дати операцій</Tag> : null}
    </span>
  );
}

function buildColumns(): ColumnsType<TurnoverTreeRow> {
  return [
    {
      title: 'Майно / місце зберігання / відповідальна особа',
      key: 'identity',
      render: (_: unknown, row) => <IdentityCell row={row} />,
    },
    ...figureColumns.map((column) => ({
      title: column.title,
      key: column.title,
      width: figureColumnWidth,
      align: 'right' as const,
      render: (_: unknown, row: TurnoverTreeRow) => (
        <FigureCell quantityMilli={column.quantity(row)} valueMinor={column.value(row)} />
      ),
    })),
  ];
}

// The statement as a tree, as the card's distribution is: a tinted row per card with its holders
// below it, quantity over value in four figure columns. Cards start collapsed, so the card row's
// own figures are the first thing read. The totals row counts positions and sums the four money
// columns, never a quantity across cards.
export function InventoryTurnoverTable({
  rows,
  totals,
  loading,
  hasAppliedFilters,
  onClearFilters,
}: InventoryTurnoverTableProps) {
  const [expandedKeys, setExpandedKeys] = useState<readonly string[]>([]);
  const parentKeys = rows.filter((row) => row.children !== undefined).map((row) => row.key);

  return (
    <div className={styles.tableContainer}>
      {parentKeys.length > 0 ? (
        <div className={styles.toolbar}>
          <Button
            type="link"
            size="small"
            onClick={() => setExpandedKeys(expandedKeys.length > 0 ? [] : parentKeys)}
          >
            {expandedKeys.length > 0 ? 'Згорнути все' : 'Розгорнути все'}
          </Button>
        </div>
      ) : null}
      <Table<TurnoverTreeRow>
        rowKey="key"
        columns={buildColumns()}
        dataSource={[...rows]}
        loading={loading}
        size="small"
        tableLayout="fixed"
        sticky
        pagination={{ pageSize, showSizeChanger: false, hideOnSinglePage: true }}
        styles={{
          header: {
            cell: {
              padding: '12px 16px',
              color: 'var(--ant-color-text-secondary)',
              fontSize: 12,
              fontWeight: 500,
            },
          },
          body: { cell: { padding: '8px 16px', verticalAlign: 'middle' } },
        }}
        scroll={{ x: 360 + figureColumnWidth * figureColumns.length }}
        rowClassName={(row) => (row.kind === 'CARD' ? styles.cardRow : '')}
        locale={{
          emptyText: (
            <Empty description="За цей період немає руху майна">
              {hasAppliedFilters ? <Button onClick={onClearFilters}>Скинути фільтри</Button> : null}
            </Empty>
          ),
        }}
        expandable={{
          expandedRowKeys: [...expandedKeys],
          indentSize: 28,
          onExpandedRowsChange: (keys) => setExpandedKeys(keys.map(String)),
          expandIcon: ({ expanded, expandable, record, onExpand }) =>
            expandable ? (
              <button
                type="button"
                className={styles.expandButton}
                aria-expanded={expanded}
                aria-label={`${expanded ? 'Згорнути' : 'Розгорнути'} тримачів: ${record.label}`}
                onClick={(event) => onExpand(record, event)}
              >
                {expanded ? <DownOutlined /> : <RightOutlined />}
              </button>
            ) : (
              <span className={styles.expandSpacer} />
            ),
        }}
        summary={() =>
          rows.length === 0 ? null : (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0}>
                <Typography.Text strong>Разом: {totals.positionCount} поз.</Typography.Text>
              </Table.Summary.Cell>
              {[
                totals.openingValueMinor,
                totals.receivedValueMinor,
                totals.issuedValueMinor,
                totals.closingValueMinor,
              ].map((valueMinor, index) => (
                <Table.Summary.Cell
                  key={figureColumns[index]?.title}
                  index={index + 1}
                  align="right"
                >
                  <Typography.Text className={styles.figure} strong>
                    {formatHryvnia(valueMinor)}
                  </Typography.Text>
                </Table.Summary.Cell>
              ))}
            </Table.Summary.Row>
          )
        }
      />
    </div>
  );
}
