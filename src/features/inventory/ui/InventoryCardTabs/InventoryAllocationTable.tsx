import { DownOutlined, RightOutlined } from '@ant-design/icons';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, Dropdown, Table, Tooltip } from 'antd';
import { useOperationTypes } from '../../../operation-types';
import type { ColumnsType } from 'antd/es/table';
import { useMemo, useState, type Key } from 'react';
import dayjs from 'dayjs';
import { formatServicePeriod } from '../../../../domain/inventory-service-term';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import {
  shareActionSearch,
  personActionSearch,
  type InventoryAllocationLocation,
  type InventoryAllocationRow,
  type ShareAction,
} from '../../model/buildInventoryAllocationRows';
import { buildAllocationTree, type AllocationTreeRow } from '../../model/buildAllocationTree';
import styles from './InventoryAllocation.module.css';
import { formatDate } from '../../../../renderer/lib/format-date';

type InventoryAllocationTableProps = {
  readonly inventoryItemId: string;
  readonly locations: readonly InventoryAllocationLocation[];
  readonly unit: string;
};

// Preserve the operator's place when they visit an operation and return to this card.
const expandedByInventory = new Map<string, Key[]>();

export function InventoryAllocationTable({
  inventoryItemId,
  locations,
  unit,
}: InventoryAllocationTableProps) {
  const navigate = useNavigate();
  const operationTypes = useOperationTypes();
  const today = dayjs().format('YYYY-MM-DD');
  const rows = useMemo(() => buildAllocationTree(locations), [locations]);
  const [expandedKeys, setExpandedKeys] = useState<Key[]>(
    () =>
      expandedByInventory.get(inventoryItemId) ??
      (locations.length === 1 ? [locations[0].key] : []),
  );
  const personKeys = new Set(
    locations.flatMap((location) => location.children.map((person) => person.key)),
  );
  const visibleCount = rows.reduce(
    (count, location) =>
      count +
      1 +
      (expandedKeys.includes(location.key)
        ? (location.children ?? []).reduce(
            (sum, person) =>
              sum + 1 + (expandedKeys.includes(person.key) ? (person.children?.length ?? 0) : 0),
            0,
          )
        : 0),
    0,
  );

  function expand(row: AllocationTreeRow, expanded: boolean) {
    const next = expandedKeys.filter(
      (key) =>
        key !== row.key && !(expanded && row.kind === 'person' && personKeys.has(String(key))),
    );
    if (expanded) next.push(row.key);
    setExpandedKeys(next);
    expandedByInventory.set(inventoryItemId, next);
  }

  function openOperation(share: InventoryAllocationRow, action: ShareAction) {
    void navigate({
      to: '/operations/new',
      search: shareActionSearch({ inventoryItemId, share, action }),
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
              {row.label ? (
                <span className={styles.meta}> ({formatServicePeriod(row.label, today)})</span>
              ) : null}
              <span className={styles.meta}> · № {row.ordinal}</span>
            </span>
          </span>
        ) : (
          <span className={styles.identity}>
            <span className={styles.name}>{row.label}</span>
            <span className={styles.meta}>
              {row.kind === 'location'
                ? `Відповідальних: ${row.children?.filter((child) => (child.person?.storedShare ?? child.person?.serviceShares[0])?.personId != null).length ?? 0}`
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
        if (row.kind === 'location') return null;
        const shares =
          row.kind === 'service'
            ? row.share
              ? [row.share]
              : []
            : [row.person?.storedShare, ...(row.person?.serviceShares ?? [])].filter(
                (share): share is InventoryAllocationRow => share != null,
              );
        if (shares.length === 0) return null;
        const actions: {
          action: ShareAction;
          label: string;
          shares: readonly InventoryAllocationRow[];
        }[] = [
          { action: 'TRANSFER', label: 'Перемістити…', shares },
          { action: 'OUTGOING', label: 'Вибуття…', shares },
          {
            action: 'COMMISSION',
            label: 'Ввести в експлуатацію…',
            shares: shares.filter((share) => share.serviceOperationId === null),
          },
          {
            action: 'DECOMMISSION',
            label: 'Повернути на зберігання…',
            shares: shares.filter((share) => share.serviceOperationId !== null),
          },
        ];
        const targets = new Map<string, { share: InventoryAllocationRow; action: ShareAction }>();
        const items = actions
          .filter((entry) => entry.shares.length > 0)
          .map((entry) => {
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
            targets.set(entry.action, { share: entry.shares[0], action: entry.action });
            return { key: entry.action, label, disabled: !enabled };
          });
        return (
          <Dropdown
            trigger={['click']}
            menu={{
              items,
              onClick: ({ key }) => {
                const target = targets.get(key);
                if (!target) return;
                if (row.kind === 'person') {
                  void navigate({
                    to: '/operations/new',
                    search: personActionSearch({
                      inventoryItemId,
                      holder: target.share,
                      action: target.action,
                    }),
                  });
                } else {
                  openOperation(target.share, target.action);
                }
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
