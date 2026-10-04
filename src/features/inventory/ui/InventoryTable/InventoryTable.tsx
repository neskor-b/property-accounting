import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { Button, Empty, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import { formatHryvnia, formatQuantity } from '../../../../renderer/lib/utils';
import { useReferenceOptions } from '../../../references';
import {
  describeHolderScope,
  type InventoryFilterValues,
  type InventoryHolderScope,
} from '../../model/inventory-list-filters';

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
  readonly filters: InventoryFilterValues;
  readonly holderScope: InventoryHolderScope;
  readonly selectedIds: readonly string[];
  readonly onSelectionChange: (ids: readonly string[]) => void;
};

/** A click or key press aimed at a control inside the row (the selection checkbox, the copy
 * button) belongs to that control and must not also open the card. */
function isAimedAtNestedControl(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    target.closest('button, a, input, label, select, textarea, [role="button"], [role="link"]') !== null
  );
}

/** The quantity a "Кількість" cell shows: the holder's own share while `HOLDER` is selected and
 * resolved for this card, the card's full total otherwise (decision 124/125). */
function displayedQuantityMilli(inventory: InventorySummaryDto, scope: InventoryHolderScope): number {
  return scope === 'HOLDER' && inventory.holderQuantityMilli !== null
    ? inventory.holderQuantityMilli
    : inventory.totalQuantityMilli;
}

function displayedValueMinor(inventory: InventorySummaryDto, scope: InventoryHolderScope): number {
  return scope === 'HOLDER' && inventory.holderValueMinor !== null
    ? inventory.holderValueMinor
    : inventory.totalValueMinor;
}

function buildColumns(scopeLabel: string | null, holderScope: InventoryHolderScope): ColumnsType<InventorySummaryDto> {
  const suffix = scopeLabel ? ` (${scopeLabel})` : '';
  return [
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
      title: 'Категорія',
      render: (inventory) => inventory.categoryName ?? '—',
    },
    {
      title: 'Строк експлуатації',
      render: (inventory) => inventory.serviceStateText,
    },
    {
      title: `Кількість${suffix}`,
      render: (_, inventory) =>
        formatQuantity(displayedQuantityMilli(inventory, holderScope), inventory.unit),
    },
    {
      title: 'Ціна за одиницю',
      render: (_, inventory) => formatHryvnia(inventory.unitPriceMinor),
    },
    {
      title: `Загальна вартість${suffix}`,
      render: (_, inventory) => formatHryvnia(displayedValueMinor(inventory, holderScope)),
    },
  ];
}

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
  filters,
  holderScope,
  selectedIds,
  onSelectionChange,
}: InventoryTableProps) {
  const locations = useReferenceOptions('LOCATION');
  const persons = useReferenceOptions('RESPONSIBLE_PERSON');
  const scopeLabel = describeHolderScope(filters, holderScope, {
    locationName: (locationId) => locations.data?.find((location) => location.id === locationId)?.name,
    personName: (personId) => persons.data?.find((person) => person.id === personId)?.name,
  });
  const columns = buildColumns(scopeLabel, holderScope);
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
      onClick: (event: MouseEvent<HTMLDivElement>) => {
        if (!isAimedAtNestedControl(event.target)) {
          openInventoryCard(inventory.id);
        }
      },
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        if (isAimedAtNestedControl(event.target)) {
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
      rowSelection={{
        selectedRowKeys: [...selectedIds],
        // Keeps rows ticked on other pages in the selection (design §3.5).
        preserveSelectedRowKeys: true,
        onChange: (keys) => onSelectionChange(keys.map(String)),
        getCheckboxProps: (inventory) => ({ 'aria-label': `Вибрати ${inventory.name}` }),
      }}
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
