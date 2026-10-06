import { DownOutlined, RightOutlined } from '@ant-design/icons';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, Dropdown, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMemo, useState, type Key } from 'react';
import dayjs from 'dayjs';
import { formatServicePeriod } from '../../../../domain/inventory-service-term';
import { formatQuantityNumber } from '../../../../renderer/lib/utils';
import {
  shareActionSearch,
  type InventoryAllocationLocation,
  type InventoryAllocationRow,
  type ShareAction,
} from '../../model/buildInventoryAllocationRows';
import { buildAllocationTree, type AllocationTreeRow } from '../../model/buildAllocationTree';
import styles from './InventoryAllocation.module.css';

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
                  {row.label ? dayjs(row.label).format('DD.MM.YYYY') : 'без дати'}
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
        if (row.kind === 'service' && row.share)
          return (
            <Button
              type="link"
              className={styles.returnButton}
              onClick={() => {
                if (row.share) openOperation(row.share, 'DECOMMISSION');
              }}
              aria-label={`Повернути на зберігання: введення ${row.ordinal}, ${row.personName}, ${row.locationName}`}
            >
              Повернути на зберігання
            </Button>
          );
        const person = row.person;
        if (!person) return null;
        if (!person.storedShare && person.serviceShares.length !== 1) return null;
        return (
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                ...(person.storedShare
                  ? [{ key: 'COMMISSION', label: 'Ввести в експлуатацію…' }]
                  : []),
                ...(person.serviceShares.length === 1
                  ? [
                      {
                        key: 'DECOMMISSION',
                        label: 'Повернути на зберігання…',
                      },
                    ]
                  : []),
              ],
              onClick: ({ key }) => {
                if (key === 'COMMISSION' && person.storedShare)
                  openOperation(person.storedShare, 'COMMISSION');
                else if (key === 'DECOMMISSION' && person.serviceShares.length === 1)
                  openOperation(person.serviceShares[0], 'DECOMMISSION');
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
