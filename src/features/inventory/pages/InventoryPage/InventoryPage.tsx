import { Alert, App as AntdApp, Button, Flex, Input, Space } from 'antd';
import { Link, useLinkProps } from '@tanstack/react-router';
import {
  failureNotification,
  RendererError,
} from '../../../../renderer/lib/invoke-accounting-api';
import { Page } from '../../../../renderer/lib/components';
import { useExportInventoryListMutation } from '../../api/inventory-api';
import { inventoryExportListRequestFrom } from '../../model/inventory-list-filters';
import { useInventorySearch } from '../../model/useInventorySearch';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryTable } from '../../ui/InventoryTable';

const searchFieldLabel = 'Інвентарний номер або найменування';
const exportFailureMessage = 'Не вдалося експортувати перелік майна';

function inventorySearchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити майно';
}

export function InventoryPage() {
  const createLinkProps = useLinkProps({ to: '/inventory/new' });
  const { notification } = AntdApp.useApp();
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
  const exportInventoryList = useExportInventoryListMutation();
  const isSelectionEmpty = (search.data?.total ?? 0) === 0;

  async function exportList(): Promise<void> {
    try {
      const outcome = await exportInventoryList.mutateAsync(
        inventoryExportListRequestFrom(query, filters, holderScope),
      );
      // Скасування діалогу збереження — не помилка (рішення 81 спеки): без повідомлення.
      if (outcome.status === 'CREATED') {
        notification.success({
          message: 'Перелік майна експортовано',
          description: `${outcome.filePath} · ${outcome.rowCount} поз.`,
        });
      }
    } catch (error) {
      notification.error(failureNotification(error, exportFailureMessage));
    }
  }

  return (
    <Page
      title="Майно"
      subtitle="Перелік карток майна, інвентарний облік, пошук і фільтрація"
      actions={
        <Flex gap="small">
          <Button
            loading={exportInventoryList.isPending}
            disabled={isSelectionEmpty}
            onClick={() => void exportList()}
          >
            Експортувати
          </Button>
          <Button type="primary" href={createLinkProps.href} onClick={createLinkProps.onClick}>
            Створити майно
          </Button>
        </Flex>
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
