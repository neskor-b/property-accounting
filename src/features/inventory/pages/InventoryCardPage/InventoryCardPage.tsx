import { getRouteApi } from '@tanstack/react-router';
import { App as AntdApp, Button, Flex, Popconfirm } from 'antd';
import {
  useInventoryArchiveMutation,
  useInventoryCardQuery,
  useInventoryUpdateMutation,
} from '../../api/inventory-api';
import { Page, LoadingState, AlertState, EmptyState } from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { InventorySummary } from '../../ui/InventorySummary';
import { inventoryUpdateRequestFrom, type ServiceTermAction } from '../../model/inventory-form-request';
import type { InventoryFormValues } from '../../model/inventory-form-schema';
import { InventoryCardTabs } from '../../ui/InventoryCardTabs';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');

export function InventoryCardPage() {
  const { notification } = AntdApp.useApp();
  const { inventoryId } = inventoryCardRoute.useParams();
  const { tab } = inventoryCardRoute.useSearch();
  const navigate = inventoryCardRoute.useNavigate();
  const card = useInventoryCardQuery(inventoryId);
  const update = useInventoryUpdateMutation(inventoryId);
  const archive = useInventoryArchiveMutation(inventoryId);

  async function saveInventoryDetails(values: InventoryFormValues, termAction: ServiceTermAction): Promise<void> {
    if (!card.data) return;
    await update.mutateAsync(inventoryUpdateRequestFrom({ values, inventory: card.data, termAction }));
  }

  // A rejected archive (e.g. a nonzero balance) stays on the card and is surfaced as a toast.
  async function archiveInventory(): Promise<void> {
    try {
      await archive.mutateAsync();
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося архівувати картку'));
    }
  }

  if (card.isLoading || card.isError || !card.data) {
    return (
      <Page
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
  return (
    <Page
      title={inventory.name}
      subtitle="Картка майна, історія руху, архівний стан і пов’язані операції"
      actions={
        inventory.isActive ? (
          <Popconfirm
            title="Архівувати картку майна?"
            description="Архівна картка не пропонується у формах створення операцій."
            okText="Архівувати"
            cancelText="Скасувати"
            onConfirm={() => {
              void archiveInventory();
            }}
          >
            <Button danger loading={archive.isPending}>
              Архівувати
            </Button>
          </Popconfirm>
        ) : undefined
      }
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
    </Page>
  );
}
