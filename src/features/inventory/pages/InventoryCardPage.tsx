import { getRouteApi } from '@tanstack/react-router';
import { Alert, Descriptions, Empty, Spin, Typography } from 'antd';
import {
  InventoryRendererError,
  useInventoryCardQuery,
  useInventoryUpdateMutation,
} from '../api/inventory-api';
import { formatInventoryHryvnia } from '../lib/formatInventoryHryvnia';
import { formatQuantity } from '../../../renderer/lib/format-quantity';
import { inventoryFormValuesToRequest } from '../model/inventory-form-request';
import type { InventoryFormValues } from '../model/inventory-form-schema';
import { InventoryCardTabs } from '../ui/InventoryCardTabs';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');

function updateErrorMessage(error: Error | null): string | null {
  return error instanceof InventoryRendererError
    ? error.message
    : error
      ? 'Не вдалося зберегти зміни'
      : null;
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
    return <Spin description="Завантаження картки майна…" />;
  }
  if (card.isError) {
    return <Alert type="error" showIcon title="Не вдалося завантажити картку майна" />;
  }
  if (!card.data) {
    return <Empty description="Картку майна не знайдено" />;
  }

  const inventory = card.data;
  return (
    <section aria-labelledby="inventory-card-title">
      <Typography.Title id="inventory-card-title" level={1}>
        {inventory.name}
      </Typography.Title>
      <Descriptions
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
          { key: 'book', label: 'Номер книги', children: inventory.bookNumber ?? '—' },
          { key: 'sheet', label: 'Аркуш', children: inventory.sheet ?? '—' },
        ]}
      />
      <InventoryCardTabs
        inventory={inventory}
        tab={tab}
        onTabChange={(nextTab) =>
          navigate({ search: (current) => ({ ...current, tab: nextTab }) })
        }
        saveInventoryDetails={saveInventoryDetails}
        saveError={updateErrorMessage(update.error)}
        isSaving={update.isPending}
      />
    </section>
  );
}
