import { getRouteApi } from '@tanstack/react-router';
import { Descriptions } from 'antd';
import type { PublicError } from '../../../shared/contracts';
import {
  InventoryRendererError,
  useInventoryCardQuery,
  useInventoryUpdateMutation,
} from '../api/inventory-api';
import { formatInventoryHryvnia } from '../lib/formatInventoryHryvnia';
import { PageTitle, LoadingState, AlertState, EmptyState } from '../../../renderer/lib/components';
import { InventorySummary } from '../ui/InventorySummary.tsx';
import { formatQuantity } from '../../../renderer/lib/utils';
import { inventoryFormValuesToRequest } from '../model/inventory-form-request';
import type { InventoryFormValues } from '../model/inventory-form-schema';
import { InventoryCardTabs } from '../ui/InventoryCardTabs';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');

// The backend already carries a stable error code (InventoryRendererError.publicError.code); the
// form uses it to place the refusal next to the field that fixes it (§9). A non-renderer error is
// an unexpected preload rejection with no known code, so it falls back to a generic one.
function updateSaveFailure(error: Error | null): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof InventoryRendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: 'Не вдалося зберегти зміни' };
}

export function InventoryCardPage() {
  const { inventoryId } = inventoryCardRoute.useParams();
  const { tab } = inventoryCardRoute.useSearch();
  const navigate = inventoryCardRoute.useNavigate();
  const card = useInventoryCardQuery(inventoryId);
  const update = useInventoryUpdateMutation(inventoryId);

  async function saveInventoryDetails(values: InventoryFormValues): Promise<void> {
    await update.mutateAsync(inventoryFormValuesToRequest(values));
  }

  if (card.isLoading) {
    return <LoadingState description="Завантаження картки майна…" />;
  }
  if (card.isError) {
    return <AlertState description="Не вдалося завантажити картку майна" />;
  }
  if (!card.data) {
    return <EmptyState description="Картку майна не знайдено" />;
  }

  const inventory = card.data;
  return (
    <section aria-labelledby="inventory-card-title">
      <PageTitle id="inventory-card-title" fallbackTo="/inventory">
        {inventory.name}
      </PageTitle>
      {/* <Descriptions
        bordered
        column={2}
        items={[
          { key: 'number', label: 'Інвентарний номер', children: inventory.inventoryNumber },
          { key: 'unit', label: 'Одиниця виміру', children: inventory.unit },
          {
            key: 'quantity',
            label: 'Загальна кількість',
            children: formatQuantity(inventory.totalQuantityMilli, inventory.unit),
          },
          {
            key: 'value',
            label: 'Поточна вартість',
            children: formatInventoryHryvnia(inventory.totalValueMinor),
          },
          { key: 'book', label: 'Книга обліку', children: inventory.bookName ?? '—' },
          { key: 'sheet', label: 'Аркуш', children: inventory.sheet ?? '—' },
        ]}
      /> */}
      <InventorySummary inventory={inventory} />
      <InventoryCardTabs
        inventory={inventory}
        tab={tab}
        onTabChange={(nextTab) => navigate({ search: (current) => ({ ...current, tab: nextTab }) })}
        saveInventoryDetails={saveInventoryDetails}
        saveFailure={updateSaveFailure(update.error)}
        isSaving={update.isPending}
      />
    </section>
  );
}
