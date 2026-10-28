import { Alert, App as AntdApp, Button, Flex, Space, Typography } from 'antd';
import { FileExcelOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { failureNotification, RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useExportedFileNotice } from '../../../../renderer/lib/use-exported-file-notice';
import {
  AddInventoryMenu,
  ColumnPicker,
  Page,
  RouteSearchField,
} from '../../../../renderer/lib/components';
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

const searchFieldLabel = 'Номенклатурний номер, інвентарний номер або найменування';
const exportFailureMessage = 'Не вдалося експортувати перелік майна';

function inventorySearchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити майно';
}

export function InventoryPage() {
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
  const showExportedFile = useExportedFileNotice((filePath) =>
    openInventoryExport.mutateAsync({ filePath }),
  );
  const isSelectionRestricted = query !== '' || hasAppliedFilters;
  const isListEmpty = (search.data?.total ?? 0) === 0;

  async function exportList(): Promise<void> {
    try {
      const outcome = await exportInventoryList.mutateAsync(
        inventoryExportListRequestFrom(query, filters, holderScope),
      );
      // A cancelled save dialog is not a failure, so it shows nothing.
      if (outcome.status === 'CREATED') {
        showExportedFile({
          title: 'Перелік майна експортовано',
          filePath: outcome.filePath,
          detail: `${outcome.rowCount} поз.`,
        });
      }
    } catch (error) {
      notification.error(failureNotification(error, exportFailureMessage));
    }
  }

  return (
    <Page
      stickyHeader={false}
      title="Майно"
      subtitle="Перелік карток майна, інвентарний облік, пошук і фільтрація"
      actions={
        <Flex gap="small">
          <Button
            icon={<FileExcelOutlined aria-hidden="true" />}
            loading={exportInventoryList.isPending}
            disabled={isListEmpty}
            onClick={() => void exportList()}
          >
            Експортувати в Excel
          </Button>
          <AddInventoryMenu />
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
