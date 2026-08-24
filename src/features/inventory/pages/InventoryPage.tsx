import { Alert, Button, Input, Space, Flex } from 'antd';
import { Link } from '@tanstack/react-router';
import { InventoryRendererError } from '../api/inventory-api';
import { PageTitle } from '../../../renderer/lib/components';
import { useInventorySearch } from '../model/useInventorySearch';
import { InventoryTable } from '../ui/InventoryTable';

function inventorySearchErrorMessage(error: Error | null): string {
  return error instanceof InventoryRendererError ? error.message : 'Не вдалося завантажити майно';
}

export function InventoryPage() {
  const { enteredQuery, page, pageSize, query, search, setEnteredQuery, setPage } =
    useInventorySearch();
  return (
    <section aria-labelledby="inventory-page-title">
      <PageTitle id="inventory-page-title">Майно</PageTitle>
      <Space orientation="vertical" size="middle" className="inventory-page-controls">
        <Flex gap="middle" align="center" justify="space-between">
          <Input.Search
            aria-label="Пошук майна"
            type="search"
            allowClear
            placeholder="Номер, назва, книга або аркуш"
            value={enteredQuery}
            onChange={(event) => setEnteredQuery(event.target.value)}
          />
          <Link to="/inventory/new">
            <Button type="primary">Створити майно</Button>
          </Link>
        </Flex>

        {search.isError ? (
          <Alert type="error" showIcon title={inventorySearchErrorMessage(search.error)} />
        ) : (
          <InventoryTable
            items={search.data?.items ?? []}
            loading={search.isLoading}
            page={page}
            pageSize={pageSize}
            total={search.data?.total ?? 0}
            onPageChange={setPage}
            hasQuery={query !== ''}
            emptyAction={<Link to="/inventory/new">Створити першу картку</Link>}
          />
        )}
      </Space>
    </section>
  );
}
