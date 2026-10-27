import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { Button, Empty, Select, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';
import { useVisibleColumns } from '../../../../renderer/lib/use-column-visibility';
import { useReferenceOptions } from '../../../references';
import type { InventorySort } from '../../model/useInventorySearch';
import { inventoryPageSizes } from '../../model/inventory-page-size';
import {
  describeHolderScope,
  type InventoryFilterValues,
  type InventoryHolderScope,
} from '../../model/inventory-list-filters';
import { inventoryColumns } from '../../model/inventory-table-columns';

type InventoryTableProps = {
  readonly items: readonly InventorySummaryDto[];
  readonly loading: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly onPageSizeChange?: (pageSize: number) => void;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
  readonly sort: InventorySort | null;
  readonly onSortChange: (sort: InventorySort | null) => void;
  readonly hasQuery: boolean;
  readonly hasAppliedFilters: boolean;
  readonly onClearFilters: () => void;
  readonly emptyAction?: ReactNode;
  readonly footer?: ReactNode;
  readonly filters: InventoryFilterValues;
  readonly holderScope: InventoryHolderScope;
};

/** A click or key press aimed at a control inside the row (the copy button) belongs to that
 * control and must not also open the card. */
function isAimedAtNestedControl(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    target.closest('button, a, input, label, select, textarea, [role="button"], [role="link"]') !==
      null
  );
}

/** The quantity a "Кількість" cell shows: the holder's own share while `HOLDER` is selected and
 * resolved for this card, the card's full total otherwise. */
function displayedQuantityMilli(
  inventory: InventorySummaryDto,
  scope: InventoryHolderScope,
): number {
  return scope === 'HOLDER' && inventory.holderQuantityMilli !== null
    ? inventory.holderQuantityMilli
    : inventory.totalQuantityMilli;
}

function displayedValueMinor(inventory: InventorySummaryDto, scope: InventoryHolderScope): number {
  return scope === 'HOLDER' && inventory.holderValueMinor !== null
    ? inventory.holderValueMinor
    : inventory.totalValueMinor;
}

const sortKeyByColumn = {
  name: 'NAME',
  nomenclatureNumber: 'NUMBER',
  book: 'BOOK',
  quantity: 'QUANTITY',
  unitPrice: 'UNIT_PRICE',
  value: 'VALUE',
} as const satisfies Record<string, InventorySort['key']>;

type SortableColumn = keyof typeof sortKeyByColumn;

function isSortableColumn(columnKey: unknown): columnKey is SortableColumn {
  return typeof columnKey === 'string' && columnKey in sortKeyByColumn;
}

/** The server orders the whole list (`sorter: true`); the arrow shows the route's sort. */
function sortColumn(column: SortableColumn, sort: InventorySort | null) {
  return {
    key: column,
    sorter: true,
    sortOrder:
      sort?.key === sortKeyByColumn[column]
        ? sort.direction === 'ASC'
          ? 'ascend'
          : 'descend'
        : null,
  } as const;
}

