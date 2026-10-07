import { DownOutlined, RightOutlined } from '@ant-design/icons';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, Dropdown, Table, Tooltip } from 'antd';
import { useOperationTypes } from '../../../operation-types';
import type { ColumnsType } from 'antd/es/table';
import { useMemo } from 'react';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import {
  shareActionSearch,
  personActionSearch,
  type InventoryAllocationLocation,
} from '../../model/buildInventoryAllocationRows';
import {
  buildAllocationTree,
  responsibleCount,
  visibleRowCount,
  type AllocationTreeRow,
} from '../../model/buildAllocationTree';
import { shareActionsFor, type ShareActionEntry } from '../../model/allocation-share-actions';
import styles from './InventoryAllocation.module.css';
import { formatDate } from '../../../../renderer/lib/format-date';

type InventoryAllocationTableProps = {
  readonly inventoryItemId: string;
  readonly locations: readonly InventoryAllocationLocation[];
  readonly unit: string;
  readonly allocationView: AllocationView;
};

/** Expanded rows of the distribution table; the route owns them so they survive a visit to an
 * operation and back. */
export type AllocationView = {
  readonly expandedKeys: readonly string[];
  readonly onExpandedKeysChange: (keys: readonly string[]) => void;
};

/** The card's distribution tree: locations, people and launches, with the «Операції» menu per row. */
export function InventoryAllocationTable({
  inventoryItemId,
  locations,
  unit,
  allocationView,
}: InventoryAllocationTableProps) {
  const { expandedKeys, onExpandedKeysChange } = allocationView;
  const navigate = useNavigate();
  const operationTypes = useOperationTypes();
  const rows = useMemo(() => buildAllocationTree(locations), [locations]);
  const personKeys = new Set(
    locations.flatMap((location) => location.children.map((person) => person.key)),
  );
  const visibleCount = visibleRowCount(rows, expandedKeys);

  // Opening one person collapses the others, so one branch of launches is open at a time.
  function expand(row: AllocationTreeRow, expanded: boolean) {
    const next = expandedKeys.filter(
      (key) => key !== row.key && !(expanded && row.kind === 'person' && personKeys.has(key)),
    );
    onExpandedKeysChange(expanded ? [...next, row.key] : next);
  }

  function openOperation(row: AllocationTreeRow, { share, action }: ShareActionEntry) {
    void navigate({
      to: '/operations/new',
      search:
        row.kind === 'person'
          ? personActionSearch({ inventoryItemId, holder: share, action })
          : shareActionSearch({ inventoryItemId, share, action }),
    });
  }

  const columns: ColumnsType<AllocationTreeRow> = [
    {
      title: 'Місце / відповідальна особа',
      key: 'identity',
      render: (_, row) =>
        row.kind === 'service' ? (
          <span className={styles.serviceIdentity}>
            <span className={styles.branch} aria-hidden="true" />
            <span>
              Введено{' '}
              {row.share?.serviceOperationId ? (
                <Link
                  to="/operations/$operationId"
                  params={{ operationId: row.share.serviceOperationId }}
                  aria-label={`Операція введення ${row.ordinal}: ${row.personName}, ${row.locationName}`}
                >
                  {row.label ? formatDate(row.label) : 'без дати'}
                </Link>
              ) : (
                'без дати'
              )}
              {row.share?.servicePeriodText ? (
                <span className={styles.meta}> ({row.share.servicePeriodText})</span>
              ) : null}
              <span className={styles.meta}> · № {row.ordinal}</span>
            </span>
          </span>
        ) : (
          <span className={styles.identity}>
            <span className={styles.name}>{row.label}</span>
            <span className={styles.meta}>
              {row.kind === 'location'
                ? `Відповідальних: ${responsibleCount(row)}`
                : row.children?.length
                  ? `Введень: ${row.children.length}`
                  : null}
            </span>
          </span>
        ),
    },
    {
      title: `На зберіганні, ${unit}`,
      key: 'stored',
      width: 160,
      align: 'center',
      render: (_, row) => (
        <span className={row.storedMilli ? styles.quantity : styles.mutedQuantity}>
          {row.storedMilli === null ? '—' : formatQuantityNumber(row.storedMilli)}
        </span>
      ),
    },
    {
      title: `В експлуатації, ${unit}`,
      key: 'service',
      width: 165,
      align: 'center',
      render: (_, row) => (
        <span className={row.serviceMilli ? styles.quantity : styles.mutedQuantity}>
          {formatQuantityNumber(row.serviceMilli)}
        </span>
      ),
    },
    {
      title: `Усього, ${unit}`,
      key: 'total',
      width: 120,
      align: 'center',
      render: (_, row) => (
        <span className={row.kind === 'service' ? styles.mutedQuantity : styles.quantity}>
          {row.kind === 'service'
            ? '—'
            : formatQuantityNumber((row.storedMilli ?? 0) + row.serviceMilli)}
        </span>
      ),
    },
    {
      title: 'Дії',
      key: 'actions',
      width: 212,
      align: 'right',
      render: (_, row) => {
        const entries = shareActionsFor(row);
        if (entries.length === 0) return null;
        const items = entries.map((entry) => {
          const enabled =
            operationTypes.data?.some((type) => type.primitive === entry.action) ?? false;
          const label = enabled ? (
            entry.label
          ) : (
            <Tooltip
              title={
                operationTypes.isLoading
                  ? 'Завантаження типів операцій…'
                  : operationTypes.isError
                    ? 'Не вдалося завантажити типи операцій'
                    : 'Немає активного типу операції'
              }
            >
              <span>{entry.label}</span>
            </Tooltip>
          );
          return { key: entry.action, label, disabled: !enabled };
        });
        return (
          <Dropdown
            trigger={['click']}
            menu={{
              items,
              onClick: ({ key }) => {
                const entry = entries.find((candidate) => candidate.action === key);
                if (entry) openOperation(row, entry);
              },
            }}
          >
            <Button type="text" aria-label={`Операції: ${row.label}, ${row.locationName}`}>
              Операції <DownOutlined aria-hidden="true" />
            </Button>
          </Dropdown>
        );
      },
    },
  ];

  return (
    <div className={styles.tableContainer}>
      <Table<AllocationTreeRow>
        rowKey="key"
        columns={columns}
        dataSource={rows}
        pagination={false}
        size="small"
        tableLayout="fixed"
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
        virtual={visibleCount > 100}
        scroll={{ x: 1000, ...(visibleCount > 12 ? { y: 560 } : {}) }}
        rowClassName={(row) =>
          row.kind === 'location'
            ? styles.locationRow
            : row.kind === 'person'
              ? styles.personRow
              : styles.serviceRow
        }
        expandable={{
          expandedRowKeys: expandedKeys,
          indentSize: 28,
          onExpand: (expanded, row) => expand(row, expanded),
          expandIcon: ({ expanded, expandable, record, onExpand }) =>
            expandable ? (
              <button
                type="button"
                className={styles.expandButton}
                aria-expanded={expanded}
                aria-label={`${expanded ? 'Згорнути' : 'Розгорнути'} ${record.kind === 'location' ? 'місце' : 'введення'}: ${record.label}${record.kind === 'person' ? `, ${record.locationName}` : ''}`}
                onClick={(event) => onExpand(record, event)}
              >
                {expanded ? <DownOutlined /> : <RightOutlined />}
              </button>
            ) : (
              <span className={styles.expandSpacer} />
            ),
        }}
      />
    </div>
  );
}
