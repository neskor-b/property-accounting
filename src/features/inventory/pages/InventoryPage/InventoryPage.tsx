import { Alert, App as AntdApp, Button, Flex, Input, Space, Typography } from 'antd';
import { Link, useLinkProps } from '@tanstack/react-router';
import { useState } from 'react';
import type { InventoryStartServiceRequest } from '../../../../shared/schemas';
import {
  failureNotification,
  RendererError,
} from '../../../../renderer/lib/invoke-accounting-api';
import { Page } from '../../../../renderer/lib/components';
import {
  useExportInventoryListMutation,
  useOpenInventoryExportMutation,
} from '../../api/inventory-api';
import {
  inventoryExportListRequestFrom,
  inventoryListFilterRequestFrom,
} from '../../model/inventory-list-filters';
import { useInventorySearch } from '../../model/useInventorySearch';
import { useInventorySelection } from '../../model/useInventorySelection';
import { InventoryBulkActions } from '../../ui/InventoryBulkActions';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryTable } from '../../ui/InventoryTable';
import { StartServiceModal } from '../../ui/StartServiceModal';

const searchFieldLabel = 'Інвентарний номер або найменування';
const exportFailureMessage = 'Не вдалося експортувати перелік майна';
const openFailureMessage = 'Не вдалося відкрити файл';
// The IDS target's own bound (`inventoryStartServiceRequestSchema`); a larger selection is addressed
// by its filters through «Вибрати всі за фільтром».
const startServiceIdsLimit = 1000;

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
    params,
    query,
    search,
    setEnteredQuery,
    setHolderScope,
    setPage,
  } = useInventorySearch();
  const exportInventoryList = useExportInventoryListMutation();
  const openInventoryExport = useOpenInventoryExportMutation();
  const isListEmpty = (search.data?.total ?? 0) === 0;
  const selection = useInventorySelection(params);
  const [isStartServiceOpen, setStartServiceOpen] = useState(false);
  const pageItems = search.data?.items ?? [];
  const matchingCount = search.data?.total ?? 0;
  const selectedCount = selection.allMatching ? matchingCount : selection.selectedIds.length;
  const isWholePageSelected =
    pageItems.length > 0 && pageItems.every((inventory) => selection.selectedIds.includes(inventory.id));
  // «Усі за фільтром» addresses the exact filters the current search was sent with, so the action
  // starts the same cards the list shows — including those on pages never opened.
  const startServiceTarget: InventoryStartServiceRequest['target'] = selection.allMatching
    ? { kind: 'FILTER', filters: inventoryListFilterRequestFrom(query, filters) }
    : { kind: 'IDS', ids: [...selection.selectedIds] };

  function openStartService(): void {
    if (!selection.allMatching && selection.selectedIds.length > startServiceIdsLimit) {
      notification.warning({
        message: `Можна вибрати не більше ${startServiceIdsLimit} карток`,
        description: 'Щоб діяти над більшою кількістю, звузьте фільтри й скористайтеся «Вибрати всі за фільтром».',
      });
      return;
    }
    setStartServiceOpen(true);
  }

  /** Відкриває сам файл; якщо система не має чим — показує його в теці, і це теж успіх. */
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
      // Скасування діалогу збереження — не помилка (рішення 81 спеки): без повідомлення.
      if (outcome.status === 'CREATED') {
        // Ключ від шляху: нотифікації накопичуються, і кожна має закриватися своєю кнопкою.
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

        {selectedCount > 0 ? (
          <Flex gap="middle" align="center" wrap>
            <InventoryBulkActions selectedCount={selectedCount} onStartService={openStartService} />
            {selection.allMatching ? (
              <Typography.Text>Вибрано всі {matchingCount} за фільтром.</Typography.Text>
            ) : isWholePageSelected && matchingCount > selection.selectedIds.length ? (
              <>
                <Typography.Text>Вибрано {pageItems.length} на сторінці.</Typography.Text>
                <Button type="link" onClick={selection.selectAllMatching}>
                  Вибрати всі {matchingCount} за фільтром
                </Button>
              </>
            ) : null}
            <Button type="link" onClick={selection.clear}>
              Скасувати вибір
            </Button>
          </Flex>
        ) : null}

        {search.isError ? (
          <Alert type="error" showIcon title={inventorySearchErrorMessage(search.error)} />
        ) : (
          <InventoryTable
            items={pageItems}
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
            // Under «усі за фільтром» every row of the list is in the selection; unticking one
            // falls back to an explicit list of ids.
            selectedIds={selection.allMatching ? pageItems.map((inventory) => inventory.id) : selection.selectedIds}
            onSelectionChange={selection.select}
          />
        )}
      </Space>
      <StartServiceModal
        target={startServiceTarget}
        cardCount={selectedCount}
        open={isStartServiceOpen}
        onClose={() => setStartServiceOpen(false)}
        onStarted={selection.clear}
      />
    </Page>
  );
}
