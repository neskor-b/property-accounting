import { CopyOutlined } from '@ant-design/icons';
import { Alert, Button, Empty, Input, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import { useClipboardCopy } from '../../../renderer/lib/use-clipboard-copy';
import type { InventorySummaryDto } from '../../../shared/contracts';
import { InventoryRendererError } from '../api/inventory-api';
import { formatInventoryHryvnia } from '../lib/formatInventoryHryvnia';
import { formatQuantity } from '../lib/formatQuantity';
import type { InventorySearchParams } from '../model/inventory-search-params';
import { useInventorySearch } from '../model/useInventorySearch';

function inventorySearchErrorMessage(error: Error | null): string {
  return error instanceof InventoryRendererError ? error.message : 'Не вдалося завантажити майно';
}

type InventoryPageProps = {
  readonly params: InventorySearchParams;
  readonly setParams: (next: Partial<InventorySearchParams>) => void;
};

export function InventoryPage({ params, setParams }: InventoryPageProps) {
  const navigate = useNavigate();
  const copyInventoryNumber = useClipboardCopy();
  const { enteredQuery, page, pageSize, search, setEnteredQuery, setPage } = useInventorySearch(params, setParams);
  const columns: ColumnsType<InventorySummaryDto> = [
    {
      title: 'Інвентарний номер',
      dataIndex: 'inventoryNumber',
      sorter: (left, right) => left.inventoryNumber.localeCompare(right.inventoryNumber),
      render: (inventoryNumber: string) => (
        <Button
          type="link"
          icon={<CopyOutlined aria-hidden="true" />}
          aria-label={`Скопіювати інвентарний номер ${inventoryNumber}`}
          onClick={(event) => {
            event.stopPropagation();
            copyInventoryNumber(inventoryNumber);
          }}
        >
          {inventoryNumber}
        </Button>
      ),
    },
    { title: 'Найменування', dataIndex: 'name', sorter: (left, right) => left.name.localeCompare(right.name) },
    { title: 'Книга', dataIndex: 'bookNumber', render: (value: string | null) => value ?? '—' },
    { title: 'Аркуш', dataIndex: 'sheet', render: (value: string | null) => value ?? '—' },
    { title: 'Кількість', render: (_, inventory) => formatQuantity(inventory.totalQuantityMilli, inventory.unit) },
    { title: 'Вартість', render: (_, inventory) => formatInventoryHryvnia(inventory.totalValueMinor) },
  ];

  return (
    <section aria-labelledby="inventory-page-title">
      <Typography.Title id="inventory-page-title" level={1}>Майно</Typography.Title>
      <Space orientation="vertical" size="middle" className="inventory-page-controls">
        <Input.Search
          aria-label="Пошук майна"
          type="search"
          placeholder="Номер, назва, книга або аркуш"
          value={enteredQuery}
          onChange={(event) => setEnteredQuery(event.target.value)}
        />
        {search.isLoading ? <Typography.Text>Завантаження майна…</Typography.Text> : null}
        {search.isError ? <Alert type="error" showIcon title={inventorySearchErrorMessage(search.error)} /> : null}
        {!search.isLoading && !search.isError && search.data?.items.length === 0 ? <Empty description="Майно не знайдено" /> : null}
        <Table
          rowKey="id"
          columns={columns}
          dataSource={search.data?.items ?? []}
          loading={search.isLoading}
          locale={{ emptyText: search.isError ? null : 'Майно не знайдено' }}
          onRow={(inventory) => ({
            tabIndex: 0,
            'aria-label': `Відкрити картку майна ${inventory.name}; натисніть Enter або Пробіл`,
            onClick: () => navigate({ to: '/inventory/$inventoryId', params: { inventoryId: inventory.id } }),
            onKeyDown: (event) => {
              if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')) {
                return;
              }
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                navigate({ to: '/inventory/$inventoryId', params: { inventoryId: inventory.id } });
              }
            },
          })}
          pagination={{
            current: page,
            pageSize,
            total: search.data?.total ?? 0,
            showSizeChanger: false,
            onChange: (nextPage) => setPage(nextPage),
          }}
        />
      </Space>
    </section>
  );
}
