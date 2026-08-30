import { Empty, Progress, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { InventoryCardDto } from '../../../../shared/contracts';
import { formatQuantity } from '../../../../renderer/lib/utils';
import { formatInventoryHryvnia } from '../../lib/formatInventoryHryvnia';
import { formatUkrainianCount } from '../../lib/formatUkrainianCount';
import {
  buildInventoryAllocationRows,
  countAssignedPeople,
  type InventoryAllocationRow,
} from '../../model/buildInventoryAllocationRows';
import styles from '../InventoryCardTabs.module.css';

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

  const rows = buildInventoryAllocationRows(
    inventory.holderDistribution,
    inventory.totalQuantityMilli,
  );
  const locationCount = new Set(rows.map(({ locationId }) => locationId)).size;
  const personCount = countAssignedPeople(inventory.holderDistribution);

  const columns: ColumnsType<InventoryAllocationRow> = [
    {
      title: 'Місце зберігання',
      dataIndex: 'locationName',
    },
    {
      title: 'Відповідальна особа',
      dataIndex: 'personName',
      render: (personName: string | null, row) => row.isLocationSummary ? (
        <Typography.Text type="secondary">
          {row.assignedPersonCount > 0 ? formatUkrainianCount(
            row.assignedPersonCount,
            {
              one: 'відповідальна особа',
              few: 'відповідальні особи',
              many: 'відповідальних осіб',
              other: 'відповідальної особи',
            },
          ) : null}
          {row.hasUnassigned ? (
            <>
              {row.assignedPersonCount > 0 ? ' · ' : null}
              є кількість без призначення
            </>
          ) : null}
        </Typography.Text>
      ) : personName ?? (
        <Typography.Text type="secondary">Не призначено</Typography.Text>
      ),
    },
    {
      title: 'Кількість',
      dataIndex: 'quantityMilli',
      align: 'right',
      render: (quantityMilli: number, row) => (
        <Typography.Text strong={row.isLocationSummary}>
          {formatQuantity(quantityMilli, inventory.unit)}
        </Typography.Text>
      ),
    },
    {
      title: 'Частка',
      dataIndex: 'sharePercent',
      align: 'right',
      width: 170,
      render: (sharePercent: number, row) => (
        <div className={styles.shareCell}>
          <Typography.Text strong={row.isLocationSummary} className={styles.numericValue}>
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
      render: (valueMinor: number, row) => (
        <Typography.Text strong={row.isLocationSummary} className={styles.numericValue}>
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
        dataSource={[...rows]}
        rowClassName={(row) => row.isLocationSummary ? styles.locationSummaryRow : ''}
        expandable={{
          defaultExpandAllRows: false,
          expandRowByClick: false,
          indentSize: 18,
          rowExpandable: (row) => row.isLocationSummary,
        }}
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
