import { Alert, App as AntdApp, Button, DatePicker, Flex, Space } from 'antd';
import dayjs from 'dayjs';
import { failureNotification, RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { Page, RouteSearchField } from '../../../../renderer/lib/components';
import {
  useExportInventoryAsOfMutation,
  useOpenInventoryExportMutation,
} from '../../api/inventory-api';
import { inventoryExportListRequestFrom } from '../../model/inventory-list-filters';
import { useInventoryAsOfSearch } from '../../model/useInventoryAsOfSearch';
import { AsOfContradictionsAlert } from '../../ui/AsOfContradictionsAlert';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryTable } from '../../ui/InventoryTable';

const searchFieldLabel = 'Інвентарний номер або найменування';
const exportFailureMessage = 'Не вдалося експортувати залишки на дату';
const openFailureMessage = 'Не вдалося відкрити файл';

function searchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити залишки на дату';
}

export function InventoryAsOfPage() {
  const { notification } = AntdApp.useApp();
  const {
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
    query,
    search,
    setHolderScope,
    setPage,
    setSort,
    sort,
  } = useInventoryAsOfSearch();
  const exportAsOf = useExportInventoryAsOfMutation();
  const openInventoryExport = useOpenInventoryExportMutation();
  const isSelectionEmpty = (search.data?.total ?? 0) === 0;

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
      const outcome = await exportAsOf.mutateAsync({
        ...inventoryExportListRequestFrom(query, filters, holderScope),
        asOf,
      });
      // A cancelled save dialog is not a failure, so it shows nothing.
      if (outcome.status === 'CREATED') {
        const notificationKey = `inventory-as-of-export:${outcome.filePath}`;
        notification.success({
          key: notificationKey,
          message: 'Залишки на дату експортовано',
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
          <InventoryFilterDrawer
            filters={filters}
            onApply={applyFilters}
            selection={{ query, context: { kind: 'AS_OF', asOf } }}
          />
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
            items={search.data?.items ?? []}
            loading={search.isFetching}
            page={page}
            pageSize={pageSize}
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
