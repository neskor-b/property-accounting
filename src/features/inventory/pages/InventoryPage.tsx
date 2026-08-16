import { Alert, Input, Space, Typography } from 'antd';
import { InventoryRendererError } from '../api/inventory-api';
import type { InventorySearchParams } from '../model/inventory-search-params';
import { useInventorySearch } from '../model/useInventorySearch';
import { InventoryTable } from '../ui/InventoryTable';

function inventorySearchErrorMessage(error: Error | null): string {
  return error instanceof InventoryRendererError ? error.message : 'Не вдалося завантажити майно';
}

type InventoryPageProps = {
  readonly params: InventorySearchParams;
  readonly setParams: (next: Partial<InventorySearchParams>) => void;
};

export function InventoryPage({ params, setParams }: InventoryPageProps) {
  const { enteredQuery, page, pageSize, search, setEnteredQuery, setPage } = useInventorySearch(
    params,
    setParams,
  );
  return (
    <section aria-labelledby="inventory-page-title">
      <Typography.Title id="inventory-page-title" level={1}>
        Майно
      </Typography.Title>
      <Space orientation="vertical" size="middle" className="inventory-page-controls">
        <Input.Search
          aria-label="Пошук майна"
          type="search"
          allowClear
          placeholder="Номер, назва, книга або аркуш"
          value={enteredQuery}
          onChange={(event) => setEnteredQuery(event.target.value)}
        />
        {search.isError ? (
          <Alert type="error" showIcon title={inventorySearchErrorMessage(search.error)} />
        ) : null}
        {!search.isError && (
          <InventoryTable
            items={search.data?.items ?? []}
            loading={search.isLoading}
            pagination={{
              current: page,
              pageSize,
              total: search.data?.total ?? 0,
              showSizeChanger: false,
              onChange: (nextPage) => setPage(nextPage),
            }}
          />
        )}
      </Space>
    </section>
  );
}
