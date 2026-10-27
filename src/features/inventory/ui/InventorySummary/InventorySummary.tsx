import { Card, Col, Descriptions, Divider, Row, Statistic, Typography } from 'antd';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import { formatQuantity, formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import { formatDateTime } from '../../../../renderer/lib/format-date';

type InventorySummaryProps = {
  inventory: InventorySummaryDto;
};

function ServiceStateText({ inventory }: InventorySummaryProps) {
  const { serviceState, unit } = inventory;
  switch (serviceState.kind) {
    case 'NONE':
      return 'Немає залишку';
    case 'STORED':
      return 'На зберіганні';
    case 'IN_SERVICE':
      return 'В експлуатації';
    case 'PARTIAL':
      return `В експлуатації ${formatQuantityNumber(serviceState.inServiceMilli)} із ${formatQuantity(serviceState.totalMilli, unit)}`;
  }
}

export function InventorySummary({ inventory }: InventorySummaryProps) {
  const accountingBook = inventory.bookName
    ? `${inventory.bookName}${inventory.sheet ? `, арк. ${inventory.sheet}` : ''}`
    : '—';

  return (
    <Card size="small">
      <Row gutter={32}>
        <Col span={8}>
          <Statistic
            title="Загальна кількість"
            value={inventory.totalQuantityMilli}
            formatter={() => formatQuantity(inventory.totalQuantityMilli, inventory.unit)}
          />
        </Col>

        <Col span={8}>
          <Statistic
            title="Ціна за одиницю"
            value={inventory.unitPriceMinor}
            formatter={() => formatHryvnia(inventory.unitPriceMinor)}
          />
        </Col>

        <Col span={8}>
          <Statistic
            title="Загальна вартість"
            value={inventory.totalValueMinor}
            formatter={() => formatHryvnia(inventory.totalValueMinor)}
          />
        </Col>
      </Row>

      <Divider />

      <Descriptions
        size="small"
        column={2}
        colon={false}
        items={[
          {
            key: 'nomenclatureNumber',
            label: 'Номенклатурний номер',
            children: <Typography.Text copyable>{inventory.nomenclatureNumber}</Typography.Text>,
          },
          {
            key: 'inventoryNumber',
            label: 'Інвентарний номер',
            children:
              inventory.inventoryNumber === null ? (
                '—'
              ) : (
                <Typography.Text copyable>{inventory.inventoryNumber}</Typography.Text>
              ),
          },
          {
            key: 'accountingBook',
            label: 'Книга обліку',
            children: accountingBook,
          },
          {
            key: 'serviceState',
            label: 'Експлуатація',
            children: <ServiceStateText inventory={inventory} />,
          },
          {
            key: 'category',
            label: 'Категорія',
            children: inventory.categoryName ?? '—',
          },
          {
            key: 'source',
            label: 'Джерело надходження',
            children: inventory.sourceName ?? '—',
          },
          {
            key: 'createdAt',
            label: 'Створено',
            children: formatDateTime(inventory.createdAt),
          },
          {
            key: 'updatedAt',
            label: 'Оновлено',
            children: formatDateTime(inventory.updatedAt),
          },
        ]}
      />
    </Card>
  );
}
