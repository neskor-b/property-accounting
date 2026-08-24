import type { KeyboardEvent, ReactNode } from 'react';
import { Empty, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { InventorySummaryDto } from '../../../shared/contracts';
import { formatInventoryHryvnia } from '../lib/formatInventoryHryvnia';
import { formatQuantity } from '../../../renderer/lib/utils';

type InventoryTableProps = {
  readonly items: readonly InventorySummaryDto[];
  readonly loading: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
  readonly hasQuery: boolean;
  readonly emptyAction?: ReactNode;
};

const columns: ColumnsType<InventorySummaryDto> = [
  {
    title: 'Найменування',
    dataIndex: 'name',
    sorter: (left, right) => left.name.localeCompare(right.name),
  },
  {
    title: 'Інвентарний номер',
    dataIndex: 'inventoryNumber',
    sorter: (left, right) => left.inventoryNumber.localeCompare(right.inventoryNumber),
    render: (inventoryNumber: string) => (
      <Typography.Text copyable={{ tooltips: `Скопіювати інвентарний номер ${inventoryNumber}` }}>
        {inventoryNumber}
      </Typography.Text>
    ),
  },
  {
    title: 'Книга',
    render: (inventory) => `${inventory.bookName || '—'}/ ${inventory.sheet || '—'}`,
  },
  {
    title: 'Кількість',
    render: (_, inventory) => formatQuantity(inventory.totalQuantityMilli, inventory.unit),
  },
  {
    title: 'Ціна за одиницю',
    render: (_, inventory) => formatInventoryHryvnia(inventory.unitPriceMinor),
  },
  {
    title: 'Загальна вартість',
    render: (_, inventory) => formatInventoryHryvnia(inventory.totalValueMinor),
  },
];

export function InventoryTable({
  items,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  hasQuery,
  emptyAction,
}: InventoryTableProps) {
  // Opening a card is navigation to another screen, not this list's own route state, so the table
  // performs it itself (docs/rules/renderer.md §2) instead of taking a callback prop.
  const navigate = useNavigate();

  function openInventoryCard(inventoryId: string): void {
    navigate({
      to: '/inventory/$inventoryId',
      params: { inventoryId },
      search: (current) => ({ ...current, tab: 'holders' }),
    });
  }

  function onRow(inventory: InventorySummaryDto) {
    return {
      tabIndex: 0,
      'aria-label': `Відкрити картку майна ${inventory.name}; натисніть Enter або Пробіл`,
      onClick: () => openInventoryCard(inventory.id),
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        if (
          event.target instanceof Element &&
          event.target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
        ) {
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openInventoryCard(inventory.id);
        }
      },
    };
  }

  return (
    <Table
      rowKey="id"
      columns={columns}
      dataSource={items}
      loading={{ spinning: loading, description: 'Завантаження майна…' }}
      locale={{
        emptyText: (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={hasQuery ? 'Майно не знайдено' : 'Майна ще немає'}
          >
            {/* §8.7: створення першої картки; викликач — InventoryPage. */}
            {emptyAction ?? null}
          </Empty>
        ),
      }}
      onRow={onRow}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: false,
        onChange: onPageChange,
      }}
    />
  );
}
