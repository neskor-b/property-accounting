import { EllipsisOutlined } from '@ant-design/icons';
import { useNavigate } from '@tanstack/react-router';
import { Button, Dropdown, Empty, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { InventoryCardDto } from '../../../../shared/contracts';
import { formatHryvnia, formatQuantity } from '../../../../renderer/lib/utils';
import {
  buildInventoryAllocationRows,
  shareActions,
  shareActionSearch,
  type InventoryAllocationRow,
  type ShareAction,
} from '../../model/buildInventoryAllocationRows';
import styles from './InventoryCardTabs.module.css';

type InventoryAllocationTabProps = {
  readonly inventory: InventoryCardDto;
};

const shareActionLabels: Readonly<Record<ShareAction, string>> = {
  TRANSFER: 'Перемістити…',
  COMMISSION: 'Ввести в експлуатацію…',
  DECOMMISSION: 'Повернути на зберігання…',
  OUTGOING: 'Списати…',
};

export function InventoryAllocationTab({ inventory }: InventoryAllocationTabProps) {
  // Дія над часткою — перехід на інший екран (майстер операції), тож частина виконує його сама
  // (docs/rules/renderer.md §2).
  const navigate = useNavigate();

  if (inventory.holderDistribution.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Розподіл майна відсутній" />;
  }

  const { rows, serviceSummary } = buildInventoryAllocationRows(inventory.holderDistribution);

  function openShareAction(share: InventoryAllocationRow, action: ShareAction): void {
    void navigate({
      to: '/operations/new',
      search: shareActionSearch({ inventoryItemId: inventory.id, share, action }),
    });
  }

  const columns: ColumnsType<InventoryAllocationRow> = [
    {
      title: 'Місце зберігання',
      dataIndex: 'locationName',
    },
    {
      title: 'Відповідальна особа',
      dataIndex: 'personName',
      render: (personName: string | null) => personName ?? (
        <Typography.Text type="secondary">Не призначено</Typography.Text>
      ),
    },
    {
      title: 'Експлуатація',
      dataIndex: 'serviceText',
    },
    {
      title: 'Кількість',
      dataIndex: 'quantityMilli',
      align: 'right',
      render: (quantityMilli: number) => (
        <Typography.Text className={styles.numericValue}>
          {formatQuantity(quantityMilli, inventory.unit)}
        </Typography.Text>
      ),
    },
    {
      title: 'Вартість',
      dataIndex: 'valueMinor',
      align: 'right',
      render: (valueMinor: number) => (
        <Typography.Text className={styles.numericValue}>
          {formatHryvnia(valueMinor)}
        </Typography.Text>
      ),
    },
    {
      key: 'actions',
      width: 56,
      align: 'center',
      render: (_: unknown, share) => (
        <Dropdown
          trigger={['click']}
          menu={{
            items: shareActions(share).map((action) => ({ key: action, label: shareActionLabels[action] })),
            onClick: ({ key }) => openShareAction(share, key as ShareAction),
          }}
        >
          <Button
            type="text"
            icon={<EllipsisOutlined aria-hidden="true" />}
            aria-label={`Дії з часткою: ${share.locationName}${share.personName ? `, ${share.personName}` : ''}, ${share.serviceText}`}
          />
        </Dropdown>
      ),
    },
  ];

  return (
    <div className={styles.tabPanel}>
      <Typography.Text type="secondary" className={styles.tabSummary}>
        {serviceSummary}
      </Typography.Text>

      <Table
        rowKey="key"
        size="small"
        bordered
        pagination={false}
        columns={columns}
        dataSource={[...rows]}
        summary={() => (
          <Table.Summary fixed>
            <Table.Summary.Row className={styles.totalRow}>
              <Table.Summary.Cell index={0} colSpan={3}>
                <Typography.Text strong>Разом</Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right">
                <Typography.Text strong className={styles.numericValue}>
                  {formatQuantity(inventory.totalQuantityMilli, inventory.unit)}
                </Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={4} align="right">
                <Typography.Text strong className={styles.numericValue}>
                  {formatHryvnia(inventory.totalValueMinor)}
                </Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={5} />
            </Table.Summary.Row>
          </Table.Summary>
        )}
      />
    </div>
  );
}
