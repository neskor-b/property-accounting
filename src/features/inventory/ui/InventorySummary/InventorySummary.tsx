import { Card, Col, Descriptions, Divider, Row, Statistic, Typography } from 'antd';
import dayjs from 'dayjs';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import { formatHryvnia, formatQuantity } from '../../../../renderer/lib/utils';

type InventorySummaryProps = {
  inventory: InventorySummaryDto;
};

function ServiceTermText({ inventory }: InventorySummaryProps) {
  const { serviceTerm, serviceTermText } = inventory;
  if (serviceTerm === null) {
    return serviceTermText;
  }
  const period = [
    `в експлуатації з ${dayjs(serviceTerm.since).format('DD.MM.YYYY')}`,
    serviceTerm.until === null ? null : `по ${dayjs(serviceTerm.until).format('DD.MM.YYYY')}`,
    serviceTerm.isManual ? 'вказано вручну' : null,
  ].filter((part) => part !== null);
  return (
    <>
      {serviceTermText}
      <Typography.Text type="secondary"> ({period.join(', ')})</Typography.Text>
    </>
  );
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
            key: 'inventoryNumber',
            label: 'Інвентарний номер',
            children: <Typography.Text copyable>{inventory.inventoryNumber}</Typography.Text>,
          },
          {
            key: 'accountingBook',
            label: 'Книга обліку',
            children: accountingBook,
          },
          {
            key: 'serviceTerm',
            label: 'Строк експлуатації',
            children: <ServiceTermText inventory={inventory} />,
          },
          {
            key: 'category',
            label: 'Категорія',
            children: inventory.categoryName ?? '—',
          },
          {
            key: 'createdAt',
            label: 'Створено',
            children: dayjs(inventory.createdAt).format('DD.MM.YYYY HH:mm'),
          },
          {
            key: 'updatedAt',
            label: 'Оновлено',
            children: dayjs(inventory.updatedAt).format('DD.MM.YYYY HH:mm'),
          },
        ]}
      />
    </Card>
  );
}
