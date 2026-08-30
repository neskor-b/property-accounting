import { Alert, Button, Flex, Input, Space } from 'antd';
import { Link } from '@tanstack/react-router';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { PageTitle } from '../../../../renderer/lib/components';
import { useInventorySearch } from '../../model/useInventorySearch';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryTable } from '../../ui/InventoryTable';

const searchFieldLabel = 'Інвентарний номер або найменування';

function inventorySearchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити майно';
}

export function InventoryPage() {
  const {
    applyFilters,
    clearFilter,
    clearFilters,
    enteredQuery,
    filters,
    hasAppliedFilters,
    page,
    pageSize,
    query,
    search,
    setEnteredQuery,
    setPage,
  } = useInventorySearch();

  return (
    <section aria-labelledby="inventory-page-title">
      <PageTitle id="inventory-page-title">Майно</PageTitle>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Flex gap="middle" align="center" justify="space-between">
          <Input.Search
            aria-label={searchFieldLabel}
            type="search"
            allowClear
            placeholder={searchFieldLabel}
            style={{ maxWidth: 560, flex: 1 }}
            value={enteredQuery}
            onChange={(event) => setEnteredQuery(event.target.value)}
          />
          <Flex gap="small">
            <InventoryFilterDrawer filters={filters} onApply={applyFilters} />
            <Link to="/inventory/new">
              <Button type="primary">Створити майно</Button>
            </Link>
          </Flex>
        </Flex>

        <InventoryFilterChips filters={filters} clearFilter={clearFilter} clearFilters={clearFilters} />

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
            hasAppliedFilters={hasAppliedFilters}
            onClearFilters={clearFilters}
            emptyAction={<Link to="/inventory/new">Створити першу картку</Link>}
          />
        )}
      </Space>
    </section>
  );
}
