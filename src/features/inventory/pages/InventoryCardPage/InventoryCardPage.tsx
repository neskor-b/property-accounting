import { getRouteApi } from '@tanstack/react-router';
import { useId } from 'react';
import { DownOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Dropdown, Flex, Typography } from 'antd';
import type { MenuProps } from 'antd';
import {
  useInventoryArchiveMutation,
  useInventoryCardQuery,
  useInventoryDeleteMutation,
  useInventoryUpdateMutation,
  useInventoryUsageQuery,
} from '../../api/inventory-api';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { InventorySummary } from '../../ui/InventorySummary';
import { inventoryUpdateRequestFrom } from '../../model/inventory-form-request';
import { buildInventoryAllocationRows } from '../../model/buildInventoryAllocationRows';
import { initialExpandedKeys } from '../../model/buildAllocationTree';
import type { InventoryDetailsFormValues } from '../../model/inventory-form-schema';
import { InventoryCardTabs } from '../../ui/InventoryCardTabs';
import { inventoryDeletionMessage } from '../../lib/inventory-deletion-message';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');

/** Shows the routed card and owns navigation after its confirmed deletion. */
export function InventoryCardPage() {
  const { notification, modal } = AntdApp.useApp();
  const { inventoryId } = inventoryCardRoute.useParams();
  const { tab, holdersExpanded } = inventoryCardRoute.useSearch();
  const navigate = inventoryCardRoute.useNavigate();
  const card = useInventoryCardQuery(inventoryId);
  const update = useInventoryUpdateMutation(inventoryId);
  const archive = useInventoryArchiveMutation(inventoryId);
  const usage = useInventoryUsageQuery(inventoryId);
  const deletion = useInventoryDeleteMutation(inventoryId);
  const deletionReasonId = useId();
  const isChanging = update.isPending || archive.isPending || deletion.isPending;

  const deletionReason = usage.isError
    ? 'Не вдалося перевірити використання картки. Повторіть перевірку.'
    : usage.isPending || usage.isFetching || usage.data === undefined
      ? 'Перевіряємо використання картки…'
      : usage.data.links.length > 0
        ? inventoryDeletionMessage(usage.data.links)
        : null;

  async function saveInventoryDetails(values: InventoryDetailsFormValues): Promise<void> {
    if (isChanging) return;
    await update.mutateAsync(inventoryUpdateRequestFrom(values));
  }

  async function deleteInventory(): Promise<void> {
    try {
      await deletion.mutateAsync();
      notification.success({ message: 'Картку майна видалено' });
      await navigate({ to: '/inventory' });
    } catch (error) {
      const refusal = publicErrorOf(error, 'Не вдалося видалити картку майна');
      notification.error(
        refusal?.code === 'INVENTORY_ITEM_IN_USE'
          ? {
              message: 'Не вдалося видалити картку майна',
              description: inventoryDeletionMessage(refusal.links),
            }
          : failureNotification(error, 'Не вдалося видалити картку майна'),
      );
    }
  }

  // A rejected archive (e.g. a nonzero balance) stays on the card and is surfaced as a toast.
  async function archiveInventory(): Promise<void> {
    try {
      await archive.mutateAsync();
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося архівувати картку'));
    }
  }

  const inventory = card.data;
  // Service is changed by operations on shares from the «Розподіл» tab (share spec §5.1).
  const actionItems: MenuProps['items'] = [
    ...(inventory?.isActive ? [{ key: 'archive', label: 'Архівувати', danger: true }] : []),
    {
      key: 'delete',
      danger: true,
      disabled: deletionReason !== null,
      style: deletionReason ? { height: 'auto', paddingBlock: 6 } : undefined,
      label: (
        <>
          <div>Видалити</div>
          {deletionReason ? (
            <Typography.Text
              type="secondary"
              style={{ display: 'block', maxWidth: 320, whiteSpace: 'normal', lineHeight: 1.4 }}
            >
              {deletionReason}
            </Typography.Text>
          ) : null}
        </>
      ),
    },
    ...(usage.isError
      ? [{ key: 'retry-usage', label: 'Повторити перевірку', disabled: usage.isFetching }]
      : []),
  ];

  function selectAction(key: string): void {
    if (isChanging) return;
    if (key === 'retry-usage') void usage.refetch();
    if (key === 'delete' && deletionReason === null) {
      modal.confirm({
        title: 'Видалити картку майна?',
        content:
          'Картку буде видалено безповоротно. Її номенклатурний та інвентарний номери можна буде використати повторно.',
        okText: 'Видалити',
        cancelText: 'Скасувати',
        okButtonProps: { danger: true },
        onOk: deleteInventory,
      });
    }
    if (key === 'archive') {
      modal.confirm({
        title: 'Архівувати картку майна?',
        content: 'Архівна картка не пропонується у формах створення операцій.',
        okText: 'Архівувати',
        okButtonProps: { danger: true },
        cancelText: 'Скасувати',
        onOk: archiveInventory,
      });
    }
  }

  return (
    <Page
      stickyHeader={false}
      backTo="/inventory"
      title={inventory ? inventory.name : 'Картка майна'}
      subtitle="Картка майна, історія руху, архівний стан і пов’язані операції"
      titleActions={
        inventory ? (
          <Flex vertical align="end" gap="small">
            <Dropdown
              trigger={['click']}
              menu={{
                items: actionItems,
                onClick: ({ key }) => selectAction(key),
              }}
              disabled={isChanging}
            >
              <Button
                loading={archive.isPending || deletion.isPending}
                disabled={isChanging}
                aria-describedby={deletionReason ? deletionReasonId : undefined}
              >
                Дії <DownOutlined aria-hidden="true" />
              </Button>
            </Dropdown>
            {/* Disabled menu items are skipped by keyboard navigation, so their reason also has a focus target. */}
            {deletionReason ? (
              <Typography.Text
                id={deletionReasonId}
                tabIndex={0}
                role="status"
                type="secondary"
                style={{ maxWidth: 320 }}
              >
                {deletionReason}
              </Typography.Text>
            ) : null}
          </Flex>
        ) : undefined
      }
    >
      <QueryState
        query={card}
        loading="Завантаження картки майна…"
        failed="Не вдалося завантажити картку майна"
        missing="Картку майна не знайдено"
      >
        {(loaded) => (
          <Flex vertical gap="large" inert={deletion.isPending} aria-busy={deletion.isPending}>
            <InventorySummary inventory={loaded} />
            <InventoryCardTabs
              inventory={loaded}
              tab={tab}
              onTabChange={(nextTab) =>
                navigate({ search: (current) => ({ ...current, tab: nextTab }) })
              }
              allocationView={{
                expandedKeys: initialExpandedKeys(
                  buildInventoryAllocationRows(loaded.holderDistribution),
                  holdersExpanded,
                ),
                // Expanding a row refines this screen, not a step the history arrows should replay.
                onExpandedKeysChange: (keys) =>
                  navigate({
                    search: (current) => ({ ...current, holdersExpanded: [...keys] }),
                    replace: true,
                    resetScroll: false,
                  }),
              }}
              saveInventoryDetails={saveInventoryDetails}
              isSaving={update.isPending}
            />
          </Flex>
        )}
      </QueryState>
    </Page>
  );
}
