import { Alert, App as AntdApp, Button, DatePicker, Flex, Space } from 'antd';
import dayjs from 'dayjs';
import { failureNotification, RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useExportedFileNotice } from '../../../../renderer/lib/use-exported-file-notice';
import { Page, RouteSearchField } from '../../../../renderer/lib/components';
import {
  useExportInventoryTurnoverMutation,
  useOpenInventoryExportMutation,
} from '../../api/inventory-api';
import { inventoryTurnoverRequestFrom } from '../../model/inventory-turnover-request';
import { turnoverTreeRows } from '../../model/turnover-table-rows';
import { useInventoryTurnoverSearch } from '../../model/useInventoryTurnoverSearch';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryTurnoverTable } from '../../ui/InventoryTurnoverTable';

const searchFieldLabel = 'Номенклатурний номер, інвентарний номер або найменування';
const exportFailureMessage = 'Не вдалося експортувати оборотну відомість';
const dateFormat = 'YYYY-MM-DD';

function searchErrorMessage(error: Error | null): string {
  return error instanceof RendererError
    ? error.message
    : 'Не вдалося завантажити оборотну відомість';
}

export function InventoryTurnoverPage() {
  const { notification } = AntdApp.useApp();
  const {
    from,
    to,
    today,
    setPeriod,
    query,
    commitQuery,
    filters,
    applyFilters,
    clearFilter,
    clearFilters,
    hasAppliedFilters,
    turnover,
  } = useInventoryTurnoverSearch();
  const exportTurnover = useExportInventoryTurnoverMutation();
  const openInventoryExport = useOpenInventoryExportMutation();
  const showExportedFile = useExportedFileNotice((filePath) =>
    openInventoryExport.mutateAsync({ filePath }),
  );
  const isStatementEmpty = (turnover.data?.items.length ?? 0) === 0;

  async function exportStatement(): Promise<void> {
    try {
      const outcome = await exportTurnover.mutateAsync(
        inventoryTurnoverRequestFrom({ query, filters, from, to }),
      );
      // A cancelled save dialog is not a failure, so it shows nothing.
      if (outcome.status === 'CREATED') {
        showExportedFile({
          title: 'Оборотну відомість експортовано',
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
      title="Оборотна відомість"
      subtitle="Залишок на початок, надійшло, вибуло й залишок на кінець за період у розрізі відповідальних осіб і місць зберігання"
      actions={
        <Button
          loading={exportTurnover.isPending}
          disabled={isStatementEmpty}
          onClick={() => void exportStatement()}
        >
          Експортувати
        </Button>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Flex gap="middle" align="center" justify="space-between" wrap>
          <Flex gap="middle" align="center">
            <DatePicker.RangePicker
              aria-label="Період"
              value={[dayjs(from, dateFormat), dayjs(to, dateFormat)]}
              onChange={(dates) =>
                setPeriod(dates?.[0]?.format(dateFormat), dates?.[1]?.format(dateFormat))
              }
              disabledDate={(date) => date.format(dateFormat) > today}
              allowClear={false}
              format="DD.MM.YYYY"
              placeholder={['Початок', 'Кінець']}
            />
            <RouteSearchField label={searchFieldLabel} routeText={query} onCommit={commitQuery} />
          </Flex>
          <InventoryFilterDrawer
            filters={filters}
            onApply={applyFilters}
            selection={{ query, context: { kind: 'TURNOVER', from, to } }}
          />
        </Flex>

        <InventoryFilterChips
          filters={filters}
          clearFilter={clearFilter}
          clearFilters={clearFilters}
        />

        {turnover.data?.hasContradiction ? (
          <Alert
            type="warning"
            showIcon
            title="Суперечливі дати операцій"
            description="У деяких тримачів залишок на початок чи кінець від’ємний: операцію внесено заднім числом раніше за надходження. Такі рядки позначені, їхня вартість не оцінюється. Перевірте дати операцій."
          />
        ) : null}

        {turnover.isError ? (
          <Alert type="error" showIcon title={searchErrorMessage(turnover.error)} />
        ) : (
          <InventoryTurnoverTable
            rows={turnoverTreeRows(turnover.data?.items ?? [])}
            totals={
              turnover.data?.totals ?? {
                positionCount: 0,
                openingValueMinor: 0,
                receivedValueMinor: 0,
                issuedValueMinor: 0,
                closingValueMinor: 0,
              }
            }
            loading={turnover.isFetching}
            hasAppliedFilters={hasAppliedFilters}
            onClearFilters={clearFilters}
          />
        )}
      </Space>
    </Page>
  );
}
