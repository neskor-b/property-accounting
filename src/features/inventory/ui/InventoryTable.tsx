import React from 'react';
import { Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { InventorySummaryDto } from '../../../shared/contracts';
import { formatInventoryHryvnia } from '../lib/formatInventoryHryvnia';
import { formatQuantity } from '../../../renderer/lib/format-quantity';
import { InventoryNumberCell } from './InventoryNumberCell';

type InventoryTableProps = {
  readonly items: readonly InventorySummaryDto[];
  readonly pagination: {
    readonly current: number;
    readonly pageSize: number;
    readonly total: number;
    readonly showSizeChanger: boolean;
    readonly onChange: (page: number) => void;
  };
  readonly loading: boolean;
};

export function InventoryTable({
  items,
  loading,
  pagination: { current: page, pageSize, total, onChange: onPageChange },
}: InventoryTableProps) {
  const navigate = useNavigate();
  const columns: ColumnsType<InventorySummaryDto> = [
    {
      title: 'Інвентарний номер',
      dataIndex: 'inventoryNumber',
      sorter: (left, right) => left.inventoryNumber.localeCompare(right.inventoryNumber),
      render: (inventoryNumber: string) => (
        <InventoryNumberCell inventoryNumber={inventoryNumber} />
      ),
    },
    {
      title: 'Найменування',
      dataIndex: 'name',
      sorter: (left, right) => left.name.localeCompare(right.name),
    },
    { title: 'Книга', dataIndex: 'bookNumber', render: (value: string | null) => value ?? '—' },
    { title: 'Аркуш', dataIndex: 'sheet', render: (value: string | null) => value ?? '—' },
    {
      title: 'Кількість',
      render: (_, inventory) => formatQuantity(inventory.totalQuantityMilli, inventory.unit),
    },
    {
      title: 'Вартість',
      render: (_, inventory) => formatInventoryHryvnia(inventory.totalValueMinor),
    },
  ];

  return (
    <Table
      rowKey="id"
      columns={columns}
      dataSource={items}
      loading={{ spinning: loading, description: 'Завантаження майна…' }}
      locale={{
        emptyText: 'Майно не знайдено',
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

  function onRow(inventory: InventorySummaryDto) {
    return {
      tabIndex: 0,
      'aria-label': `Відкрити картку майна ${inventory.name}; натисніть Enter або Пробіл`,
      onClick: () =>
        navigate({ to: '/inventory/$inventoryId', params: { inventoryId: inventory.id } }),
      onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (
          event.target instanceof Element &&
          event.target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
        ) {
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          navigate({ to: '/inventory/$inventoryId', params: { inventoryId: inventory.id } });
        }
      },
    };
  }
}