function buildColumns(
  scopeLabel: string | null,
  holderScope: InventoryHolderScope,
  sort: InventorySort | null,
): ColumnsType<InventorySummaryDto> {
  const suffix = scopeLabel ? ` (${scopeLabel})` : '';
  // The server orders by the card's total, so while a holder's own share is shown the quantity
  // and value columns would sort by a number they do not display.
  const totalsShown = !scopeLabel || holderScope === 'TOTAL';
  return [
    {
      title: inventoryColumns.labels.name,
      ...sortColumn('name', sort),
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
      title: inventoryColumns.labels.nomenclatureNumber,
      ...sortColumn('nomenclatureNumber', sort),
      render: (_: unknown, { nomenclatureNumber }) => (
        <Typography.Text
          copyable={{ tooltips: `Скопіювати номенклатурний номер ${nomenclatureNumber}` }}
        >
          {nomenclatureNumber}
        </Typography.Text>
      ),
    },
    {
      title: inventoryColumns.labels.inventoryNumber,
      key: 'inventoryNumber',
      render: (_: unknown, { inventoryNumber }) =>
        inventoryNumber === null ? (
          '—'
        ) : (
          <Typography.Text
            copyable={{ tooltips: `Скопіювати інвентарний номер ${inventoryNumber}` }}
          >
            {inventoryNumber}
          </Typography.Text>
        ),
    },
    {
      title: inventoryColumns.labels.book,
      // The header is one short word, so automatic layout squeezes this column until the sheet
      // number wraps onto a second line and the pair stops reading as one value. `minWidth` (not
      // `width`) keeps the column flexible: rc-table applies it only under `table-layout: auto`,
      // which is this table's layout, and it sets a floor rather than a fixed size. An unusually
      // long book name still wraps — the floor is sized for the everyday «№7 / 12», not for every
      // possible name.
      minWidth: 100,
      ...sortColumn('book', sort),
      render: (inventory) => `${inventory.bookName || '—'} / ${inventory.sheet || '—'}`,
    },
    {
      title: inventoryColumns.labels.source,
      key: 'source',
      render: (inventory) => inventory.sourceName || '—',
    },
    {
      title: `${inventoryColumns.labels.quantity}${suffix}`,
      ...(totalsShown ? sortColumn('quantity', sort) : { key: 'quantity' }),
      render: (_, inventory) =>
        formatQuantity(displayedQuantityMilli(inventory, holderScope), inventory.unit),
    },
    {
      title: inventoryColumns.labels.unitPrice,
      ...sortColumn('unitPrice', sort),
      render: (_, inventory) => formatHryvnia(inventory.unitPriceMinor),
    },
    {
      title: `${inventoryColumns.labels.value}${suffix}`,
      ...(totalsShown ? sortColumn('value', sort) : { key: 'value' }),
      render: (_, inventory) => formatHryvnia(displayedValueMinor(inventory, holderScope)),
    },
  ];
}

export function InventoryTable({
  items,
  loading,
  page,
  pageSize,
  onPageSizeChange,
  total,
  onPageChange,
  sort,
  onSortChange,
  hasQuery,
  hasAppliedFilters,
  onClearFilters,
  emptyAction,
  footer,
  filters,
  holderScope,
}: InventoryTableProps) {
  const locations = useReferenceOptions('LOCATION');
  const persons = useReferenceOptions('RESPONSIBLE_PERSON');
  const scopeLabel = describeHolderScope(filters, holderScope, {
    locationName: (locationId) =>
      locations.data?.find((location) => location.id === locationId)?.name,
    personName: (personId) => persons.data?.find((person) => person.id === personId)?.name,
  });
  const columns = useVisibleColumns(inventoryColumns, buildColumns(scopeLabel, holderScope, sort));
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

  // Three different reasons for an empty table are three different sentences (§8.7). Computed in render:
  // this is a value derived from props, not state.
  const emptyDescription = hasAppliedFilters
    ? 'За застосованими фільтрами майна немає'
    : hasQuery
      ? 'Майно не знайдено'
      : 'Майна ще немає';

  return (
    <Table
      footer={footer === undefined ? undefined : () => footer}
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
              // §8.7: creating the first card; the caller is InventoryPage.
              (emptyAction ?? null)
            )}
          </Empty>
        ),
      }}
      onRow={onRow}
      onChange={(_pagination, _filters, sorter, extra) => {
        if (extra.action !== 'sort' || Array.isArray(sorter)) {
          return;
        }
        onSortChange(
          isSortableColumn(sorter.columnKey) && sorter.order
            ? {
                key: sortKeyByColumn[sorter.columnKey],
                direction: sorter.order === 'ascend' ? 'ASC' : 'DESC',
              }
            : null,
        );
      }}
      pagination={{
        current: page,
        pageSize,
        total,
        showTotal: onPageSizeChange
          ? () => (
              <Select
                aria-label="Кількість рядків на сторінці"
                value={pageSize}
                options={inventoryPageSizes.map((size) => ({
                  value: size,
                  label: `${size} / сторінку`,
                }))}
                onChange={onPageSizeChange}
              />
            )
          : (count, [from, to]) => `Позиції: ${from}–${to} із ${count}`,
        showSizeChanger: false,
        onChange: (nextPage, nextPageSize) => {
          if (nextPageSize !== pageSize && onPageSizeChange) {
            onPageSizeChange(nextPageSize);
          } else {
            onPageChange(nextPage);
          }
        },
      }}
    />
  );
}
