import { Alert, Button, Flex, Input, Space } from 'antd';
import { Link, useLinkProps } from '@tanstack/react-router';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { Page } from '../../../../renderer/lib/components';
import { useInventorySearch } from '../../model/useInventorySearch';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryTable } from '../../ui/InventoryTable';

const searchFieldLabel = 'Інвентарний номер або найменування';

function inventorySearchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити майно';
}

export function InventoryPage() {
  const createLinkProps = useLinkProps({ to: '/inventory/new' });
  const {
    applyFilters,
    clearFilter,
    clearFilters,
    enteredQuery,
    filters,
    hasAppliedFilters,
    holderScope,
    page,
    pageSize,
    query,
    search,
    setEnteredQuery,
    setHolderScope,
    setPage,
  } = useInventorySearch();

  return (
    <Page
      title="Майно"
      subtitle="Перелік карток майна, інвентарний облік, пошук і фільтрація"
      actions={
        <Button type="primary" href={createLinkProps.href} onClick={createLinkProps.onClick}>
          Створити майно
        </Button>
      }
    >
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
          <InventoryFilterDrawer filters={filters} onApply={applyFilters} />
        </Flex>

        <InventoryFilterChips
          filters={filters}
          clearFilter={clearFilter}
          clearFilters={clearFilters}
          holderScope={holderScope}
          onHolderScopeChange={setHolderScope}
        />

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
            filters={filters}
            holderScope={holderScope}
          />
        )}
      </Space>
    </Page>
  );
}
