import { getRouteApi } from '@tanstack/react-router';
import { DownOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Dropdown, Flex } from 'antd';
import type { MenuProps } from 'antd';
import { useState } from 'react';
import {
  useInventoryArchiveMutation,
  useInventoryCancelServiceMutation,
  useInventoryCardQuery,
  useInventoryUpdateMutation,
} from '../../api/inventory-api';
import { Page, LoadingState, AlertState, EmptyState } from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { InventorySummary } from '../../ui/InventorySummary';
import { inventoryUpdateRequestFrom } from '../../model/inventory-form-request';
import type { InventoryFormValues } from '../../model/inventory-form-schema';
import { InventoryCardTabs } from '../../ui/InventoryCardTabs';
import { StartServiceModal } from '../../ui/StartServiceModal';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');

export function InventoryCardPage() {
  const { notification, modal } = AntdApp.useApp();
  const { inventoryId } = inventoryCardRoute.useParams();
  const { tab } = inventoryCardRoute.useSearch();
  const navigate = inventoryCardRoute.useNavigate();
  const card = useInventoryCardQuery(inventoryId);
  const update = useInventoryUpdateMutation(inventoryId);
  const archive = useInventoryArchiveMutation(inventoryId);
  const cancelService = useInventoryCancelServiceMutation(inventoryId);
  const [isStartingService, setIsStartingService] = useState(false);

  async function saveInventoryDetails(values: InventoryFormValues): Promise<void> {
    if (!card.data) return;
    await update.mutateAsync(inventoryUpdateRequestFrom({ values, inventory: card.data }));
  }

  // A rejected archive (e.g. a nonzero balance) stays on the card and is surfaced as a toast.
  async function archiveInventory(): Promise<void> {
    try {
      await archive.mutateAsync();
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося архівувати картку'));
    }
  }

  async function cancelInventoryService(): Promise<void> {
    try {
      await cancelService.mutateAsync();
      notification.success({ message: 'Експлуатацію скасовано' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося скасувати експлуатацію'));
    }
  }

  if (card.isLoading || card.isError || !card.data) {
    return (
      <Page
        backTo="/inventory"
        title="Картка майна"
        subtitle="Картка майна, історія руху, архівний стан і пов’язані операції"
      >
        {card.isLoading ? <LoadingState description="Завантаження картки майна…" /> : null}
        {card.isError ? <AlertState description="Не вдалося завантажити картку майна" /> : null}
        {!card.isLoading && !card.isError && !card.data ? (
          <EmptyState description="Картку майна не знайдено" />
        ) : null}
      </Page>
    );
  }

  const inventory = card.data;
  const serviceStateKind = inventory.serviceState.kind;
  const canStartService = serviceStateKind === 'STORED';
  const canCancelService = serviceStateKind === 'IN_SERVICE' || serviceStateKind === 'WITHDRAWN';
  const actionItems: MenuProps['items'] = [
    ...(canStartService ? [{ key: 'start-service', label: 'Почати експлуатацію' }] : []),
    ...(canCancelService ? [{ key: 'cancel-service', label: 'Скасувати експлуатацію' }] : []),
    ...(inventory.isActive ? [{ key: 'archive', label: 'Архівувати', danger: true }] : []),
  ];

  function selectAction(key: string): void {
    if (key === 'start-service') {
      setIsStartingService(true);
    } else if (key === 'cancel-service') {
      modal.confirm({
        title: 'Скасувати експлуатацію?',
        content: 'Картка повернеться на зберігання, ніби експлуатацію не починали',
        okText: 'Скасувати експлуатацію',
        cancelText: 'Не скасовувати',
        onOk: cancelInventoryService,
      });
    } else if (key === 'archive') {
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
      backTo="/inventory"
      title={inventory.name}
      subtitle="Картка майна, історія руху, архівний стан і пов’язані операції"
      titleActions={(
        <Dropdown
          trigger={['click']}
          menu={{
            items: actionItems.length > 0 ? actionItems : [{ key: 'empty', label: 'Немає доступних дій', disabled: true }],
            onClick: ({ key }) => selectAction(key),
          }}
          disabled={archive.isPending || cancelService.isPending}
        >
          <Button loading={archive.isPending || cancelService.isPending}>
            Дії <DownOutlined aria-hidden="true" />
          </Button>
        </Dropdown>
      )}
    >
      <Flex vertical gap="large">
        <InventorySummary inventory={inventory} />
        <InventoryCardTabs
          inventory={inventory}
          tab={tab}
          onTabChange={(nextTab) =>
            navigate({ search: (current) => ({ ...current, tab: nextTab }) })
          }
          saveInventoryDetails={saveInventoryDetails}
          isSaving={update.isPending}
        />
      </Flex>
      <StartServiceModal
        target={{ kind: 'IDS', ids: [inventory.id] }}
        cardCount={1}
        open={isStartingService}
        onClose={() => setIsStartingService(false)}
      />
    </Page>
  );
}
