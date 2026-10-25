import { Alert, App as AntdApp, Button, Flex, Space, Typography } from 'antd';
import { Link, useLinkProps } from '@tanstack/react-router';
import { failureNotification, RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { ColumnPicker, Page, RouteSearchField } from '../../../../renderer/lib/components';
import {
  useExportInventoryListMutation,
  useOpenInventoryExportMutation,
} from '../../api/inventory-api';
import { inventoryExportListRequestFrom } from '../../model/inventory-list-filters';
import { inventoryColumns } from '../../model/inventory-table-columns';
import { useInventorySearch } from '../../model/useInventorySearch';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryTable } from '../../ui/InventoryTable';

const searchFieldLabel = 'Інвентарний номер або найменування';
const exportFailureMessage = 'Не вдалося експортувати перелік майна';
const openFailureMessage = 'Не вдалося відкрити файл';

function inventorySearchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити майно';
}

export function InventoryPage() {
  const createLinkProps = useLinkProps({ to: '/inventory/new' });
  const { notification } = AntdApp.useApp();
  const {
    allInventory,
    applyFilters,
    clearFilter,
    clearFilters,
    commitQuery,
    filters,
    hasAppliedFilters,
    holderScope,
    page,
    pageSize,
    onPageSizeChange,
    query,
    search,
    setHolderScope,
    setPage,
    setSort,
    sort,
  } = useInventorySearch();
  const exportInventoryList = useExportInventoryListMutation();
  const openInventoryExport = useOpenInventoryExportMutation();
  const isSelectionRestricted = query !== '' || hasAppliedFilters;
  const isListEmpty = (search.data?.total ?? 0) === 0;

  /** Opens the file itself; if the system has nothing to open it with, shows it in the folder, and that is also a success. */
  async function openExportedFile(filePath: string, notificationKey: string): Promise<void> {
    try {
      await openInventoryExport.mutateAsync({ filePath });
      notification.destroy(notificationKey);
    } catch (error) {
      notification.error(failureNotification(error, openFailureMessage));
    }
  }

  async function exportList(): Promise<void> {
    try {
      const outcome = await exportInventoryList.mutateAsync(
        inventoryExportListRequestFrom(query, filters, holderScope),
      );
      // A cancelled save dialog is not a failure, so it shows nothing.
      if (outcome.status === 'CREATED') {
        // Keyed by path: notifications accumulate, and each must be dismissed by its own button.
        const notificationKey = `inventory-export:${outcome.filePath}`;
        notification.success({
          key: notificationKey,
          message: 'Перелік майна експортовано',
          description: `${outcome.filePath} · ${outcome.rowCount} поз.`,
          btn: (
            <Button
              size="small"
              type="primary"
              onClick={() => void openExportedFile(outcome.filePath, notificationKey)}
            >
              Відкрити
            </Button>
          ),
        });
      }
    } catch (error) {
      notification.error(failureNotification(error, exportFailureMessage));
    }
  }

  return (
    <Page
      stickyHeader
      title="Майно"
      subtitle="Перелік карток майна, інвентарний облік, пошук і фільтрація"
      actions={
        <Flex gap="small">
          <Button
            loading={exportInventoryList.isPending}
            disabled={isListEmpty}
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
          <RouteSearchField label={searchFieldLabel} routeText={query} onCommit={commitQuery} />
          <Flex gap="small">
            <ColumnPicker table={inventoryColumns} />
            <InventoryFilterDrawer
              filters={filters}
              onApply={applyFilters}
              selection={{ query, context: { kind: 'CURRENT' } }}
            />
          </Flex>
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
            footer={
              <Flex gap="large" align="center" wrap="wrap" role="status" aria-live="polite">
                <Typography.Text>
                  {isSelectionRestricted ? 'За пошуком і фільтрами: ' : 'Усього позицій: '}
                  <Typography.Text strong>
                    {search.isFetching ? '…' : (search.data?.total ?? 0).toLocaleString('uk-UA')}
                  </Typography.Text>
                </Typography.Text>
                {isSelectionRestricted && (
                  <Typography.Text type="secondary">
                    Усього позицій:{' '}
                    <Typography.Text strong>
                      {allInventory.isError
                        ? 'Не вдалося завантажити'
                        : allInventory.isFetching
                          ? '…'
                          : (allInventory.data?.total ?? 0).toLocaleString('uk-UA')}
                    </Typography.Text>
                  </Typography.Text>
                )}
              </Flex>
            }
            items={search.data?.items ?? []}
            loading={search.isFetching}
            page={page}
            pageSize={pageSize}
            onPageSizeChange={onPageSizeChange}
            total={search.data?.total ?? 0}
            onPageChange={setPage}
            sort={sort}
            onSortChange={setSort}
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
