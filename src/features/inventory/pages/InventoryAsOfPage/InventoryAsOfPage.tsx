import { Alert, App as AntdApp, Button, DatePicker, Flex, Space } from 'antd';
import dayjs from 'dayjs';
import { failureNotification, RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useExportedFileNotice } from '../../../../renderer/lib/use-exported-file-notice';
import { ColumnPicker, Page, RouteSearchField } from '../../../../renderer/lib/components';
import {
  useExportInventoryAsOfMutation,
  useOpenInventoryExportMutation,
} from '../../api/inventory-api';
import { inventoryExportListRequestFrom } from '../../model/inventory-list-filters';
import { inventoryColumns } from '../../model/inventory-table-columns';
import { useInventoryAsOfSearch } from '../../model/useInventoryAsOfSearch';
import { AsOfContradictionsAlert } from '../../ui/AsOfContradictionsAlert';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryListFooter } from '../../ui/InventoryListFooter';
import { InventoryTable } from '../../ui/InventoryTable';

const searchFieldLabel = 'Номенклатурний номер, інвентарний номер або найменування';
const exportFailureMessage = 'Не вдалося експортувати залишки на дату';

function searchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити залишки на дату';
}

export function InventoryAsOfPage() {
  const { notification } = AntdApp.useApp();
  const {
    allInventory,
    asOf,
    today,
    setAsOf,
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
  } = useInventoryAsOfSearch();
  const exportAsOf = useExportInventoryAsOfMutation();
  const openInventoryExport = useOpenInventoryExportMutation();
  const showExportedFile = useExportedFileNotice((filePath) =>
    openInventoryExport.mutateAsync({ filePath }),
  );
  const isSelectionEmpty = (search.data?.total ?? 0) === 0;

  async function exportList(): Promise<void> {
    try {
      const outcome = await exportAsOf.mutateAsync({
        ...inventoryExportListRequestFrom(query, filters, holderScope),
        asOf,
      });
      // A cancelled save dialog is not a failure, so it shows nothing.
      if (outcome.status === 'CREATED') {
        showExportedFile({
          title: 'Залишки на дату експортовано',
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
      backTo="/tools"
      title="Залишки на дату"
      subtitle="Що було в особи чи на місці зберігання станом на обрану дату"
      actions={
        <Button
          loading={exportAsOf.isPending}
          disabled={isSelectionEmpty}
          onClick={() => void exportList()}
        >
          Експортувати
        </Button>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Flex gap="middle" align="center" justify="space-between" wrap>
          <Flex gap="middle" align="center">
            <DatePicker
              aria-label="Станом на дату"
              value={dayjs(asOf, 'YYYY-MM-DD')}
              onChange={(date) => setAsOf(date ? date.format('YYYY-MM-DD') : undefined)}
              disabledDate={(date) => date.format('YYYY-MM-DD') > today}
              allowClear={false}
              format="DD.MM.YYYY"
              placeholder="Оберіть дату"
            />
            <RouteSearchField label={searchFieldLabel} routeText={query} onCommit={commitQuery} />
          </Flex>
          <Flex gap="small">
            <ColumnPicker table={inventoryColumns} />
            <InventoryFilterDrawer
              filters={filters}
              onApply={applyFilters}
              selection={{ query, context: { kind: 'AS_OF', asOf } }}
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

        <AsOfContradictionsAlert contradictions={search.data?.contradictions ?? []} />

        {search.isError ? (
          <Alert type="error" showIcon title={searchErrorMessage(search.error)} />
        ) : (
          <InventoryTable
            footer={
              <InventoryListFooter
                selection={{ isFetching: search.isFetching, total: search.data?.total }}
                overall={{
                  isFetching: allInventory.isFetching,
                  isError: allInventory.isError,
                  total: allInventory.data?.total,
                }}
                isRestricted={query !== '' || hasAppliedFilters}
              />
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
            filters={filters}
            holderScope={holderScope}
          />
        )}
      </Space>
    </Page>
  );
}
