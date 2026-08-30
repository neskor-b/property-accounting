import { Empty, Progress, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { InventoryCardDto } from '../../../../shared/contracts';
import { formatQuantity } from '../../../../renderer/lib/utils';
import { formatInventoryHryvnia } from '../../lib/formatInventoryHryvnia';
import { formatUkrainianCount } from '../../lib/formatUkrainianCount';
import styles from '../InventoryCardTabs.module.css';

type HolderDistribution = InventoryCardDto['holderDistribution'];
type HolderRow = HolderDistribution[number] & {
  readonly key: string;
  readonly sharePercent: number;
};

type InventoryAllocationTabProps = {
  readonly inventory: InventoryCardDto;
};

const percentageFormat = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

export function InventoryAllocationTab({ inventory }: InventoryAllocationTabProps) {
  if (inventory.holderDistribution.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Розподіл майна відсутній" />;
  }

  const rows: HolderRow[] = inventory.holderDistribution.map((holder) => ({
    ...holder,
    key: `${holder.locationId}:${holder.personId ?? 'unassigned'}`,
    sharePercent: inventory.totalQuantityMilli === 0
      ? 0
      : (holder.quantityMilli / inventory.totalQuantityMilli) * 100,
  }));
  const locationCount = new Set(rows.map(({ locationId }) => locationId)).size;
  const personCount = new Set(
    rows.flatMap(({ personId }) => personId === null ? [] : [personId]),
  ).size;

  const columns: ColumnsType<HolderRow> = [
    {
      title: 'Місце зберігання',
      dataIndex: 'locationName',
      sorter: (left, right) => left.locationName.localeCompare(right.locationName, 'uk'),
    },
    {
      title: 'Відповідальна особа',
      dataIndex: 'personName',
      render: (personName: string | null) => personName ?? (
        <Typography.Text type="secondary">Не призначено</Typography.Text>
      ),
    },
    {
      title: 'Кількість',
      dataIndex: 'quantityMilli',
      align: 'right',
      sorter: (left, right) => left.quantityMilli - right.quantityMilli,
      render: (quantityMilli: number) => formatQuantity(quantityMilli, inventory.unit),
    },
    {
      title: 'Частка',
      dataIndex: 'sharePercent',
      align: 'right',
      width: 170,
      sorter: (left, right) => left.sharePercent - right.sharePercent,
      render: (sharePercent: number) => (
        <div className={styles.shareCell}>
          <Typography.Text className={styles.numericValue}>
            {percentageFormat.format(sharePercent)}%
          </Typography.Text>
          <Progress
            percent={Math.min(sharePercent, 100)}
            showInfo={false}
            size="small"
            strokeColor="var(--ant-color-primary)"
            trailColor="var(--ant-color-fill-secondary)"
            aria-label={`Частка ${percentageFormat.format(sharePercent)} відсотка`}
          />
        </div>
      ),
    },
    {
      title: 'Вартість',
      dataIndex: 'valueMinor',
      align: 'right',
      sorter: (left, right) => left.valueMinor - right.valueMinor,
      render: (valueMinor: number) => (
        <Typography.Text className={styles.numericValue}>
          {formatInventoryHryvnia(valueMinor)}
        </Typography.Text>
      ),
    },
  ];

  return (
    <div className={styles.tabPanel}>
      <Typography.Text type="secondary" className={styles.tabSummary}>
        {formatQuantity(inventory.totalQuantityMilli, inventory.unit)} розподілено: {' '}
        {formatUkrainianCount(locationCount, {
          one: 'місце зберігання',
          few: 'місця зберігання',
          many: 'місць зберігання',
          other: 'місця зберігання',
        })} · {formatUkrainianCount(personCount, {
          one: 'відповідальна особа',
          few: 'відповідальні особи',
          many: 'відповідальних осіб',
          other: 'відповідальної особи',
        })}
      </Typography.Text>

      <Table
        rowKey="key"
        size="small"
        bordered
        pagination={false}
        columns={columns}
        dataSource={rows}
        summary={() => (
          <Table.Summary fixed>
            <Table.Summary.Row className={styles.totalRow}>
              <Table.Summary.Cell index={0} colSpan={2}>
                <Typography.Text strong>Разом</Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={2} align="right">
                <Typography.Text strong>
                  {formatQuantity(inventory.totalQuantityMilli, inventory.unit)}
                </Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right">
                <Typography.Text strong>100%</Typography.Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={4} align="right">
                <Typography.Text strong>
                  {formatInventoryHryvnia(inventory.totalValueMinor)}
                </Typography.Text>
              </Table.Summary.Cell>
            </Table.Summary.Row>
          </Table.Summary>
        )}
      />
    </div>
  );
}
