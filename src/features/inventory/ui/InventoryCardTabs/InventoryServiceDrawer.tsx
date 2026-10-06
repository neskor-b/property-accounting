import { EllipsisOutlined } from '@ant-design/icons';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, Drawer, Dropdown, Table, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { formatQuantity, formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import {
  shareActionSearch,
  type InventoryAllocationPerson,
  type InventoryAllocationRow,
} from '../../model/buildInventoryAllocationRows';
import styles from './InventoryCardTabs.module.css';
import { formatDate } from '../../../../renderer/lib/format-date';

type InventoryServiceDrawerProps = {
  readonly inventoryItemId: string;
  readonly person: InventoryAllocationPerson | null;
  readonly locationName: string;
  readonly unit: string;
  readonly onClose: () => void;
};

export function InventoryServiceDrawer({
  inventoryItemId,
  person,
  locationName,
  unit,
  onClose,
}: InventoryServiceDrawerProps) {
  const navigate = useNavigate();
  const shares = person?.serviceShares ?? [];
  const dateCounts = new Map<string | null, number>();
  for (const share of shares)
    dateCounts.set(share.servedSince, (dateCounts.get(share.servedSince) ?? 0) + 1);
  const columns: ColumnsType<InventoryAllocationRow> = [
    {
      title: 'Дата введення',
      key: 'date',
      render: (_: unknown, share, index) => (
        <div className={styles.serviceEntryDate}>
          {share.serviceOperationId && share.servedSince ? (
            <Tooltip title={share.serviceText} trigger={['hover', 'focus']}>
              <Link
                to="/operations/$operationId"
                params={{ operationId: share.serviceOperationId }}
                aria-label={`Відкрити введення ${index + 1} від ${formatDate(share.servedSince)}`}
              >
                {formatDate(share.servedSince)}
              </Link>
            </Tooltip>
          ) : (
            '—'
          )}
          {(dateCounts.get(share.servedSince) ?? 0) > 1 ? (
            <Typography.Text type="secondary" className={styles.serviceEntryOrdinal}>
              Введення {index + 1}
            </Typography.Text>
          ) : null}
        </div>
      ),
    },
    {
      title: `Кількість, ${unit}`,
      key: 'quantity',
      align: 'right',
      width: 156,
      render: (_: unknown, share) => (
        <span className={styles.numericValue}>{formatQuantityNumber(share.quantityMilli)}</span>
      ),
    },
    {
      title: 'Дії',
      key: 'actions',
      align: 'center',
      width: 56,
      render: (_: unknown, share, index) => (
        <Dropdown
          trigger={['click']}
          menu={{
            items: [{ key: 'return', label: 'Повернути на зберігання…' }],
            onClick: () =>
              void navigate({
                to: '/operations/new',
                search: shareActionSearch({ inventoryItemId, share, action: 'DECOMMISSION' }),
              }),
          }}
        >
          <Button
            type="text"
            icon={<EllipsisOutlined aria-hidden="true" />}
            aria-label={`Дії з введенням ${index + 1}: ${share.serviceText}`}
          />
        </Dropdown>
      ),
    },
  ];

  return (
    <Drawer
      title="Майно в експлуатації"
      open={person !== null}
      onClose={onClose}
      size={520}
      closable={{ 'aria-label': 'Закрити деталі експлуатації' }}
    >
      {person ? (
        <div className={styles.serviceDrawerContent}>
          <div className={styles.serviceDrawerContext}>
            <Typography.Title level={5} style={{ margin: 0 }}>
              {person.label}
            </Typography.Title>
            <Typography.Text type="secondary">{locationName}</Typography.Text>
          </div>
          <div className={styles.serviceDrawerTotal}>
            <Typography.Text>В експлуатації</Typography.Text>
            <Typography.Text strong className={styles.numericValue}>
              {formatQuantity(person.inServiceMilli, unit)}
            </Typography.Text>
          </div>
          <Table<InventoryAllocationRow>
            rowKey="key"
            size="middle"
            pagination={false}
            dataSource={shares}
            columns={columns}
            tableLayout="fixed"
            scroll={{ x: 380 }}
            locale={{ emptyText: 'Майна в експлуатації немає' }}
          />
        </div>
      ) : null}
    </Drawer>
  );
}
