import type { KeyboardEvent, ReactNode } from 'react';
import { Button, Empty, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import { formatHryvnia, formatQuantity } from '../../../../renderer/lib/utils';

type InventoryTableProps = {
  readonly items: readonly InventorySummaryDto[];
  readonly loading: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
  readonly hasQuery: boolean;
  readonly hasAppliedFilters: boolean;
  readonly onClearFilters: () => void;
  readonly emptyAction?: ReactNode;
};

const columns: ColumnsType<InventorySummaryDto> = [
  {
    title: 'Найменування',
    dataIndex: 'name',
    sorter: (left, right) => left.name.localeCompare(right.name),
    render: (_: unknown, inventory) => (
      <>
        {inventory.name}
        {!inventory.isActive && (
          <Tag aria-label="Архівна картка" style={{ marginInlineStart: 8 }}>
            Архівна
          </Tag>
        )}
      </>
    ),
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
    // The header is one short word, so automatic layout squeezes this column until the sheet
    // number wraps onto a second line and the pair stops reading as one value. `minWidth` (not
    // `width`) keeps the column flexible: rc-table applies it only under `table-layout: auto`,
    // which is this table's layout, and it sets a floor rather than a fixed size. An unusually
    // long book name still wraps — the floor is sized for the everyday «№7 / 12», not for every
    // possible name.
    minWidth: 100,
    render: (inventory) => `${inventory.bookName || '—'} / ${inventory.sheet || '—'}`,
  },
  {
    title: 'Кількість',
    render: (_, inventory) => formatQuantity(inventory.totalQuantityMilli, inventory.unit),
  },
  {
    title: 'Ціна за одиницю',
    render: (_, inventory) => formatHryvnia(inventory.unitPriceMinor),
  },
  {
    title: 'Загальна вартість',
    render: (_, inventory) => formatHryvnia(inventory.totalValueMinor),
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
  hasAppliedFilters,
  onClearFilters,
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

  // Три різні причини порожньої таблиці — три різні речення (§8.7). Обчислюється в рендері:
  // це похідне від пропсів значення, не стан.
  const emptyDescription = hasAppliedFilters
    ? 'За застосованими фільтрами майна немає'
    : hasQuery
      ? 'Майно не знайдено'
      : 'Майна ще немає';

  return (
    <Table
      rowKey="id"
      columns={columns}
      dataSource={items}
      loading={{ spinning: loading, description: 'Завантаження майна…' }}
      locale={{
        emptyText: (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyDescription}>
            {hasAppliedFilters ? (
              <Button onClick={onClearFilters}>Скинути фільтри</Button>
            ) : (
              // §8.7: створення першої картки; викликач — InventoryPage.
              (emptyAction ?? null)
            )}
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
