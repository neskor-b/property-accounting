import { getRouteApi } from '@tanstack/react-router';
import { Alert, Button, Flex, Popconfirm } from 'antd';
import type { PublicError } from '../../../../shared/contracts';
import {
  useInventoryArchiveMutation,
  useInventoryCardQuery,
  useInventoryUpdateMutation,
} from '../../api/inventory-api';
import { Page, LoadingState, AlertState, EmptyState } from '../../../../renderer/lib/components';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { InventorySummary } from '../../ui/InventorySummary';
import { inventoryFormValuesToRequest } from '../../model/inventory-form-request';
import type { InventoryFormValues } from '../../model/inventory-form-schema';
import { InventoryCardTabs } from '../../ui/InventoryCardTabs';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');

// The backend already carries a stable error code (RendererError.publicError.code); this
// places the refusal next to whatever fixes it (§9). A non-renderer error is an unexpected preload
// rejection with no known code, so it falls back to a generic message. Shared by the update and the
// archive mutation below — both wrap the same transport, so the mapping is one function, not two.
function mutationFailure(error: Error | null, fallbackMessage: string): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof RendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: fallbackMessage };
}

export function InventoryCardPage() {
  const { inventoryId } = inventoryCardRoute.useParams();
  const { tab } = inventoryCardRoute.useSearch();
  const navigate = inventoryCardRoute.useNavigate();
  const card = useInventoryCardQuery(inventoryId);
  const update = useInventoryUpdateMutation(inventoryId);
  const archive = useInventoryArchiveMutation(inventoryId);

  async function saveInventoryDetails(values: InventoryFormValues): Promise<void> {
    await update.mutateAsync(inventoryFormValuesToRequest(values));
  }

  // A rejected archive (e.g. a nonzero balance) is surfaced through `archive.error` below — never
  // by navigating away, so the card visibly stays on screen and stays active (§8.7).
  async function archiveInventory(): Promise<void> {
    try {
      await archive.mutateAsync();
    } catch (error) {
      if (!(error instanceof RendererError)) {
        throw error;
      }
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
  const archiveFailure = mutationFailure(archive.error, 'Не вдалося архівувати картку');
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
        {archiveFailure ? (
          <Alert
            className="inventory-archive-error"
            type="error"
            showIcon
            title={archiveFailure.message}
          />
        ) : null}
        <InventorySummary inventory={inventory} />
        <InventoryCardTabs
          inventory={inventory}
          tab={tab}
          onTabChange={(nextTab) =>
            navigate({ search: (current) => ({ ...current, tab: nextTab }) })
          }
          saveInventoryDetails={saveInventoryDetails}
          saveFailure={mutationFailure(update.error, 'Не вдалося зберегти зміни')}
          isSaving={update.isPending}
        />
      </Flex>
    </Page>
  );
}
